package com.freq.listener

import android.os.Bundle
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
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

        val save =
            Button(this).apply {
                text = "Save"
                setOnClickListener {
                    prefs.edit()
                        .putString(MainActivity.KEY_LISTENER_URL, input.text.toString().trim())
                        .apply()
                    finish()
                }
            }

        val layout =
            LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
                addView(input)
                addView(save)
            }
        setContentView(layout)
    }
}
