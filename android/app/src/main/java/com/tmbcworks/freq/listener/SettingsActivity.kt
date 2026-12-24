package com.tmbcworks.freq.listener

import android.content.Intent
import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.Bundle
import android.view.Gravity
import android.view.ViewGroup
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import androidx.appcompat.app.AppCompatActivity
import java.util.concurrent.Executors

/**
 * Listener settings: Hosting status/request and the optional Studio WiFi address.
 * Hosting only shows Studio downloads when the server says approved. This screen
 * has no control that starts or stops a stream.
 */
class SettingsActivity : AppCompatActivity() {
    private lateinit var hostingController: HostingController
    private lateinit var hostingBox: LinearLayout
    private var authToken: String = ""
    private var requesting = false
    private var firstResume = true
    private var linkError = ""
    private val io = Executors.newSingleThreadExecutor()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val prefs = getSharedPreferences(MainActivity.PREFS, MODE_PRIVATE)
        val fromIntent = intent?.getStringExtra(EXTRA_AUTH_TOKEN)
        authToken = if (fromIntent != null) {
            fromIntent.trim().also { prefs.edit().putString(MainActivity.KEY_AUTH_TOKEN, it).apply() }
        } else {
            prefs.getString(MainActivity.KEY_AUTH_TOKEN, "").orEmpty().trim()
        }
        hostingController = HostingController(
            cache = SharedPrefsHostingCache(this),
            transport = HttpHostingTransport,
            baseUrl = BuildConfig.FREQ_API_BASE.trim().trimEnd('/'),
        )

        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(Color.parseColor("#0b0d0b"))
            setPadding(dp(20), dp(20), dp(20), dp(28))
        }

        hostingBox = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            background = rounded(Color.parseColor("#111611"), Color.parseColor("#2b3827"), dp(14))
            setPadding(dp(16), dp(16), dp(16), dp(16))
        }
        root.addView(hostingBox, fullWidth(bottom = 18))
        renderHosting()

        // Optional Studio WiFi listener address (unchanged from older listener builds).
        val studioBox = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            background = rounded(Color.parseColor("#111611"), Color.parseColor("#2b3827"), dp(14))
            setPadding(dp(16), dp(16), dp(16), dp(16))
        }
        val studioTitle = TextView(this).apply {
            text = "Listener settings"
            setTextColor(Color.parseColor("#f2f5f0"))
            textSize = 18f
            setTypeface(typeface, android.graphics.Typeface.BOLD)
            setPadding(0, 0, 0, dp(6))
        }
        val summary = TextView(this).apply {
            text = getString(R.string.pref_listener_url_summary)
            setTextColor(Color.parseColor("#b9c2b4"))
            textSize = 14f
            setLineSpacing(0f, 1.15f)
            setPadding(0, 0, 0, dp(10))
        }
        val input = EditText(this).apply {
            hint = getString(R.string.pref_listener_url)
            setText(prefs.getString(MainActivity.KEY_LISTENER_URL, ""))
            setTextColor(Color.parseColor("#f2f5f0"))
            setHintTextColor(Color.parseColor("#7e8878"))
            setPadding(dp(12), dp(12), dp(12), dp(12))
            background = rounded(Color.parseColor("#0b0d0b"), Color.parseColor("#2b3827"), dp(8))
        }
        val save = actionButton("Save", primary = true, enabled = true) {
            prefs.edit()
                .putString(MainActivity.KEY_LISTENER_URL, input.text.toString().trim())
                .apply()
            returnToListener()
        }
        val useBundled = actionButton("Use the app on this phone", primary = false, enabled = true) {
            input.setText("")
            prefs.edit().remove(MainActivity.KEY_LISTENER_URL).apply()
            returnToListener()
        }
        studioBox.addView(studioTitle)
        studioBox.addView(summary)
        studioBox.addView(input, fullWidth(bottom = 12))
        studioBox.addView(save, fullWidth(bottom = 10))
        studioBox.addView(useBundled, fullWidth())
        root.addView(studioBox, fullWidth())

        val scroll = ScrollView(this).apply {
            setBackgroundColor(Color.parseColor("#0b0d0b"))
            isFillViewport = true
            addView(root)
        }
        setContentView(scroll)
    }

    override fun onResume() {
        super.onResume()
        if (firstResume) {
            firstResume = false
            refreshHosting()
        } else {
            refreshHosting()
        }
    }

    override fun onDestroy() {
        io.shutdownNow()
        super.onDestroy()
    }

    private fun refreshHosting() {
        if (authToken.isBlank() || hostingController.inFlight) return
        io.execute {
            hostingController.refresh(authToken)
            runOnUiThread {
                if (!isFinishing && !isDestroyed) renderHosting()
            }
        }
    }

    private fun requestHosting() {
        if (requesting || !hostingController.canRequest(authToken)) return
        requesting = true
        linkError = ""
        renderHosting()
        io.execute {
            hostingController.request(authToken)
            runOnUiThread {
                requesting = false
                if (!isFinishing && !isDestroyed) renderHosting()
            }
        }
    }

    private fun renderHosting() {
        val state = hostingController.state
        val model = HostingRules.uiFor(
            status = state.status,
            inFlight = requesting || hostingController.inFlight,
            signedIn = authToken.isNotBlank(),
        )
        hostingBox.removeAllViews()

        val header = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }
        val title = TextView(this).apply {
            text = "Hosting"
            setTextColor(Color.parseColor("#ffffff"))
            textSize = 21f
            setTypeface(typeface, android.graphics.Typeface.BOLD)
        }
        val chip = TextView(this).apply {
            text = model.statusLabel
            setTextColor(statusColor(model.status))
            textSize = 12f
            setTypeface(typeface, android.graphics.Typeface.BOLD)
            setPadding(dp(10), dp(5), dp(10), dp(5))
            background = rounded(Color.parseColor("#161d15"), Color.parseColor("#3b4a36"), dp(14))
        }
        header.addView(title, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
        header.addView(chip)
        hostingBox.addView(header, fullWidth(bottom = 12))

        hostingBox.addView(
            bodyText(model.line, Color.parseColor("#f2f5f0"), bold = false),
            fullWidth(bottom = 12),
        )

        if (authToken.isBlank() && model.status == HostingStatus.NOT_REQUESTED) {
            hostingBox.addView(
                bodyText(HostingRules.SIGN_IN_LINE, Color.parseColor("#b9c2b4"), bold = false),
                fullWidth(bottom = 10),
            )
        }

        if (model.showRequestButton) {
            val button = actionButton(
                label = model.requestLabel,
                primary = true,
                enabled = model.requestEnabled && !requesting,
            ) { requestHosting() }
            hostingBox.addView(button, fullWidth(bottom = 8))
        }

        if (model.showDeclinedLine) {
            hostingBox.addView(
                bodyText(HostingRules.DECLINED_LINE, Color.parseColor("#b9c2b4"), bold = false),
                fullWidth(bottom = 8),
            )
        }

        for (download in model.downloads) {
            val button = actionButton(download.label, primary = false, enabled = true) {
                openExternal(download.url)
            }
            hostingBox.addView(button, fullWidth(bottom = 8))
        }

        if (linkError.isNotBlank()) {
            hostingBox.addView(
                bodyText(linkError, Color.parseColor("#d6bcbc"), bold = false),
                fullWidth(bottom = 8),
            )
        }

        if (state.error.isNotBlank()) {
            hostingBox.addView(
                bodyText(state.error, Color.parseColor("#d6bcbc"), bold = false),
                fullWidth(bottom = 8),
            )
            if (authToken.isNotBlank()) {
                val retry = actionButton("Try again", primary = false, enabled = true) { refreshHosting() }
                hostingBox.addView(retry, fullWidth())
            }
        }
    }

    private fun openExternal(url: String) {
        linkError = ""
        // Downloads must open the real website in the browser, never the bundled WebView host.
        val safe = ListenerShellRules.externalBrowserUrl(url)
        if (safe == null || !ListenerShellRules.isAbsoluteHttps(safe)) {
            linkError = "Could not open the download page."
            renderHosting()
            return
        }
        try {
            startActivity(
                Intent(Intent.ACTION_VIEW, Uri.parse(safe)).apply {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                },
            )
        } catch (_: Exception) {
            linkError = "Could not open the download page."
            renderHosting()
        }
    }

    private fun statusColor(status: HostingStatus): Int = when (status) {
        HostingStatus.APPROVED -> Color.parseColor("#8fae7b")
        HostingStatus.PENDING -> Color.parseColor("#d8e4d1")
        HostingStatus.DECLINED -> Color.parseColor("#d6bcbc")
        HostingStatus.NOT_REQUESTED -> Color.parseColor("#b9c2b4")
    }

    private fun bodyText(value: String, color: Int, bold: Boolean): TextView =
        TextView(this).apply {
            text = value
            setTextColor(color)
            textSize = 15f
            setLineSpacing(0f, 1.15f)
            if (bold) setTypeface(typeface, android.graphics.Typeface.BOLD)
        }

    private fun actionButton(
        label: String,
        primary: Boolean,
        enabled: Boolean,
        onClick: () -> Unit,
    ): Button =
        Button(this).apply {
            text = label
            isAllCaps = false
            textSize = 15f
            setTypeface(typeface, android.graphics.Typeface.BOLD)
            setTextColor(if (primary) Color.parseColor("#0b0d0b") else Color.parseColor("#8fae7b"))
            background = rounded(
                if (primary) Color.parseColor("#8fae7b") else Color.parseColor("#1b221a"),
                if (primary) Color.parseColor("#8fae7b") else Color.parseColor("#3b4a36"),
                dp(10),
            )
            stateListAnimator = null
            isEnabled = enabled
            alpha = if (enabled) 1f else 0.45f
            setOnClickListener { onClick() }
        }

    private fun rounded(fill: Int, stroke: Int, radius: Int): GradientDrawable =
        GradientDrawable().apply {
            shape = GradientDrawable.RECTANGLE
            setColor(fill)
            setStroke(dp(1), stroke)
            cornerRadius = radius.toFloat()
        }

    private fun fullWidth(bottom: Int = 0): LinearLayout.LayoutParams =
        LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.WRAP_CONTENT,
        ).apply {
            bottomMargin = dp(bottom)
        }

    private fun dp(value: Int): Int = (value * resources.displayMetrics.density).toInt()

    private fun returnToListener() {
        startActivity(
            Intent(this, MainActivity::class.java).apply {
                addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
            },
        )
        finish()
    }

    companion object {
        const val EXTRA_AUTH_TOKEN = "freq_auth_token"
    }
}
