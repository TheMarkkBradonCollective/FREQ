package com.tmbcworks.freq.listener

import android.annotation.SuppressLint
import android.app.UiModeManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.os.Bundle
import android.view.Gravity
import android.webkit.JavascriptInterface
import android.webkit.PermissionRequest
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebResourceError
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.TextView
import androidx.activity.OnBackPressedCallback
import androidx.appcompat.app.AppCompatActivity
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import androidx.core.view.isVisible

class MainActivity : AppCompatActivity() {

    private lateinit var webView: WebView
    private lateinit var carBanner: TextView
    private var audioManager: AudioManager? = null
    private var focusRequest: AudioFocusRequest? = null
    private var lastListenerTarget: String? = null
    @Volatile private var servedBundledDocument = false
    @Volatile private var failurePageVisible = false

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
                ): WebResourceResponse? = interceptBundled(android.net.Uri.parse(url))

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
        fun getListenerUrl(): String = customListenerUrl().orEmpty()
    }

    private fun interceptBundled(uri: android.net.Uri): WebResourceResponse? {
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
                    <button style="background:#00ff41;color:#001a08;border:0;border-radius:6px;padding:12px 18px;font-size:16px;font-weight:600;" onclick="FreqNative.useBuiltIn()">Open FREQ</button>
                    <button style="background:#2a2a2e;color:#efeff1;border:0;border-radius:6px;padding:12px 18px;font-size:16px;font-weight:600;margin-left:8px;" onclick="FreqNative.openSettings()">Studio settings</button>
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
                    <button style="background:#00ff41;color:#001a08;border:0;border-radius:6px;padding:12px 18px;font-size:16px;font-weight:600;" onclick="FreqNative.retryLoad()">Try again</button>
                    """.trimIndent()
            }
        }
        val html =
            """
            <!DOCTYPE html>
            <html><body style="background:#0e0e10;color:#efeff1;font-family:sans-serif;padding:24px;line-height:1.5;">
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
