package com.tmbcworks.freq.listener

import android.annotation.SuppressLint
import android.app.UiModeManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.util.Log
import android.view.Gravity
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.TextView
import androidx.activity.OnBackPressedCallback
import androidx.appcompat.app.AppCompatActivity
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import androidx.core.view.isVisible
import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.session.MediaController
import androidx.media3.session.SessionToken
import com.google.common.util.concurrent.ListenableFuture
import java.net.HttpURLConnection
import java.net.URL
import java.util.UUID
import java.util.concurrent.Executors
import org.json.JSONObject

/**
 * Renders the FREQ listener web UI and forwards playback to [PlaybackService].
 *
 * Playback lives in a media service so it survives the screen locking, the app
 * leaving the foreground, and the car head unit taking over controls. The web UI
 * asks this bridge to play and mirrors the state that comes back.
 */
class MainActivity : AppCompatActivity() {

    private lateinit var webView: WebView
    private lateinit var carBanner: TextView
    private var controller: MediaController? = null
    private var controllerFuture: ListenableFuture<MediaController>? = null
    private var pendingPlay: String? = null
    private var lastError: String? = null
    private var notificationAsked = false
    private var lastListenerTarget: String? = null
    @Volatile private var servedBundledDocument = false
    @Volatile private var failurePageVisible = false

    // Listener presence: the native player keeps the count right in background.
    private val presenceIo = Executors.newSingleThreadExecutor { runnable ->
        Thread(runnable, "freq-presence").apply { isDaemon = true }
    }
    private val presenceHandler = Handler(Looper.getMainLooper())
    private var presenceHost: String? = null
    private var bridgeHost: String = ""
    private var presenceActive = false
    private val presenceTick = object : Runnable {
        override fun run() {
            if (!presenceActive) return
            sendPresence(presenceHost, leave = false)
            presenceHandler.postDelayed(this, PRESENCE_PING_MS)
        }
    }

    private val playerListener = object : Player.Listener {
        override fun onEvents(player: Player, events: Player.Events) {
            pushPlaybackState()
            syncPresence()
        }

        override fun onPlayerError(error: PlaybackException) {
            lastError = when (error.errorCode) {
                PlaybackException.ERROR_CODE_IO_NETWORK_CONNECTION_FAILED,
                PlaybackException.ERROR_CODE_IO_NETWORK_CONNECTION_TIMEOUT,
                PlaybackException.ERROR_CODE_IO_UNSPECIFIED,
                -> "Can’t reach this station. Check your connection and try again."

                PlaybackException.ERROR_CODE_IO_BAD_HTTP_STATUS,
                PlaybackException.ERROR_CODE_IO_FILE_NOT_FOUND,
                -> "This station isn’t streaming right now."

                PlaybackException.ERROR_CODE_DECODING_FAILED,
                PlaybackException.ERROR_CODE_PARSING_CONTAINER_UNSUPPORTED,
                PlaybackException.ERROR_CODE_PARSING_MANIFEST_UNSUPPORTED,
                -> "This stream can’t play on this device."

                else -> "Playback stopped. Tap play to try again."
            }
            pushPlaybackState()
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val root = FrameLayout(this)
        webView = WebView(this)
        carBanner = TextView(this).apply {
            setBackgroundColor(0xCC000000.toInt())
            setTextColor(0xFFFFFFFF.toInt())
            text = getString(R.string.car_safety_body)
            setPadding(24, 16, 24, 16)
            isVisible = isCarUi()
        }
        root.addView(
            webView,
            FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT,
            ),
        )
        root.addView(
            carBanner,
            FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.WRAP_CONTENT,
            ).apply { gravity = Gravity.TOP },
        )
        setContentView(root)

        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            mediaPlaybackRequiresUserGesture = false
            allowFileAccess = true
            allowContentAccess = true
            mixedContentMode = WebSettings.MIXED_CONTENT_ALWAYS_ALLOW
            @Suppress("DEPRECATION")
            safeBrowsingEnabled = false
            userAgentString = buildUserAgent(userAgentString)
        }
        webView.setBackgroundColor(0xFF0E0E10.toInt())
        webView.addJavascriptInterface(NativeBridge(), "FreqNative")

        webView.webViewClient =
            object : WebViewClient() {
                override fun shouldInterceptRequest(
                    view: WebView,
                    request: WebResourceRequest,
                ): WebResourceResponse? = interceptBundled(request.url)

                @Deprecated("Deprecated in API 21")
                override fun shouldInterceptRequest(
                    view: WebView,
                    url: String,
                ): WebResourceResponse? = interceptBundled(Uri.parse(url))

                override fun shouldOverrideUrlLoading(
                    view: WebView,
                    request: WebResourceRequest,
                ): Boolean {
                    val url = request.url.toString()
                    if (
                        url.startsWith("http://") ||
                        url.startsWith("https://") ||
                        url.startsWith("file://")
                    ) {
                        return false
                    }
                    return true
                }

                override fun onReceivedError(
                    view: WebView,
                    request: WebResourceRequest,
                    error: WebResourceError,
                ) {
                    if (!request.isForMainFrame || failurePageVisible) return
                    if (servedBundledDocument && request.url.host == BundledWeb.HOST) return
                    showLoadFailurePage(view, usingCustomUrl())
                }

                override fun onReceivedHttpError(
                    view: WebView,
                    request: WebResourceRequest,
                    errorResponse: WebResourceResponse,
                ) {
                    if (!request.isForMainFrame || failurePageVisible) return
                    if (errorResponse.statusCode < 400) return
                    if (servedBundledDocument && request.url.host == BundledWeb.HOST) return
                    showLoadFailurePage(view, usingCustomUrl())
                }
            }

        // The listener never captures audio, so page permission requests are not
        // granted. Playback is a native media session, not getUserMedia.
        webView.webChromeClient = object : WebChromeClient() {}

        if (savedInstanceState != null) {
            webView.restoreState(savedInstanceState)
        } else {
            loadListenerHome()
        }

        connectPlayer()

        onBackPressedDispatcher.addCallback(
            this,
            object : OnBackPressedCallback(true) {
                override fun handleOnBackPressed() {
                    if (webView.canGoBack()) {
                        webView.goBack()
                    } else {
                        isEnabled = false
                        onBackPressedDispatcher.onBackPressed()
                    }
                }
            },
        )
    }

    // --------------------------------------------------------------- playback

    private fun connectPlayer() {
        if (controller != null || controllerFuture != null) return
        val token = SessionToken(this, ComponentName(this, PlaybackService::class.java))
        val future = MediaController.Builder(this, token).buildAsync()
        controllerFuture = future
        future.addListener(
            {
                val connected = try {
                    future.get()
                } catch (_: Exception) {
                    null
                }
                if (connected == null) {
                    controllerFuture = null
                    pushPlaybackState()
                    return@addListener
                }
                controller = connected
                connected.addListener(playerListener)
                pushPlaybackState()
                pendingPlay?.let { payload ->
                    pendingPlay = null
                    startStation(payload)
                }
            },
            ContextCompat.getMainExecutor(this),
        )
    }

    private fun startStation(payloadJson: String) {
        val payload = try {
            JSONObject(payloadJson)
        } catch (_: Exception) {
            return
        }
        val url = payload.optString("url").trim()
        if (url.isEmpty()) {
            lastError = "This station isn’t streaming right now."
            pushPlaybackState()
            return
        }
        val id = payload.optString("id")
        val title = payload.optString("name").ifBlank { "FREQ" }
        val artist = payload.optString("host")
        val artwork = payload.optString("artwork").takeIf { it.startsWith("http") }
        val stationHost = payload.optString("stationHost").trim().lowercase()
        bridgeHost = stationHost

        val active = controller
        if (active == null) {
            pendingPlay = payloadJson
            connectPlayer()
            return
        }
        lastError = null
        val metadata = MediaMetadata.Builder()
            .setTitle(title)
            .setArtist(artist)
            .setIsBrowsable(false)
            .setIsPlayable(true)
            .setExtras(Bundle().apply { putString("freq_host", stationHost) })
        artwork?.let { metadata.setArtworkUri(Uri.parse(it)) }

        val item = MediaItem.Builder()
            .setMediaId("freq-station:$id")
            .setUri(url)
            .setMediaMetadata(metadata.build())
            .build()

        active.setMediaItem(item)
        active.prepare()
        active.play()
        askNotificationPermission()
        pushPlaybackState()
    }

    private fun askNotificationPermission() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU || notificationAsked) return
        notificationAsked = true
        if (ContextCompat.checkSelfPermission(this, android.Manifest.permission.POST_NOTIFICATIONS) ==
            PackageManager.PERMISSION_GRANTED
        ) {
            return
        }
        ActivityCompat.requestPermissions(
            this,
            arrayOf(android.Manifest.permission.POST_NOTIFICATIONS),
            REQ_NOTIFICATIONS,
        )
    }

    /** Start or stop the listener presence ping when playback starts, pauses or stops. */
    private fun syncPresence() {
        val playing = controller?.isPlaying == true
        val host = controller?.currentMediaItem?.mediaMetadata?.extras?.getString("freq_host")
            ?.trim()?.lowercase().orEmpty().ifEmpty { bridgeHost }
        if (playing && host.isNotEmpty()) {
            if (presenceActive && presenceHost == host) return
            if (presenceActive) sendPresence(presenceHost, leave = true)
            presenceHost = host
            presenceActive = true
            presenceHandler.removeCallbacks(presenceTick)
            presenceTick.run()
        } else if (presenceActive) {
            presenceActive = false
            presenceHandler.removeCallbacks(presenceTick)
            sendPresence(presenceHost, leave = true)
        }
    }

    private fun listenerId(): String {
        val prefs = getSharedPreferences("freq_presence", MODE_PRIVATE)
        var id = prefs.getString("listener_id", null)
        if (id.isNullOrBlank()) {
            id = "android_" + UUID.randomUUID().toString()
            prefs.edit().putString("listener_id", id).apply()
        }
        return id
    }

    /** Public presence ping, same endpoint the website player uses. */
    private fun sendPresence(host: String?, leave: Boolean) {
        val station = host?.trim()?.lowercase().orEmpty()
        val base = BuildConfig.FREQ_API_BASE.trimEnd('/')
        if (station.isEmpty() || base.isEmpty()) return
        val id = listenerId()
        presenceIo.execute {
            var connection: HttpURLConnection? = null
            try {
                connection = (URL("$base/api/relay/presence?station=" + Uri.encode(station)).openConnection() as HttpURLConnection).apply {
                    requestMethod = "POST"
                    doOutput = true
                    connectTimeout = 8_000
                    readTimeout = 8_000
                    setRequestProperty("Content-Type", "application/json")
                    setRequestProperty("User-Agent", "FREQListener-Android")
                }
                val body = JSONObject().put("id", id).put("leave", leave).toString()
                connection.outputStream.use { it.write(body.toByteArray(Charsets.UTF_8)) }
                connection.responseCode
            } catch (_: Exception) {
                // Presence is best effort; playback must never be affected.
            } finally {
                connection?.disconnect()
            }
        }
    }

    private fun playbackStateJson(): String {
        val active = controller
        val state = active?.playbackState ?: Player.STATE_IDLE
        val playing = active?.isPlaying == true
        val buffering = state == Player.STATE_BUFFERING
        val stationId = active?.currentMediaItem?.mediaId?.removePrefix("freq-station:")?.takeIf { it.isNotEmpty() }
        val json = JSONObject()
            .put("available", active != null)
            .put("playing", playing)
            .put("buffering", buffering)
            .put("stationId", stationId ?: JSONObject.NULL)
            .put("error", lastError ?: JSONObject.NULL)
        return json.toString()
    }

    /**
     * Snapshot of the player state, refreshed on the main thread only.
     *
     * Media3 asserts that [MediaController] is read from the thread it was built on,
     * while `@JavascriptInterface` calls arrive on the WebView JavaBridge thread, so
     * the bridge answers from this cache instead of touching the controller.
     */
    @Volatile private var cachedStateJson: String = IDLE_STATE_JSON

    private fun pushPlaybackState() {
        if (!::webView.isInitialized) return
        runOnUiThread {
            if (!::webView.isInitialized) return@runOnUiThread
            val state = playbackStateJson()
            cachedStateJson = state
            webView.evaluateJavascript(
                "window.__freqNativeState && window.__freqNativeState($state);",
                null,
            )
        }
    }

    inner class NativeBridge {
        @JavascriptInterface
        fun openSettings() {
            runOnUiThread { startActivity(Intent(this@MainActivity, SettingsActivity::class.java)) }
        }

        @JavascriptInterface
        fun retryLoad() {
            runOnUiThread { loadListenerHome() }
        }

        @JavascriptInterface
        fun useBuiltIn() {
            runOnUiThread {
                getSharedPreferences(PREFS, MODE_PRIVATE).edit().remove(KEY_LISTENER_URL).apply()
                if (::webView.isInitialized) webView.clearHistory()
                lastListenerTarget = null
                loadListenerHome()
            }
        }

        /** Studio WiFi URL from Listener app settings (empty when using built-in UI only). */
        @JavascriptInterface
        fun getListenerUrl(): String = bridge("getListenerUrl", "") { customListenerUrl().orEmpty() }

        /** True when the native media session is attached, so background audio is real. */
        @JavascriptInterface
        fun canPlayInBackground(): Boolean =
            bridge("canPlayInBackground", false) { controllerFuture != null || controller != null }

        @JavascriptInterface
        fun playbackState(): String = cachedStateJson

        @JavascriptInterface
        fun playStation(payloadJson: String) {
            runOnUiThread { bridge("playStation", Unit) { startStation(payloadJson) } }
        }

        @JavascriptInterface
        fun pausePlayback() {
            runOnUiThread {
                bridge("pausePlayback", Unit) {
                    controller?.pause()
                    pushPlaybackState()
                }
            }
        }

        @JavascriptInterface
        fun resumePlayback() {
            runOnUiThread {
                bridge("resumePlayback", Unit) {
                    lastError = null
                    controller?.play()
                    pushPlaybackState()
                }
            }
        }

        @JavascriptInterface
        fun stopPlayback() {
            runOnUiThread {
                bridge("stopPlayback", Unit) {
                    controller?.run {
                        stop()
                        clearMediaItems()
                    }
                    lastError = null
                    pushPlaybackState()
                }
            }
        }
    }

    /**
     * A bridge call must never throw into the WebView: an exception there aborts the
     * calling script and can blank the whole listener interface. Failures are logged
     * and answered with a safe value so the web UI can fall back to HTML5 audio.
     */
    private fun <T> bridge(name: String, fallback: T, block: () -> T): T =
        try {
            block()
        } catch (t: Throwable) {
            Log.w(TAG, "FreqNative.$name failed", t)
            fallback
        }

    // ---------------------------------------------------------------- web load

    private fun interceptBundled(uri: Uri): WebResourceResponse? {
        if (uri.host != BundledWeb.HOST) return null
        val response = BundledWeb.response(assets, uri.path) ?: return null
        if (response.statusCode == 200) servedBundledDocument = true
        return response
    }

    private fun usingCustomUrl(): Boolean = !customListenerUrl().isNullOrEmpty()

    private fun buildUserAgent(defaultUa: String): String {
        return if (isCarUi()) {
            "$defaultUa FREQListener/Car"
        } else {
            "$defaultUa FREQListener/Mobile"
        }
    }

    fun loadListenerHome() {
        failurePageVisible = false
        servedBundledDocument = false
        val custom = customListenerUrl()
        if (custom.isNullOrEmpty() && !bundledListenerUiPresent()) {
            showLoadFailurePage(webView, usingCustom = false, missingBundle = true)
            return
        }
        val target = if (custom.isNullOrEmpty()) bundledListenerUrl() else custom
        lastListenerTarget = target
        webView.loadUrl(target)
    }

    override fun onResume() {
        super.onResume()
        if (!::webView.isInitialized) return
        val custom = customListenerUrl()
        val target = if (custom.isNullOrEmpty()) bundledListenerUrl() else custom
        if (target != lastListenerTarget) {
            webView.clearHistory()
            loadListenerHome()
        }
    }

    private fun customListenerUrl(): String? {
        val prefs = getSharedPreferences(PREFS, MODE_PRIVATE)
        return prefs.getString(KEY_LISTENER_URL, null)?.trim()?.takeIf { it.isNotEmpty() }
    }

    private fun bundledListenerUrl(): String = BundledWeb.ENTRY_URL

    private fun bundledListenerUiPresent(): Boolean =
        try {
            assets.open("freq-web/index.html").close()
            true
        } catch (_: Exception) {
            false
        }

    private fun showLoadFailurePage(view: WebView, usingCustom: Boolean, missingBundle: Boolean = false) {
        failurePageVisible = true
        val title: String
        val body: String
        val actions: String
        when {
            usingCustom -> {
                title = "Studio link didn’t open"
                body = "FREQ is already on this phone. Open that, or change the optional Studio address in settings."
                actions =
                    """
                    <button style="background:#8fae7b;color:#2a3725;border:0;border-radius:6px;padding:12px 18px;font-size:16px;font-weight:600;" onclick="FreqNative.useBuiltIn()">Open FREQ</button>
                    <button style="background:#252c24;color:#f2f5f0;border:0;border-radius:6px;padding:12px 18px;font-size:16px;font-weight:600;margin-left:8px;" onclick="FreqNative.openSettings()">Studio settings</button>
                    """.trimIndent()
            }
            missingBundle -> {
                title = "FREQ didn’t open"
                body = "This install is missing the listener files. Install the latest APK."
                actions = ""
            }
            else -> {
                title = "FREQ didn’t open"
                body = "The listener is built into this app. Try again."
                actions =
                    """
                    <button style="background:#8fae7b;color:#2a3725;border:0;border-radius:6px;padding:12px 18px;font-size:16px;font-weight:600;" onclick="FreqNative.retryLoad()">Try again</button>
                    """.trimIndent()
            }
        }
        val html =
            """
            <!DOCTYPE html>
            <html><body style="background:#0b0d0b;color:#f2f5f0;font-family:sans-serif;padding:24px;line-height:1.5;">
            <h1>$title</h1>
            <p>$body</p>
            <p>$actions</p>
            </body></html>
            """.trimIndent()
        view.loadDataWithBaseURL(null, html, "text/html", "UTF-8", null)
    }

    private fun isCarUi(): Boolean {
        val uiModeManager = getSystemService(Context.UI_MODE_SERVICE) as UiModeManager
        if (uiModeManager.currentModeType == Configuration.UI_MODE_TYPE_CAR) return true
        return packageManager.hasSystemFeature(PackageManager.FEATURE_AUTOMOTIVE)
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        webView.saveState(outState)
    }

    override fun onDestroy() {
        presenceActive = false
        presenceHandler.removeCallbacks(presenceTick)
        sendPresence(presenceHost, leave = true)
        presenceIo.shutdown()
        controllerFuture?.let { future ->
            if (future.isDone && !future.isCancelled) {
                try {
                    future.get().release()
                } catch (_: Exception) {
                    // Already released or failed to connect.
                }
            } else {
                MediaController.releaseFuture(future)
                future.cancel(true)
            }
        }
        controllerFuture = null
        controller = null
        webView.apply {
            loadUrl("about:blank")
            stopLoading()
            destroy()
        }
        super.onDestroy()
    }

    companion object {
        private const val TAG = "FreqListener"
        private const val PRESENCE_PING_MS = 5_000L
        private const val IDLE_STATE_JSON =
            "{\"available\":false,\"playing\":false,\"buffering\":false,\"stationId\":null,\"error\":null}"
        const val PREFS = "freq_listener"
        const val KEY_LISTENER_URL = "listener_url"
        private const val REQ_NOTIFICATIONS = 1002
    }
}
