package de.animlauncher

import android.Manifest
import android.app.Activity
import android.app.ActivityOptions
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Bundle
import android.provider.Settings
import android.view.Gravity
import android.view.View
import android.widget.Button
import android.widget.GridLayout
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.SeekBar
import android.widget.TextView
import android.widget.Toast

class EinstellungenActivity : Activity() {

    private val TEXT = Color.rgb(33, 33, 33)
    private val GRAU = Color.rgb(110, 110, 110)
    private val AKZENT = Color.rgb(98, 0, 238)
    private val GRUEN = Color.rgb(46, 125, 50)

    private lateinit var prefs: Prefs
    private lateinit var root: LinearLayout
    private lateinit var vorschau: GridLayout

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        prefs = Prefs(this)
        root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(14), dp(18), dp(14), dp(32))
        }
        setContentView(ScrollView(this).apply {
            setBackgroundColor(Color.rgb(243, 240, 250))
            addView(root)
        })
        App.zeigeAbsturz(this)
    }

    override fun onResume() {
        super.onResume()
        aufbauen()
    }

    private fun aufbauen() {
        root.removeAllViews()

        root.addView(TextView(this).apply {
            text = "🎬 Animationen"
            textSize = 26f
            setTypeface(typeface, Typeface.BOLD)
            setTextColor(TEXT)
        })
        root.addView(TextView(this).apply {
            text = "Presets für das Öffnen und Schließen von Apps"
            textSize = 14f
            setTextColor(GRAU)
        })

        startbildschirmKarte()
        oeffnenKarte()
        schliessenKarte()
        tempoKarte()
        systemKarte()
    }

    // ------------------------------------------------------------ Karten

    private fun startbildschirmKarte() {
        val k = karte("🏠 Startbildschirm")
        val aktiv = istStandard()
        text(
            k,
            if (aktiv) "✅ Anim-Startbildschirm ist aktiv – die Animationen laufen."
            else "Damit die Animationen beim Öffnen/Schließen aller Apps laufen, " +
                    "lege „Anim-Startbildschirm“ als Standard-Startbildschirm fest.",
            if (aktiv) GRUEN else TEXT
        )
        knopf(k, if (aktiv) "Startbildschirm ändern (z. B. zurück zu One UI Home)" else "Als Startbildschirm festlegen") {
            try {
                startActivity(Intent(Settings.ACTION_HOME_SETTINGS))
            } catch (_: Exception) {
                startActivity(Intent(Settings.ACTION_SETTINGS))
            }
        }
    }

    private fun oeffnenKarte() {
        val k = karte("🚀 App öffnen")
        text(k, "Auswählen, dann ▶ zum Testen.", GRAU)
        Preset.values().forEach { p ->
            presetZeile(k, p, p == prefs.oeffnen,
                waehlen = { prefs.oeffnen = p; aufbauen() },
                testen = { oeffnenTesten(p) })
        }
    }

    private fun schliessenKarte() {
        val k = karte("🏁 App schließen")
        text(k, "Spielt, wenn du zum Startbildschirm zurückkehrst.", GRAU)

        vorschau = GridLayout(this).apply {
            columnCount = 4
            setPadding(dp(8), dp(12), dp(8), dp(12))
            background = GradientDrawable(
                GradientDrawable.Orientation.TL_BR,
                intArrayOf(Color.rgb(63, 81, 181), Color.rgb(156, 39, 176))
            ).apply { cornerRadius = dp(14).toFloat() }
        }
        val farben = intArrayOf(
            0xFFFF7043.toInt(), 0xFF66BB6A.toInt(), 0xFF42A5F5.toInt(), 0xFFFFCA28.toInt(),
            0xFFAB47BC.toInt(), 0xFF26C6DA.toInt(), 0xFFEC407A.toInt(), 0xFF8D6E63.toInt()
        )
        farben.forEach { f ->
            vorschau.addView(View(this).apply {
                background = GradientDrawable().apply {
                    setColor(f); cornerRadius = dp(12).toFloat()
                }
            }, GridLayout.LayoutParams().apply {
                width = dp(46); height = dp(46)
                setMargins(dp(10), dp(8), dp(10), dp(8))
            })
        }
        k.addView(vorschau, LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT
        ).apply { gravity = Gravity.CENTER_HORIZONTAL; bottomMargin = dp(8) })

        Preset.values().forEach { p ->
            presetZeile(k, p, p == prefs.schliessen,
                waehlen = { prefs.schliessen = p; aufbauen(); vorschauSpielen(p) },
                testen = { vorschauSpielen(p) })
        }
    }

    private fun tempoKarte() {
        val k = karte("⏱ Tempo")
        val label = TextView(this).apply {
            textSize = 15f
            setTextColor(TEXT)
        }
        fun anzeigen(t: Float) {
            label.text = "Dauer: %.1fx  %s".format(
                t, if (t < 0.95f) "(schneller)" else if (t > 1.05f) "(langsamer)" else "(normal)"
            )
        }
        anzeigen(prefs.tempo)
        k.addView(label)
        k.addView(SeekBar(this).apply {
            max = 15 // 0.5 .. 2.0
            progress = ((prefs.tempo - 0.5f) * 10).toInt()
            setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
                override fun onProgressChanged(sb: SeekBar, p: Int, vomNutzer: Boolean) {
                    val t = 0.5f + p / 10f
                    prefs.tempo = t
                    anzeigen(t)
                }
                override fun onStartTrackingTouch(sb: SeekBar) {}
                override fun onStopTrackingTouch(sb: SeekBar) {
                    vorschauSpielen(prefs.schliessen)
                }
            })
        })
        text(k, "Gilt für Icon- und Startbildschirm-Animationen. Die Fenster-Animation beim Öffnen hat eine feste Länge.", GRAU)
    }

    private fun systemKarte() {
        val k = karte("⚙️ System-Animationen (alle Apps)")
        val darf = checkSelfPermission(Manifest.permission.WRITE_SECURE_SETTINGS) ==
                PackageManager.PERMISSION_GRANTED
        val aktuell = try {
            Settings.Global.getFloat(contentResolver, Settings.Global.WINDOW_ANIMATION_SCALE, 1f)
        } catch (_: Exception) {
            1f
        }
        text(k, "Aktuelle System-Animationsgeschwindigkeit: ${aktuell}x", TEXT)

        if (darf) {
            val zeile = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
            listOf("Aus" to 0f, "0.5x" to 0.5f, "1x" to 1f, "1.5x" to 1.5f).forEach { (name, wert) ->
                zeile.addView(Button(this).apply {
                    text = name
                    isAllCaps = false
                    setOnClickListener { systemSetzen(wert) }
                }, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f))
            }
            k.addView(zeile)
        } else {
            val befehl = "adb shell pm grant $packageName android.permission.WRITE_SECURE_SETTINGS"
            text(
                k,
                "Optional: Um die Animationsgeschwindigkeit des ganzen Systems hier umzuschalten, " +
                        "einmalig per PC (ADB) diese Berechtigung geben:",
                GRAU
            )
            k.addView(TextView(this).apply {
                text = befehl
                textSize = 12f
                typeface = Typeface.MONOSPACE
                setTextColor(TEXT)
                setTextIsSelectable(true)
                setPadding(dp(8), dp(8), dp(8), dp(8))
                setBackgroundColor(Color.rgb(236, 236, 236))
            })
            knopf(k, "Befehl kopieren") {
                val cm = getSystemService(CLIPBOARD_SERVICE) as ClipboardManager
                cm.setPrimaryClip(ClipData.newPlainText("adb", befehl))
                Toast.makeText(this, "Kopiert", Toast.LENGTH_SHORT).show()
            }
            knopf(k, "Stattdessen Entwickleroptionen öffnen") {
                try {
                    startActivity(Intent(Settings.ACTION_APPLICATION_DEVELOPMENT_SETTINGS))
                } catch (_: Exception) {
                    Toast.makeText(
                        this,
                        "Erst aktivieren: Einstellungen → Telefoninfo → Softwareinformationen → 7× „Buildnummer“",
                        Toast.LENGTH_LONG
                    ).show()
                }
            }
        }
        text(
            k,
            "Hinweis: Eigene Öffnen-/Schließen-Effekte wirken für Apps, die über den Anim-Startbildschirm " +
                    "gestartet werden. Komplett eigene Animationen überall im System (z. B. aus Benachrichtigungen) " +
                    "erlaubt Android nur mit Root.",
            GRAU
        )
    }

    // ------------------------------------------------------------ Aktionen

    private fun oeffnenTesten(p: Preset) {
        val i = Intent(this, DemoActivity::class.java).putExtra("preset", p.id)
        startActivity(i, ActivityOptions.makeCustomAnimation(this, p.oeffnenAnim, R.anim.launcher_exit).toBundle())
    }

    private fun vorschauSpielen(p: Preset) {
        vorschau.post { Anim.homeRein(vorschau, p, prefs.tempo) }
    }

    private fun systemSetzen(wert: Float) {
        try {
            val cr = contentResolver
            Settings.Global.putFloat(cr, Settings.Global.WINDOW_ANIMATION_SCALE, wert)
            Settings.Global.putFloat(cr, Settings.Global.TRANSITION_ANIMATION_SCALE, wert)
            Settings.Global.putFloat(cr, Settings.Global.ANIMATOR_DURATION_SCALE, wert)
            Toast.makeText(this, "System-Animationen: ${wert}x", Toast.LENGTH_SHORT).show()
        } catch (e: Exception) {
            Toast.makeText(this, "Fehler: ${e.message}", Toast.LENGTH_LONG).show()
        }
        aufbauen()
    }

    private fun istStandard(): Boolean {
        val info = packageManager.resolveActivity(
            Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME),
            PackageManager.MATCH_DEFAULT_ONLY
        )
        return info?.activityInfo?.packageName == packageName
    }

    // ------------------------------------------------------------ UI-Bausteine

    private fun dp(v: Int) = (v * resources.displayMetrics.density).toInt()

    private fun karte(titel: String): LinearLayout {
        val k = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(16), dp(14), dp(16), dp(14))
            background = GradientDrawable().apply {
                setColor(Color.WHITE)
                cornerRadius = dp(16).toFloat()
            }
            elevation = dp(2).toFloat()
        }
        k.addView(TextView(this).apply {
            text = titel
            textSize = 18f
            setTypeface(typeface, Typeface.BOLD)
            setTextColor(TEXT)
            setPadding(0, 0, 0, dp(4))
        })
        root.addView(k, LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT
        ).apply { topMargin = dp(14) })
        return k
    }

    private fun text(p: LinearLayout, s: String, farbe: Int) {
        p.addView(TextView(this).apply {
            text = s
            textSize = 13f
            setTextColor(farbe)
            setPadding(0, dp(4), 0, dp(6))
        })
    }

    private fun knopf(p: LinearLayout, s: String, aktion: () -> Unit) {
        p.addView(Button(this).apply {
            text = s
            isAllCaps = false
            setOnClickListener { aktion() }
        }, LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT
        ).apply { topMargin = dp(4) })
    }

    private fun presetZeile(
        p: LinearLayout, preset: Preset, gewaehlt: Boolean,
        waehlen: () -> Unit, testen: () -> Unit
    ) {
        val z = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(dp(10), dp(8), dp(6), dp(8))
            background = GradientDrawable().apply {
                setColor(if (gewaehlt) Color.rgb(237, 231, 246) else Color.TRANSPARENT)
                cornerRadius = dp(10).toFloat()
                if (gewaehlt) setStroke(dp(2), AKZENT)
            }
            setOnClickListener { waehlen() }
        }
        z.addView(TextView(this).apply {
            text = "${if (gewaehlt) "◉" else "○"}  ${preset.emoji} ${preset.titel}\n      ${preset.info}"
            textSize = 15f
            setTextColor(if (gewaehlt) AKZENT else TEXT)
        }, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f))
        z.addView(Button(this).apply {
            text = "▶"
            setOnClickListener { testen() }
        }, LinearLayout.LayoutParams(dp(56), LinearLayout.LayoutParams.WRAP_CONTENT))
        p.addView(z, LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT
        ).apply { topMargin = dp(4) })
    }
}
