package de.animlauncher

import android.app.Activity
import android.app.ActivityOptions
import android.content.ComponentName
import android.content.Intent
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.Drawable
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.text.TextUtils
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.BaseAdapter
import android.widget.GridView
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextClock
import android.widget.TextView

class LauncherActivity : Activity() {

    data class App(val label: String, val paket: String, val klasse: String, val icon: Drawable)

    private lateinit var prefs: Prefs
    private lateinit var grid: GridView
    private var apps: List<App> = emptyList()
    private var zurueck = false
    private val handler = Handler(Looper.getMainLooper())

    private val adapter = object : BaseAdapter() {
        override fun getCount() = apps.size
        override fun getItem(position: Int) = apps[position]
        override fun getItemId(position: Int) = position.toLong()
        override fun getView(position: Int, convertView: View?, parent: ViewGroup?): View {
            val zelle = (convertView as? LinearLayout) ?: neueZelle()
            if (convertView != null) Anim.zuruecksetzen(zelle)
            val app = apps[position]
            (zelle.getChildAt(0) as ImageView).setImageDrawable(app.icon)
            (zelle.getChildAt(1) as TextView).text = app.label
            return zelle
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        prefs = Prefs(this)

        window.statusBarColor = Color.TRANSPARENT
        window.navigationBarColor = Color.TRANSPARENT
        @Suppress("DEPRECATION")
        window.decorView.systemUiVisibility =
            View.SYSTEM_UI_FLAG_LAYOUT_STABLE or View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN or
                    View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION

        val wurzel = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(12), dp(56), dp(12), dp(48))
        }

        wurzel.addView(TextClock(this).apply {
            format24Hour = "HH:mm"
            format12Hour = "HH:mm"
            textSize = 56f
            setTextColor(Color.WHITE)
            setShadowLayer(8f, 0f, 2f, 0x88000000.toInt())
            gravity = Gravity.CENTER_HORIZONTAL
        })
        wurzel.addView(TextClock(this).apply {
            format24Hour = "EEEE, d. MMMM"
            format12Hour = "EEEE, d. MMMM"
            textSize = 16f
            setTextColor(Color.WHITE)
            setShadowLayer(6f, 0f, 1f, 0x88000000.toInt())
            gravity = Gravity.CENTER_HORIZONTAL
        })

        wurzel.addView(TextView(this).apply {
            text = "🎬  Animationen"
            textSize = 14f
            setTextColor(Color.WHITE)
            setTypeface(typeface, Typeface.BOLD)
            setPadding(dp(16), dp(8), dp(16), dp(8))
            background = GradientDrawable().apply {
                setColor(0x55000000)
                cornerRadius = dp(20).toFloat()
            }
            setOnClickListener {
                startActivity(Intent(this@LauncherActivity, EinstellungenActivity::class.java))
            }
        }, LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT
        ).apply {
            gravity = Gravity.CENTER_HORIZONTAL
            topMargin = dp(12); bottomMargin = dp(16)
        })

        grid = GridView(this).apply {
            numColumns = 4
            verticalSpacing = dp(14)
            stretchMode = GridView.STRETCH_COLUMN_WIDTH
            selector = GradientDrawable().apply { setColor(Color.TRANSPARENT) }
            clipChildren = false
            clipToPadding = false
            adapter = this@LauncherActivity.adapter
            setOnItemClickListener { _, view, pos, _ -> starten(apps[pos], view) }
            setOnItemLongClickListener { _, _, pos, _ ->
                startActivity(
                    Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:${apps[pos].paket}"))
                )
                true
            }
        }
        wurzel.addView(grid, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, 0, 1f))
        setContentView(wurzel)
        App.zeigeAbsturz(this)

        ladeApps(animieren = true)
    }

    override fun onRestart() {
        super.onRestart()
        zurueck = true
    }

    override fun onResume() {
        super.onResume()
        if (zurueck) {
            zurueck = false
            grid.post { Anim.homeRein(grid, prefs.schliessen, prefs.tempo) }
            ladeApps(animieren = false)
        }
    }

    @Deprecated("Startbildschirm: Zurück-Taste ignorieren")
    override fun onBackPressed() {
        // Auf dem Startbildschirm passiert bei „Zurück“ nichts
    }

    private fun starten(app: App, zelle: View) {
        val p = prefs.oeffnen
        Anim.iconTippen(zelle, p, prefs.tempo)
        val intent = Intent(Intent.ACTION_MAIN)
            .addCategory(Intent.CATEGORY_LAUNCHER)
            .setComponent(ComponentName(app.paket, app.klasse))
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED)
        val optionen = ActivityOptions.makeCustomAnimation(this, p.oeffnenAnim, R.anim.launcher_exit)
        handler.postDelayed({
            try {
                startActivity(intent, optionen.toBundle())
            } catch (_: Exception) {
            }
        }, 90)
    }

    private fun ladeApps(animieren: Boolean) {
        Thread {
            val pm = packageManager
            val liste = pm.queryIntentActivities(
                Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER), 0
            ).map {
                App(it.loadLabel(pm).toString(), it.activityInfo.packageName, it.activityInfo.name, it.loadIcon(pm))
            }.sortedBy { it.label.lowercase() }

            runOnUiThread {
                val geaendert = liste.map { it.klasse } != apps.map { it.klasse }
                if (geaendert) {
                    apps = liste
                    adapter.notifyDataSetChanged()
                }
                if (animieren) grid.post { Anim.homeRein(grid, prefs.schliessen, prefs.tempo) }
            }
        }.start()
    }

    private fun neueZelle(): LinearLayout = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        gravity = Gravity.CENTER_HORIZONTAL
        setPadding(dp(4), dp(4), dp(4), dp(4))
        addView(ImageView(this@LauncherActivity), LinearLayout.LayoutParams(dp(54), dp(54)))
        addView(TextView(this@LauncherActivity).apply {
            textSize = 12f
            setTextColor(Color.WHITE)
            setShadowLayer(5f, 0f, 1f, 0xAA000000.toInt())
            gravity = Gravity.CENTER_HORIZONTAL
            maxLines = 1
            ellipsize = TextUtils.TruncateAt.END
            setPadding(0, dp(4), 0, 0)
        })
    }

    private fun dp(v: Int) = (v * resources.displayMetrics.density).toInt()
}
