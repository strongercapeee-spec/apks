package de.meineapp

import android.app.Activity
import android.graphics.Color
import android.os.Bundle
import android.view.Gravity
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView

class MainActivity : Activity() {

    private var zaehler = 0

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        zaehler = savedInstanceState?.getInt("zaehler") ?: 0

        val titel = TextView(this).apply {
            text = "Hallo! 👋\nDiese APK wurde auf GitHub gebaut."
            textSize = 22f
            gravity = Gravity.CENTER
            setTextColor(Color.DKGRAY)
        }

        val anzeige = TextView(this).apply {
            text = zaehler.toString()
            textSize = 64f
            gravity = Gravity.CENTER
            setTextColor(Color.rgb(25, 118, 210))
            setPadding(0, 48, 0, 48)
        }

        val plusButton = Button(this).apply {
            text = "+1"
            setOnClickListener {
                zaehler++
                anzeige.text = zaehler.toString()
            }
        }

        val resetButton = Button(this).apply {
            text = "Zurücksetzen"
            setOnClickListener {
                zaehler = 0
                anzeige.text = "0"
            }
        }

        val layout = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setPadding(48, 48, 48, 48)
            setBackgroundColor(Color.WHITE)
            addView(titel)
            addView(anzeige)
            addView(plusButton)
            addView(resetButton)
        }

        setContentView(layout)
        App.zeigeAbsturz(this)
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        outState.putInt("zaehler", zaehler)
    }
}
