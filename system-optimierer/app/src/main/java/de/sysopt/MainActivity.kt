package de.sysopt

import android.app.Activity
import android.app.ActivityManager
import android.app.AppOpsManager
import android.app.usage.StorageStatsManager
import android.app.usage.UsageStatsManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ApplicationInfo
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.BatteryManager
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.os.Process
import android.os.StatFs
import android.os.SystemClock
import android.provider.Settings
import android.text.format.Formatter
import android.view.Gravity
import android.view.View
import android.widget.Button
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast

class MainActivity : Activity() {

    private val GRUEN = Color.rgb(46, 125, 50)
    private val ORANGE = Color.rgb(239, 108, 0)
    private val ROT = Color.rgb(198, 40, 40)
    private val BLAU = Color.rgb(21, 101, 192)
    private val GRAU = Color.rgb(97, 97, 97)
    private val TEXT = Color.rgb(33, 33, 33)

    private lateinit var root: LinearLayout
    private var appErgebnis: List<AppEintrag>? = null
    private var analyseLaeuft = false

    data class AppEintrag(
        val name: String,
        val paket: String,
        val gesamt: Long,
        val cache: Long,
        val zuletztGenutzt: Long
    )

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(14), dp(18), dp(14), dp(28))
        }
        val scroll = ScrollView(this).apply {
            setBackgroundColor(Color.rgb(240, 242, 245))
            addView(root)
        }
        setContentView(scroll)
        App.zeigeAbsturz(this)
    }

    override fun onResume() {
        super.onResume()
        aufbauen()
    }

    // ---------------------------------------------------------------- Aufbau

    private fun aufbauen() {
        root.removeAllViews()
        val g = Erkennung.geraet(this)
        val h = Erkennung.herkunft(this, g)

        // Kopf
        root.addView(TextView(this).apply {
            text = "System-Optimierer"
            textSize = 26f
            setTypeface(typeface, Typeface.BOLD)
            setTextColor(TEXT)
        })
        root.addView(TextView(this).apply {
            text = if (g.istA57) "✅ Samsung Galaxy A57 erkannt (${g.modellCode})"
            else "📱 Erkannt: ${g.name} (${g.modellCode})"
            textSize = 15f
            setTextColor(if (g.istA57) GRUEN else BLAU)
            setPadding(0, dp(4), 0, dp(10))
        })

        geraetKarte(g)
        herkunftKarte(h)
        val tipps = zustandKarte(g)
        optimierungKarte(g, tipps)
        appKarte()
    }

    private fun geraetKarte(g: Geraet) {
        val k = karte("📱 Gerät")
        zeile(k, "Name", g.name)
        zeile(k, "Hersteller", g.hersteller)
        zeile(k, "Modellcode", g.modellCode)
        zeile(k, "Android", g.android)
        if (g.oneUi.isNotBlank()) zeile(k, "One UI", g.oneUi)
        if (g.patch.isNotBlank()) zeile(k, "Sicherheitspatch", g.patch)
        zeile(k, "Firmware", g.firmware)
    }

    private fun herkunftKarte(h: Herkunft) {
        val k = karte("🌍 Herkunft & Region")

        k.addView(TextView(this).apply {
            text = h.landText
            textSize = 22f
            setTypeface(typeface, Typeface.BOLD)
            setTextColor(TEXT)
        })
        k.addView(TextView(this).apply {
            text = "ermittelt über: ${h.quelle}"
            textSize = 12f
            setTextColor(GRAU)
            setPadding(0, 0, 0, dp(8))
        })

        val (euText, euFarbe) = when (h.inEu) {
            true -> "✅ Ja – EU-Gerät" to GRUEN
            false -> "❌ Nein – kein EU-Gerät" to ROT
            null -> "❔ Nicht sicher bestimmbar" to ORANGE
        }
        zeile(k, "Aus der EU?", euText, euFarbe, fett = true)
        zeile(
            k, "EWR (EU + NO/IS/LI)?",
            when (h.inEwr) { true -> "Ja"; false -> "Nein"; null -> "unbekannt" }
        )
        trenner(k)
        zeile(k, "CSC-Code", h.csc)
        zeile(k, "CSC-Region", h.cscLand)
        zeile(k, "Firmware-Region", h.firmwareRegion)
        zeile(k, "Modellvariante", h.modellVariante)
        trenner(k)
        zeile(k, "SIM-Karte", h.simLand)
        zeile(k, "Mobilnetz", h.netzLand)
        zeile(k, "Spracheinstellung", h.sprachLand)
        zeile(k, "Zeitzone", h.zeitzone)
        hinweis(
            k,
            "Gerät-Herkunft = Firmware/CSC (wo es verkauft wurde). SIM und Netz zeigen nur, " +
                    "wo du gerade bist bzw. woher deine SIM stammt.",
            GRAU
        )
    }

    /** Zeigt RAM, Speicher, Akku usw. und liefert Optimierungs-Tipps zurück. */
    private fun zustandKarte(g: Geraet): List<String> {
        val k = karte("⚡ Systemzustand")
        val tipps = mutableListOf<String>()
        var punkte = 100

        // RAM
        val am = getSystemService(ACTIVITY_SERVICE) as ActivityManager
        val mi = ActivityManager.MemoryInfo().also { am.getMemoryInfo(it) }
        val ramBelegt = 100 - (mi.availMem * 100 / mi.totalMem).toInt()
        balken(
            k, "Arbeitsspeicher (RAM)",
            "${fmt(mi.totalMem - mi.availMem)} von ${fmt(mi.totalMem)} belegt",
            ramBelegt, 75, 88
        )
        if (ramBelegt >= 88) {
            punkte -= 20; tipps += "RAM fast voll: Ungenutzte Apps in der Übersicht schließen oder neu starten."
        } else if (ramBelegt >= 75) punkte -= 8

        // Speicher
        val st = StatFs(Environment.getDataDirectory().path)
        val gesamt = st.totalBytes
        val frei = st.availableBytes
        val speicherBelegt = 100 - (frei * 100 / gesamt).toInt()
        balken(
            k, "Interner Speicher",
            "${fmt(gesamt - frei)} von ${fmt(gesamt)} belegt (${fmt(frei)} frei)",
            speicherBelegt, 80, 92
        )
        if (speicherBelegt >= 92) {
            punkte -= 30; tipps += "Speicher fast voll – das bremst das System stark. Große/ungenutzte Apps und Videos löschen."
        } else if (speicherBelegt >= 80) {
            punkte -= 12; tipps += "Speicher über 80 % belegt: App-Analyse unten nutzen und Cache großer Apps leeren."
        }

        // Akku
        val bat = registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED))
        if (bat != null) {
            val level = bat.getIntExtra(BatteryManager.EXTRA_LEVEL, -1)
            val scale = bat.getIntExtra(BatteryManager.EXTRA_SCALE, 100)
            val prozent = if (level >= 0) level * 100 / scale else -1
            val temp = bat.getIntExtra(BatteryManager.EXTRA_TEMPERATURE, 0) / 10f
            val health = when (bat.getIntExtra(BatteryManager.EXTRA_HEALTH, 0)) {
                BatteryManager.BATTERY_HEALTH_GOOD -> "gut"
                BatteryManager.BATTERY_HEALTH_OVERHEAT -> "überhitzt"
                BatteryManager.BATTERY_HEALTH_DEAD -> "defekt"
                BatteryManager.BATTERY_HEALTH_COLD -> "zu kalt"
                BatteryManager.BATTERY_HEALTH_OVER_VOLTAGE -> "Überspannung"
                else -> "unbekannt"
            }
            val laedt = bat.getIntExtra(BatteryManager.EXTRA_STATUS, 0) ==
                    BatteryManager.BATTERY_STATUS_CHARGING
            zeile(k, "Akku", "$prozent %${if (laedt) " ⚡ lädt" else ""}")
            zeile(
                k, "Akku-Temperatur", "%.1f °C".format(temp),
                if (temp >= 42) ROT else if (temp >= 38) ORANGE else GRUEN
            )
            zeile(k, "Akku-Zustand", health, if (health == "gut") GRUEN else ORANGE)
            if (temp >= 40) {
                punkte -= 10; tipps += "Gerät ist warm (${"%.0f".format(temp)} °C): Hülle abnehmen, Spiele/Kamera pausieren."
            }
        }

        // Laufzeit
        val stunden = SystemClock.elapsedRealtime() / 3_600_000
        zeile(
            k, "Seit Neustart",
            if (stunden >= 24) "${stunden / 24} Tage ${stunden % 24} Std." else "$stunden Std.",
            if (stunden >= 24 * 7) ORANGE else TEXT
        )
        if (stunden >= 24 * 7) {
            punkte -= 8; tipps += "Seit über einer Woche nicht neu gestartet: Ein Neustart räumt RAM und Hintergrunddienste auf."
        }

        // Animationen
        val anim = try {
            Settings.Global.getFloat(contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f)
        } catch (_: Exception) {
            1f
        }
        zeile(k, "Animationsdauer", "${anim}x")
        if (anim > 0.5f) tipps += "Animationen auf 0,5x stellen (Entwickleroptionen) – das System fühlt sich spürbar schneller an."

        // Energiesparen
        val pm = getSystemService(POWER_SERVICE) as android.os.PowerManager
        if (pm.isPowerSaveMode) {
            zeile(k, "Energiesparmodus", "an (drosselt Leistung)", ORANGE)
            tipps += "Energiesparmodus ist aktiv und drosselt die CPU. Für volle Leistung ausschalten."
        }

        if (g.istSamsung) tipps += "Samsung „Gerätewartung → Automatisch optimieren“ einschalten (täglicher Auto-Neustart & Bereinigung)."

        // Gesamtwertung
        punkte = punkte.coerceIn(0, 100)
        val farbe = if (punkte >= 80) GRUEN else if (punkte >= 55) ORANGE else ROT
        k.addView(TextView(this).apply {
            text = "Gesamt: $punkte / 100"
            textSize = 20f
            setTypeface(typeface, Typeface.BOLD)
            setTextColor(farbe)
            setPadding(0, dp(10), 0, 0)
        }, 1)
        return tipps
    }

    private fun optimierungKarte(g: Geraet, tipps: List<String>) {
        val k = karte("🛠 Optimierung")
        if (tipps.isEmpty()) {
            hinweis(k, "👍 Alles im grünen Bereich – keine Empfehlungen.", GRUEN)
        } else {
            tipps.forEachIndexed { i, t -> hinweis(k, "${i + 1}. $t", TEXT) }
        }
        trenner(k)

        if (g.istSamsung) knopf(k, "Samsung Gerätewartung öffnen") { geraeteWartung() }
        knopf(k, "Speicher verwalten") {
            oeffne(Intent(Settings.ACTION_INTERNAL_STORAGE_SETTINGS))
        }
        knopf(k, "Akku-Optimierung der Apps") {
            oeffne(Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS))
        }
        knopf(k, "Entwickleroptionen (Animationen)") {
            if (!oeffne(Intent(Settings.ACTION_APPLICATION_DEVELOPMENT_SETTINGS), still = true)) {
                Toast.makeText(
                    this,
                    "Entwickleroptionen aktivieren: Einstellungen → Telefoninfo → Softwareinformationen → 7× auf „Buildnummer“ tippen",
                    Toast.LENGTH_LONG
                ).show()
            }
        }
        knopf(k, "Alle Apps verwalten") { oeffne(Intent(Settings.ACTION_APPLICATION_SETTINGS)) }
        hinweis(
            k,
            "Hinweis: Ohne Root darf keine App fremde Apps beenden oder deren Cache löschen. " +
                    "Diese App analysiert und bringt dich direkt zur richtigen Einstellung.",
            GRAU
        )
    }

    private fun appKarte() {
        val k = karte("📦 App-Analyse")
        if (!hatNutzungszugriff()) {
            hinweis(
                k,
                "Um Größe, Cache und letzte Nutzung aller Apps zu sehen, brauche ich den " +
                        "„Nutzungsdatenzugriff“. Tippe unten und aktiviere „System-Optimierer“.",
                TEXT
            )
            knopf(k, "Nutzungsdatenzugriff erlauben") {
                oeffne(Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS))
            }
            return
        }

        val ergebnis = appErgebnis
        if (ergebnis == null) {
            if (analyseLaeuft) {
                k.addView(ProgressBar(this))
                hinweis(k, "Apps werden analysiert …", GRAU)
            } else {
                knopf(k, "Apps jetzt analysieren") { appsAnalysieren() }
            }
            return
        }

        val cacheSumme = ergebnis.sumOf { it.cache }
        zeile(k, "Apps analysiert", ergebnis.size.toString())
        zeile(k, "Cache gesamt", fmt(cacheSumme), if (cacheSumme > 2_000_000_000L) ORANGE else TEXT)
        hinweis(k, "Tippe auf eine App → „Speicher“ → „Cache leeren“ oder deinstallieren.", GRAU)

        unterTitel(k, "🗑 Meister Cache")
        ergebnis.filter { it.cache > 0 }.sortedByDescending { it.cache }.take(8).forEach {
            appZeile(k, it, "Cache ${fmt(it.cache)}")
        }

        val grenze = System.currentTimeMillis() - 30L * 24 * 3600 * 1000
        val ungenutzt = ergebnis.filter { it.zuletztGenutzt < grenze }.sortedByDescending { it.gesamt }
        if (ungenutzt.isNotEmpty()) {
            unterTitel(k, "💤 Über 30 Tage nicht genutzt (${ungenutzt.size})")
            ungenutzt.take(10).forEach { appZeile(k, it, fmt(it.gesamt)) }
        }

        unterTitel(k, "📊 Größte Apps")
        ergebnis.sortedByDescending { it.gesamt }.take(8).forEach { appZeile(k, it, fmt(it.gesamt)) }

        knopf(k, "Neu analysieren") { appsAnalysieren() }
    }

    // ---------------------------------------------------------------- Logik

    private fun appsAnalysieren() {
        analyseLaeuft = true
        appErgebnis = null
        aufbauen()
        Thread {
            val liste = try {
                val pm = packageManager
                val ssm = getSystemService(StorageStatsManager::class.java)
                val usm = getSystemService(UsageStatsManager::class.java)
                val jetzt = System.currentTimeMillis()
                val nutzung = usm.queryAndAggregateUsageStats(jetzt - 90L * 24 * 3600 * 1000, jetzt)
                pm.getInstalledApplications(0)
                    .filter { it.flags and ApplicationInfo.FLAG_SYSTEM == 0 && it.packageName != packageName }
                    .mapNotNull { ai ->
                        try {
                            val s = ssm.queryStatsForPackage(ai.storageUuid, ai.packageName, Process.myUserHandle())
                            AppEintrag(
                                ai.loadLabel(pm).toString(),
                                ai.packageName,
                                s.appBytes + s.dataBytes + s.cacheBytes,
                                s.cacheBytes,
                                nutzung[ai.packageName]?.lastTimeUsed ?: 0L
                            )
                        } catch (_: Exception) {
                            null
                        }
                    }
            } catch (_: Exception) {
                emptyList()
            }
            runOnUiThread {
                analyseLaeuft = false
                appErgebnis = liste
                aufbauen()
            }
        }.start()
    }

    private fun hatNutzungszugriff(): Boolean {
        val ops = getSystemService(APP_OPS_SERVICE) as AppOpsManager
        val modus = if (Build.VERSION.SDK_INT >= 29) {
            ops.unsafeCheckOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), packageName)
        } else {
            @Suppress("DEPRECATION")
            ops.checkOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), packageName)
        }
        return modus == AppOpsManager.MODE_ALLOWED
    }

    private fun geraeteWartung() {
        val versuche = listOf(
            Intent().setComponent(
                ComponentName("com.samsung.android.lool", "com.samsung.android.sm.score.ui.ScoreBoardActivity")
            ),
            Intent("com.samsung.android.sm.ACTION_DASHBOARD"),
            packageManager.getLaunchIntentForPackage("com.samsung.android.lool"),
            Intent(Settings.ACTION_SETTINGS)
        )
        for (i in versuche) {
            if (i != null && oeffne(i, still = true)) return
        }
        Toast.makeText(this, "Gerätewartung nicht gefunden", Toast.LENGTH_SHORT).show()
    }

    private fun oeffne(intent: Intent, still: Boolean = false): Boolean = try {
        startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        true
    } catch (_: Exception) {
        if (!still) Toast.makeText(this, "Nicht verfügbar auf diesem Gerät", Toast.LENGTH_SHORT).show()
        false
    }

    private fun fmt(bytes: Long): String = Formatter.formatShortFileSize(this, bytes)

    // ---------------------------------------------------------------- UI-Bausteine

    private fun dp(v: Int) = (v * resources.displayMetrics.density).toInt()

    private fun karte(titel: String): LinearLayout {
        val k = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(16), dp(14), dp(16), dp(14))
            background = GradientDrawable().apply {
                setColor(Color.WHITE)
                cornerRadius = dp(14).toFloat()
            }
            elevation = dp(2).toFloat()
        }
        k.addView(TextView(this).apply {
            text = titel
            textSize = 18f
            setTypeface(typeface, Typeface.BOLD)
            setTextColor(TEXT)
            setPadding(0, 0, 0, dp(6))
        })
        root.addView(k, LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT
        ).apply { topMargin = dp(12) })
        return k
    }

    private fun zeile(p: LinearLayout, label: String, wert: String, farbe: Int = TEXT, fett: Boolean = false) {
        val z = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            setPadding(0, dp(3), 0, dp(3))
        }
        z.addView(TextView(this).apply {
            text = label
            textSize = 14f
            setTextColor(GRAU)
        }, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 0.42f))
        z.addView(TextView(this).apply {
            text = wert
            textSize = 14f
            setTextColor(farbe)
            if (fett) setTypeface(typeface, Typeface.BOLD)
        }, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 0.58f))
        p.addView(z)
    }

    private fun balken(p: LinearLayout, label: String, text: String, prozent: Int, gelb: Int, rot: Int) {
        val farbe = if (prozent >= rot) ROT else if (prozent >= gelb) ORANGE else GRUEN
        p.addView(TextView(this).apply {
            this.text = "$label – $prozent %"
            textSize = 14f
            setTextColor(TEXT)
            setPadding(0, dp(8), 0, dp(2))
        })
        p.addView(ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal).apply {
            max = 100
            progress = prozent
            progressTintList = android.content.res.ColorStateList.valueOf(farbe)
        })
        p.addView(TextView(this).apply {
            this.text = text
            textSize = 12f
            setTextColor(GRAU)
        })
    }

    private fun hinweis(p: LinearLayout, text: String, farbe: Int) {
        p.addView(TextView(this).apply {
            this.text = text
            textSize = 13f
            setTextColor(farbe)
            setPadding(0, dp(5), 0, dp(5))
        })
    }

    private fun unterTitel(p: LinearLayout, text: String) {
        p.addView(TextView(this).apply {
            this.text = text
            textSize = 15f
            setTypeface(typeface, Typeface.BOLD)
            setTextColor(TEXT)
            setPadding(0, dp(12), 0, dp(4))
        })
    }

    private fun trenner(p: LinearLayout) {
        p.addView(View(this).apply { setBackgroundColor(Color.rgb(224, 224, 224)) },
            LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, dp(1)).apply {
                topMargin = dp(8); bottomMargin = dp(8)
            })
    }

    private fun knopf(p: LinearLayout, text: String, aktion: () -> Unit) {
        p.addView(Button(this).apply {
            this.text = text
            isAllCaps = false
            setOnClickListener { aktion() }
        }, LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT
        ).apply { topMargin = dp(4) })
    }

    private fun appZeile(p: LinearLayout, a: AppEintrag, info: String) {
        val z = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(0, dp(7), 0, dp(7))
            isClickable = true
            setOnClickListener {
                oeffne(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:${a.paket}")))
            }
        }
        z.addView(TextView(this).apply {
            text = a.name
            textSize = 14f
            setTextColor(BLAU)
        }, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f))
        z.addView(TextView(this).apply {
            text = info
            textSize = 13f
            setTextColor(GRAU)
        })
        p.addView(z)
    }
}
