package com.freq.listener

import android.annotation.SuppressLint
import android.app.UiModeManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.os.Build
import android.os.Bundle
import android.view.Gravity
import android.webkit.JavascriptInterface
import android.webkit.PermissionRequest
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebResourceError
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.TextView
import androidx.activity.OnBackPressedCallback
import androidx.appcompat.app.AppCompatActivity
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import androidx.core.view.isVisible
import androidx.webkit.WebViewAssetLoader

class MainActivity : AppCompatActivity() {

    private lateinit var webView: WebView
    private lateinit var carBanner: TextView
    private lateinit var assetLoader: WebViewAssetLoader
    private var audioManager: AudioManager? = null
    private var focusRequest: AudioFocusRequest? = null
    private var lastListenerTarget: String? = null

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

        requestRuntimePermissions()
        requestAudioFocus()

        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            mediaPlaybackRequiresUserGesture = false
            allowFileAccess = true
            allowContentAccess = true
            mixedContentMode = WebSettings.MIXED_CONTENT_ALWAYS_ALLOW
            userAgentString = buildUserAgent(userAgentString)
        }
        webView.setBackgroundColor(0xFF0E0E10.toInt())
        webView.addJavascriptInterface(NativeBridge(), "FreqNative")

        assetLoader =
            WebViewAssetLoader.Builder()
                .addPathHandler("/freq-web/", WebViewAssetLoader.AssetsPathHandler(this))
                .build()

        webView.webViewClient =
            object : WebViewClient() {
                override fun shouldInterceptRequest(
                    view: WebView,
                    request: WebResourceRequest,
                ): android.webkit.WebResourceResponse? {
                    assetLoader.shouldInterceptRequest(request.url)?.let { return it }
                    return super.shouldInterceptRequest(view, request)
                }

                @Deprecated("Deprecated in API 21")
                override fun shouldInterceptRequest(
                    view: WebView,
                    url: String,
                ): android.webkit.WebResourceResponse? {
                    assetLoader.shouldInterceptRequest(android.net.Uri.parse(url))?.let { return it }
                    return super.shouldInterceptRequest(view, url)
                }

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
                    if (!request.isForMainFrame) return
                    showLoadFailurePage(view, request.url.toString(), error.description.toString())
                }
            }

        webView.webChromeClient =
            object : WebChromeClient() {
                override fun onPermissionRequest(request: PermissionRequest) {
                    runOnUiThread {
                        request.grant(request.resources)
                    }
                }
            }

        if (savedInstanceState != null) {
            webView.restoreState(savedInstanceState)
        } else {
            loadListenerHome()
        }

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

    inner class NativeBridge {
        @JavascriptInterface
        fun openSettings() {
            runOnUiThread { startActivity(Intent(this@MainActivity, SettingsActivity::class.java)) }
        }

        /** Studio WiFi URL from Listener app settings (empty when using built-in UI only). */
        @JavascriptInterface
        fun getListenerUrl(): String = customListenerUrl().orEmpty()
    }

    private fun buildUserAgent(defaultUa: String): String {
        return if (isCarUi()) {
            "$defaultUa FREQListener/Car"
        } else {
            "$defaultUa FREQListener/Mobile"
        }
    }

    fun loadListenerHome() {
        val custom = customListenerUrl()
        if (custom.isNullOrEmpty() && !bundledListenerUiPresent()) {
            showLoadFailurePage(
                webView,
                bundledListenerUrl(),
                "Bundled listener UI is missing from this APK (freq-web assets were not packaged).",
            )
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

    private fun bundledListenerUrl(): String = "https://appassets.androidplatform.net/freq-web/index.html"

    private fun bundledListenerUiPresent(): Boolean =
        try {
            assets.open("freq-web/index.html").close()
            true
        } catch (_: Exception) {
            false
        }

    private fun showLoadFailurePage(view: WebView, failedUrl: String, detail: String) {
        val custom = customListenerUrl()
        val usingCustom = !custom.isNullOrEmpty()
        val hint =
            when {
                usingCustom ->
                    "Settings has a custom address ($custom). Clear it to use the listener UI built into this APK, " +
                        "or enter a FREQ Studio WiFi link (for example http://192.168.1.10:8787) while Studio is running on your network."
                !bundledListenerUiPresent() ->
                    "Install a release APK built with ./scripts/sync-android-web-assets.sh before assembleRelease."
                else ->
                    "The built-in listener UI does not use your public website. Reinstall the latest APK if this persists."
            }
        val html =
            """
            <!DOCTYPE html>
            <html><body style="background:#0e0e10;color:#efeff1;font-family:sans-serif;padding:24px;line-height:1.5;">
            <h1>FREQ could not load</h1>
            <p>$detail</p>
            <p style="color:#adadb8;font-size:14px;">Tried: $failedUrl</p>
            <p>$hint</p>
            <button style="background:#00ff41;color:#001a08;border:0;border-radius:6px;padding:12px 18px;font-size:16px;font-weight:600;" onclick="FreqNative.openSettings()">Open app settings</button>
            <p style="color:#adadb8;font-size:14px;">Clear the URL field, tap Save, then reopen the app.</p>
            </body></html>
            """.trimIndent()
        view.loadDataWithBaseURL(null, html, "text/html", "UTF-8", null)
    }

    private fun isCarUi(): Boolean {
        val uiModeManager = getSystemService(Context.UI_MODE_SERVICE) as UiModeManager
        if (uiModeManager.currentModeType == Configuration.UI_MODE_TYPE_CAR) return true
        return packageManager.hasSystemFeature(PackageManager.FEATURE_AUTOMOTIVE)
    }

    private fun requestRuntimePermissions() {
        val needed =
            arrayOf(
                android.Manifest.permission.RECORD_AUDIO,
            ).filter {
                ContextCompat.checkSelfPermission(this, it) != PackageManager.PERMISSION_GRANTED
            }
        if (needed.isNotEmpty()) {
            ActivityCompat.requestPermissions(this, needed.toTypedArray(), REQ_PERMISSIONS)
        }
    }

    private fun requestAudioFocus() {
        audioManager = getSystemService(Context.AUDIO_SERVICE) as AudioManager
        val attrs =
            AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_MEDIA)
                .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
                .build()
        focusRequest =
            AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
                .setAudioAttributes(attrs)
                .setAcceptsDelayedFocusGain(true)
                .setOnAudioFocusChangeListener { }
                .build()
        focusRequest?.let { audioManager?.requestAudioFocus(it) }
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        webView.saveState(outState)
    }

    override fun onDestroy() {
        focusRequest?.let { audioManager?.abandonAudioFocusRequest(it) }
        webView.apply {
            loadUrl("about:blank")
            stopLoading()
            destroy()
        }
        super.onDestroy()
    }

    companion object {
        const val PREFS = "freq_listener"
        const val KEY_LISTENER_URL = "listener_url"
        private const val REQ_PERMISSIONS = 1001
    }
}
