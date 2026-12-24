package com.tmbcworks.freq.listener

import android.annotation.SuppressLint
import android.app.UiModeManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.graphics.Color
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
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
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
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
import org.json.JSONTokener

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
    private var lastBaseTarget: String? = null
    private var lastListenerTarget: String? = null
    @Volatile private var servedBundledDocument = false
    @Volatile private var failurePageVisible = false
    private var networkCallback: ConnectivityManager.NetworkCallback? = null
    @Volatile private var desiredVolume: Float = 0.8f

    private val playerListener = object : Player.Listener {
        override fun onEvents(player: Player, events: Player.Events) {
            // A retrying stream is reported as BUFFERING by PlaybackService; keep
            // the web UI calm and clear any old fatal error once audio returns.
            if (player.isPlaying || player.playbackState == Player.STATE_BUFFERING) lastError = null
            pushPlaybackState()
        }

        override fun onPlayerError(error: PlaybackException) {
            // PlaybackService auto-reconnects dropped live streams and keeps the
            // foreground card alive as BUFFERING. Do not show a fatal error for that.
            if (controller?.playbackState == Player.STATE_BUFFERING) {
                lastError = null
                pushPlaybackState()
                return
            }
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

        // Edge to edge on modern Android, including fold screens and display cutouts.
        WindowCompat.setDecorFitsSystemWindows(window, false)
        @Suppress("DEPRECATION")
        window.statusBarColor = Color.TRANSPARENT
        @Suppress("DEPRECATION")
        window.navigationBarColor = Color.TRANSPARENT
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            window.isNavigationBarContrastEnforced = false
        }
        WindowInsetsControllerCompat(window, window.decorView).apply {
            isAppearanceLightStatusBars = false
            isAppearanceLightNavigationBars = false
        }

        val root = FrameLayout(this).apply { setBackgroundColor(0xFF070907.toInt()) }
        ViewCompat.setOnApplyWindowInsetsListener(root) { view, insets ->
            val bars = insets.getInsets(
                WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout(),
            )
            view.setPadding(bars.left, bars.top, bars.right, bars.bottom)
            insets
        }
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
        webView.setBackgroundColor(0xFF070907.toInt())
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
                    // Studio/Chromebook desk pages and co-host links belong in the browser, never in this listener.
                    if (ListenerShellRules.isHostToolUrl(url)) {
                        openExternalHostTool(url)
                        return true
                    }
                    if (ListenerShellRules.isBundledHostUrl(url)) {
                        // Keep every internal link inside the served bundle. / and unknown paths go to the bundle entry.
                        val target = ListenerShellRules.bundledTarget(url) ?: return true
                        if (target != url) {
                            view.loadUrl(target)
                            return true
                        }
                        return false
                    }
                    // Any other host (GitHub, FREQ website, share links) opens in the phone browser as absolute https.
                    openExternalHostTool(url)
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
            loadListenerHome(stationIdFromIntent(intent))
        }

        connectPlayer()
        startNetworkWatch()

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

    /** Notification / lock-screen card tap: open that station in the UI. */
    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        val stationId = stationIdFromIntent(intent) ?: return
        openStationInWeb(stationId)
    }

    private fun stationIdFromIntent(intent: Intent?): String? =
        intent?.getStringExtra(ListenerDeepLink.EXTRA_STATION_ID)?.trim()?.takeIf { it.isNotEmpty() }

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
                try {
                    connected.volume = desiredVolume
                } catch (_: Throwable) {
                    // The session may not allow volume changes yet; the slider retries later.
                }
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
        val parsed = try {
            PlaybackCard.fromPayload(payload)
        } catch (_: Exception) {
            return
        }
        val card = parsed.copy(streamUrl = sanitizeStreamUrl(parsed))
        if (card.streamUrl.isEmpty()) {
            lastError = "This station isn’t streaming right now."
            pushPlaybackState()
            return
        }

        val active = controller
        if (active == null) {
            pendingPlay = payloadJson
            connectPlayer()
            return
        }
        lastError = null
        val item = card.toMediaItem(this)
        active.setMediaItem(item)
        active.prepare()
        active.play()
        askNotificationPermission()
        pushPlaybackState()
    }

    /** Update track title / station name on the live card without restarting audio. */
    private fun updateNowPlaying(payloadJson: String) {
        val active = controller ?: return
        val card = try {
            PlaybackCard.fromPayload(JSONObject(payloadJson))
        } catch (_: Exception) {
            return
        }
        val current = active.currentMediaItem ?: return
        val currentId = PlaybackCard.stationIdFromMediaId(current.mediaId)
        if (card.stationId.isNotEmpty() && currentId != null && card.stationId != currentId) return
        val uri = current.localConfiguration?.uri?.toString()?.takeIf { it.isNotBlank() }
            ?: sanitizeStreamUrl(card)
        if (uri.isBlank()) return
        val index = active.currentMediaItemIndex.coerceAtLeast(0)
        active.replaceMediaItem(index, card.toMediaItem(this, overrideUri = uri))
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

    /** Only a saved Studio-on-this-network entry may stream from a LAN address. */
    private fun sanitizeStreamUrl(card: PlaybackCard): String {
        val raw = card.streamUrl.trim()
        if (raw.isEmpty()) return ""
        val custom = customListenerUrl()
        val localEntry = card.stationId == StationCatalog.LOCAL_STUDIO_ID ||
            (custom != null && raw.startsWith(custom.trimEnd('/') + "/"))
        if (localEntry) return raw
        val relayKey = card.stationHost.trim().lowercase()
            .takeIf { it.isNotEmpty() && StreamUrlPolicy.isPublicHost(it) && !it.contains(":") }
        return StreamUrlPolicy.publicStreamUrl(raw, BuildConfig.FREQ_API_BASE, relayKey)
    }

    private fun playbackStateJson(): String {
        val active = controller
        val state = active?.playbackState ?: Player.STATE_IDLE
        val playing = active?.isPlaying == true
        val buffering = state == Player.STATE_BUFFERING
        val hasItem = active?.currentMediaItem != null
        val playWhenReady = active?.playWhenReady == true
        val stationId = PlaybackCard.stationIdFromMediaId(active?.currentMediaItem?.mediaId)
        val online = networkOnline()
        val offline = hasItem && playWhenReady && (!online || PlaybackStatus.offline)
        val reconnecting = !offline && hasItem && playWhenReady && PlaybackStatus.reconnecting
        val connecting = !offline && !reconnecting && hasItem && playWhenReady && buffering
        val connection = when {
            active == null -> if (lastError != null) "error" else "idle"
            playing -> "live"
            offline -> "offline"
            reconnecting -> "reconnecting"
            connecting -> "connecting"
            lastError != null -> "error"
            else -> "idle"
        }
        val volume = try {
            active?.volume?.toDouble() ?: 0.8
        } catch (_: Throwable) {
            0.8
        }
        val json = JSONObject()
            .put("available", active != null)
            .put("playing", playing)
            .put("buffering", buffering)
            .put("reconnecting", reconnecting)
            .put("offline", offline)
            .put("connection", connection)
            .put("stationId", stationId ?: JSONObject.NULL)
            .put("error", lastError ?: JSONObject.NULL)
            .put("volume", volume)
        return json.toString()
    }

    // ----------------------------------------------------------- network watch

    private fun startNetworkWatch() {
        try {
            val cm = getSystemService(ConnectivityManager::class.java) ?: return
            val callback = object : ConnectivityManager.NetworkCallback() {
                override fun onAvailable(network: Network) {
                    runOnUiThread { pushNetworkState(); pushPlaybackState() }
                }

                override fun onLost(network: Network) {
                    runOnUiThread { pushNetworkState(); pushPlaybackState() }
                }

                override fun onCapabilitiesChanged(network: Network, networkCapabilities: NetworkCapabilities) {
                    runOnUiThread { pushNetworkState(); pushPlaybackState() }
                }
            }
            networkCallback = callback
            cm.registerDefaultNetworkCallback(callback)
        } catch (t: Throwable) {
            Log.w(TAG, "Network watch could not start", t)
        }
    }

    private fun stopNetworkWatch() {
        try {
            networkCallback?.let { callback ->
                getSystemService(ConnectivityManager::class.java)?.unregisterNetworkCallback(callback)
            }
        } catch (_: Throwable) {
            // Already unregistered.
        }
        networkCallback = null
    }

    private fun networkOnline(): Boolean =
        try {
            val cm = getSystemService(ConnectivityManager::class.java) ?: return true
            val caps = cm.getNetworkCapabilities(cm.activeNetwork)
            caps?.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) == true
        } catch (_: Throwable) {
            true
        }

    private fun pushNetworkState() {
        if (!::webView.isInitialized) return
        val online = networkOnline()
        webView.evaluateJavascript(
            "window.__freqNativeNetwork && window.__freqNativeNetwork($online);",
            null,
        )
    }

    private fun retryPlaybackNow() {
        lastError = null
        val active = controller
        if (active == null) {
            pendingPlay?.let { payload ->
                pendingPlay = null
                startStation(payload)
            }
            pushPlaybackState()
            return
        }
        if (active.currentMediaItem == null) {
            pendingPlay?.let { payload ->
                pendingPlay = null
                startStation(payload)
            }
            return
        }
        if (active.playbackState == Player.STATE_ENDED) active.seekToDefaultPosition()
        if (active.playbackState == Player.STATE_IDLE || active.playbackState == Player.STATE_ENDED) active.prepare()
        active.play()
        pushPlaybackState()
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
            runOnUiThread {
                // Hand the native Hosting section the same account session the web UI uses.
                webView.evaluateJavascript(
                    "(function(){try{return localStorage.getItem('freq.session')||''}catch(e){return ''}})()",
                ) { raw ->
                    val token = parseJavascriptString(raw)
                    getSharedPreferences(PREFS, MODE_PRIVATE).edit().putString(KEY_AUTH_TOKEN, token).apply()
                    startActivity(
                        Intent(this@MainActivity, SettingsActivity::class.java)
                            .putExtra(SettingsActivity.EXTRA_AUTH_TOKEN, token),
                    )
                }
            }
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
                lastBaseTarget = null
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
        fun isNetworkOnline(): Boolean = bridge("isNetworkOnline", true) { networkOnline() }

        @JavascriptInterface
        fun setVolume(volume: Double) {
            runOnUiThread {
                bridge("setVolume", Unit) {
                    val value = volume.toFloat().coerceIn(0f, 1f)
                    desiredVolume = value
                    controller?.volume = value
                    pushPlaybackState()
                }
            }
        }

        /** Tap Retry: reconnect to the same station now instead of waiting for backoff. */
        @JavascriptInterface
        fun retryPlayback() {
            runOnUiThread { bridge("retryPlayback", Unit) { retryPlaybackNow() } }
        }

        @JavascriptInterface
        fun playStation(payloadJson: String) {
            runOnUiThread { bridge("playStation", Unit) { startStation(payloadJson) } }
        }

        @JavascriptInterface
        fun updateNowPlaying(payloadJson: String) {
            runOnUiThread { bridge("updateNowPlaying", Unit) { updateNowPlaying(payloadJson) } }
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

    fun loadListenerHome(stationId: String? = null) {
        failurePageVisible = false
        servedBundledDocument = false
        val custom = customListenerUrl()
        if (custom.isNullOrEmpty() && !bundledListenerUiPresent()) {
            showLoadFailurePage(webView, usingCustom = false, missingBundle = true)
            return
        }
        val base = if (custom.isNullOrEmpty()) bundledListenerUrl() else custom
        lastBaseTarget = base
        val target = ListenerShellRules.cleanUrl(ListenerDeepLink.urlWithStation(base, stationId))
        lastListenerTarget = target
        webView.loadUrl(target)
    }

    /** Open one station straight from a notification tap. */
    private fun openStationInWeb(stationId: String) {
        if (!::webView.isInitialized) return
        val custom = customListenerUrl()
        if (custom.isNullOrEmpty() && !bundledListenerUiPresent()) return
        val base = if (custom.isNullOrEmpty()) bundledListenerUrl() else custom
        failurePageVisible = false
        servedBundledDocument = false
        lastBaseTarget = base
        val target = ListenerShellRules.cleanUrl(ListenerDeepLink.urlWithStation(base, stationId))
        lastListenerTarget = target
        webView.loadUrl(target)
    }

    override fun onResume() {
        super.onResume()
        if (!::webView.isInitialized) return
        val custom = customListenerUrl()
        val base = if (custom.isNullOrEmpty()) bundledListenerUrl() else custom
        if (base != lastBaseTarget) {
            webView.clearHistory()
            loadListenerHome()
        }
    }

    private fun parseJavascriptString(raw: String?): String {
        if (raw.isNullOrBlank() || raw == "null") return ""
        return try {
            val value = JSONTokener(raw).nextValue()
            if (value is String) value else ""
        } catch (_: Exception) {
            ""
        }
    }

    private fun openExternalHostTool(url: String) {
        // Never hand a relative or non-https URL to the browser. appassets host tools map to the real desk URL.
        val safe = ListenerShellRules.externalBrowserUrl(url) ?: return
        if (!ListenerShellRules.isAbsoluteHttps(safe)) return
        try {
            startActivity(
                Intent(Intent.ACTION_VIEW, Uri.parse(safe)).apply {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                },
            )
        } catch (_: Exception) {
            Log.w(TAG, "Could not open browser for external page")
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
        stopNetworkWatch()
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
            "{\"available\":false,\"playing\":false,\"buffering\":false,\"reconnecting\":false,\"offline\":false,\"connection\":\"idle\",\"stationId\":null,\"error\":null,\"volume\":0.8}"
        const val PREFS = "freq_listener"
        const val KEY_LISTENER_URL = "listener_url"
        const val KEY_AUTH_TOKEN = "auth_token"
        private const val REQ_NOTIFICATIONS = 1002
    }
}
