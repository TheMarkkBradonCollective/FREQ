package com.tmbcworks.freq.listener

import android.content.Intent
import android.os.Bundle
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.TextView
import androidx.appcompat.app.AppCompatActivity

class SettingsActivity : AppCompatActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val prefs = getSharedPreferences(MainActivity.PREFS, MODE_PRIVATE)
        val input =
            EditText(this).apply {
                hint = getString(R.string.pref_listener_url)
                setText(prefs.getString(MainActivity.KEY_LISTENER_URL, ""))
                setPadding(32, 32, 32, 32)
            }

        val summary =
            TextView(this).apply {
                text = getString(R.string.pref_listener_url_summary)
                setPadding(32, 24, 32, 8)
                textSize = 14f
            }

        val save =
            Button(this).apply {
                text = "Save"
                setOnClickListener {
                    prefs.edit()
                        .putString(MainActivity.KEY_LISTENER_URL, input.text.toString().trim())
                        .apply()
                    returnToListener()
                }
            }

        val useBundled =
            Button(this).apply {
                text = "Use the app on this phone"
                setOnClickListener {
                    input.setText("")
                    prefs.edit().remove(MainActivity.KEY_LISTENER_URL).apply()
                    returnToListener()
                }
            }

        val layout =
            LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
                addView(summary)
                addView(input)
                addView(save)
                addView(useBundled)
            }
        setContentView(layout)
    }

    private fun returnToListener() {
        startActivity(
            Intent(this, MainActivity::class.java).apply {
                addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
            },
        )
        finish()
    }
}
