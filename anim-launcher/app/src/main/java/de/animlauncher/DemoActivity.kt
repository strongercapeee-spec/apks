package de.animlauncher

import android.app.Activity
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Bundle
import android.view.Gravity
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView

/** Beispiel-„App“, um die Öffnen-Animation zu testen. */
class DemoActivity : Activity() {

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val p = Preset.von(intent.getStringExtra("preset"))
        val d = resources.displayMetrics.density

        setContentView(LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setPadding((32 * d).toInt(), 0, (32 * d).toInt(), 0)
            background = GradientDrawable(
                GradientDrawable.Orientation.TL_BR,
                intArrayOf(Color.rgb(255, 112, 67), Color.rgb(171, 71, 188))
            )
            addView(TextView(this@DemoActivity).apply {
                text = p.emoji
                textSize = 72f
                gravity = Gravity.CENTER
            })
            addView(TextView(this@DemoActivity).apply {
                text = "So öffnet sich eine App mit „${p.titel}“"
                textSize = 22f
                setTypeface(typeface, Typeface.BOLD)
                setTextColor(Color.WHITE)
                gravity = Gravity.CENTER
                setPadding(0, (16 * d).toInt(), 0, (24 * d).toInt())
            })
            addView(Button(this@DemoActivity).apply {
                text = "Schließen"
                isAllCaps = false
                setOnClickListener { finish() }
            })
        })
    }
}
