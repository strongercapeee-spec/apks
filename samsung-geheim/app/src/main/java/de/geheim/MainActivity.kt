package de.geheim

import android.Manifest
import android.app.Activity
import android.app.AlertDialog
import android.content.ClipData
import android.content.ClipboardManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.res.ColorStateList
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.Switch
import android.widget.TextView
import android.widget.Toast

/** Einstellungstabelle von Android. */
enum class T { SYSTEM, SECURE, GLOBAL }

sealed class Eintrag(val titel: String, val info: String) {
    class Schalter(titel: String, info: String, val t: T, val key: String,
                   val an: String = "1", val aus: String = "0", val standardAn: Boolean = false) : Eintrag(titel, info)
    class Auswahl(titel: String, info: String, val t: T, val key: String,
                  val optionen: List<Pair<String, String>>) : Eintrag(titel, info)
    class Symbol(titel: String, val slot: String) : Eintrag(titel, "Symbol in der Statusleiste anzeigen")
    class Dns(titel: String, info: String) : Eintrag(titel, info)
    class Oeffnen(titel: String, info: String, val ziele: List<() -> Intent>) : Eintrag(titel, info)
    class Code(val code: String, titel: String) : Eintrag(titel, code)
}

class Kategorie(val name: String, val beschreibung: String, val farbe: Int, val symbol: String, val eintraege: List<Eintrag>)

class MainActivity : Activity() {

    private val HG = Color.BLACK
    private val KARTE = Color.rgb(23, 23, 26)
    private val TEXT = Color.rgb(250, 250, 250)
    private val GRAU = Color.rgb(160, 160, 166)
    private val BLAU = Color.rgb(62, 145, 255)
    private val LINIE = Color.rgb(48, 48, 52)

    private lateinit var scroll: ScrollView
    private var offen: Kategorie? = null

    private fun comp(pkg: String, cls: String): () -> Intent = { Intent().setComponent(ComponentName(pkg, cls)) }
    private fun aktion(a: String): () -> Intent = { Intent(a) }

    private val kategorien by lazy { listOf(
        Kategorie("Anzeige & Animationen", "Bildwiederholrate, Animationstempo, Timeout", Color.rgb(138, 201, 38), "☀", listOf(
            Eintrag.Auswahl("Fensteranimation", "Tempo beim Öffnen von Fenstern", T.GLOBAL, "window_animation_scale", skalen()),
            Eintrag.Auswahl("Übergangsanimation", "Tempo von Übergängen zwischen Apps", T.GLOBAL, "transition_animation_scale", skalen()),
            Eintrag.Auswahl("Animator-Dauer", "Allgemeines Animationstempo im System", T.GLOBAL, "animator_duration_scale", skalen()),
            Eintrag.Auswahl("Bewegungsglättung (Samsung)", "Versteckter Modus der Bildwiederholrate", T.SECURE, "refresh_rate_mode",
                listOf("Standard (60 Hz)" to "0", "Adaptiv" to "1", "Hoch (immer max.)" to "2")),
            Eintrag.Auswahl("Minimale Bildwiederholrate", "Verhindert, dass das Display heruntertaktet", T.SYSTEM, "min_refresh_rate",
                listOf("Automatisch" to "0", "60 Hz" to "60.0", "90 Hz" to "90.0", "120 Hz" to "120.0")),
            Eintrag.Auswahl("Bildschirm-Timeout", "Auch Werte, die das Menü nicht anbietet", T.SYSTEM, "screen_off_timeout",
                listOf("15 Sekunden" to "15000", "30 Sekunden" to "30000", "1 Minute" to "60000", "10 Minuten" to "600000",
                    "30 Minuten" to "1800000", "1 Stunde" to "3600000", "24 Stunden" to "86400000")),
            Eintrag.Schalter("Akku in Prozent", "Prozentzahl neben dem Akkusymbol", T.SYSTEM, "display_battery_percentage"),
            Eintrag.Auswahl("Schriftgröße (erweitert)", "Größer/kleiner als im normalen Menü möglich", T.SYSTEM, "font_scale",
                listOf("Sehr klein (0,8)" to "0.8", "Klein (0,9)" to "0.9", "Normal (1,0)" to "1.0", "Groß (1,15)" to "1.15",
                    "Sehr groß (1,3)" to "1.3", "Riesig (1,6)" to "1.6", "Maximal (2,0)" to "2.0")),
        )),
        Kategorie("Statusleiste", "Einzelne Symbole ausblenden", Color.rgb(245, 107, 30), "▤", listOf(
            Eintrag.Symbol("VoLTE / HD", "volte"),
            Eintrag.Symbol("WLAN-Anrufe", "vowifi"),
            Eintrag.Symbol("NFC", "nfc"),
            Eintrag.Symbol("Wecker", "alarm_clock"),
            Eintrag.Symbol("Bluetooth", "bluetooth"),
            Eintrag.Symbol("Bildschirmdrehung", "rotate"),
            Eintrag.Symbol("Kopfhörer", "headset"),
            Eintrag.Symbol("Standort", "location"),
            Eintrag.Symbol("Nicht stören", "zen"),
            Eintrag.Symbol("Hotspot", "hotspot"),
            Eintrag.Symbol("Datensparmodus", "data_saver"),
            Eintrag.Symbol("Flugmodus", "airplane"),
            Eintrag.Symbol("Arbeitsprofil", "managed_profile"),
            Eintrag.Symbol("Bildschirm übertragen", "cast"),
            Eintrag.Symbol("Lautlos / Vibration", "volume"),
        )),
        Kategorie("Akku & Leistung", "Versteckte Energie-Schalter", Color.rgb(76, 196, 92), "▮", listOf(
            Eintrag.Schalter("Energiesparmodus", "Direkt ein-/ausschalten", T.GLOBAL, "low_power"),
            Eintrag.Schalter("Adaptiver Akku", "Android-Akkuverwaltung für Apps", T.GLOBAL, "adaptive_battery_management_enabled", standardAn = true),
            Eintrag.Schalter("App-Standby", "Unbenutzte Apps im Hintergrund schlafen legen", T.GLOBAL, "app_standby_enabled", standardAn = true),
            Eintrag.Schalter("Mobile Daten immer aktiv", "Aus = spart Akku, wenn WLAN verbunden ist", T.GLOBAL, "mobile_data_always_on", standardAn = true),
            Eintrag.Schalter("Bluetooth-Suche im Hintergrund", "Aus = spart Akku", T.GLOBAL, "ble_scan_always_enabled"),
            Eintrag.Schalter("WLAN-Suche im Hintergrund", "Aus = spart Akku", T.GLOBAL, "wifi_scan_always_enabled"),
            Eintrag.Schalter("WLAN-Suchdrosselung", "Begrenzt, wie oft Apps nach WLAN suchen", T.GLOBAL, "wifi_scan_throttle_enabled", standardAn = true),
        )),
        Kategorie("Multitasking", "Fenster, Entwickler & Bedienung", Color.rgb(62, 145, 255), "❐", listOf(
            Eintrag.Schalter("Freie Fenster (Freeform)", "Apps in frei verschiebbaren Fenstern", T.GLOBAL, "enable_freeform_support"),
            Eintrag.Schalter("Alle Apps skalierbar", "Auch Apps, die Split-Screen sperren", T.GLOBAL, "force_resizable_activities"),
            Eintrag.Schalter("Entwickleroptionen", "Ohne 7× auf die Buildnummer zu tippen", T.GLOBAL, "development_settings_enabled"),
            Eintrag.Schalter("Berührungen anzeigen", "Punkt bei jedem Antippen", T.SYSTEM, "show_touches"),
            Eintrag.Schalter("Zeigerposition", "Koordinaten-Overlay für Touch", T.SYSTEM, "pointer_location"),
            Eintrag.Schalter("Pop-up-Benachrichtigungen", "Heads-up-Banner oben am Bildschirm", T.GLOBAL, "heads_up_notifications_enabled", standardAn = true),
            Eintrag.Schalter("Kamera per Seitentaste", "Doppelt drücken startet Kamera (aus = 1)", T.SECURE, "camera_double_tap_power_gesture_disabled", an = "0", aus = "1", standardAn = true),
        )),
        Kategorie("Verbindungen", "Privates DNS, Werbeblocker, Hotspot", Color.rgb(40, 120, 240), "≋", listOf(
            Eintrag.Dns("Privates DNS / Werbeblocker", "Systemweiter Werbeblocker per DNS"),
            Eintrag.Schalter("Hotspot-Sperre umgehen", "Hotspot ohne Tarif-Prüfung (dun = 0)", T.GLOBAL, "tether_dun_required", an = "0", aus = "1"),
            Eintrag.Auswahl("Captive-Portal-Prüfung", "Login-Seiten-Erkennung im WLAN", T.GLOBAL, "captive_portal_mode",
                listOf("Aus" to "0", "Nachfragen (Standard)" to "1", "Netz meiden" to "2")),
        )),
        Kategorie("Kamera & Ton", "Auslöseton und mehr", Color.rgb(132, 94, 247), "♪", listOf(
            Eintrag.Schalter("Kamera-Auslöseton erzwingen", "Aus = Auslöseton kann stumm geschaltet werden", T.SYSTEM, "csc_pref_camera_forced_shuttersound_key", standardAn = true),
            Eintrag.Schalter("Ton bei Bildschirmaufnahme", "Samsung-Screenshot-Ton", T.SYSTEM, "screenshot_sound", standardAn = true),
            Eintrag.Schalter("Ladeton", "Ton beim Anstecken des Ladekabels", T.GLOBAL, "charging_sounds_enabled", standardAn = true),
        )),
        Kategorie("Versteckte Menüs", "System-Seiten ohne Eintrag in den Einstellungen", Color.rgb(230, 70, 90), "⋯", listOf(
            Eintrag.Oeffnen("Telefon- & Netzinfo", "Signal, Netztyp, bevorzugtes Netz (LTE/5G)", listOf(
                comp("com.android.phone", "com.android.phone.settings.RadioInfo"),
                comp("com.android.settings", "com.android.settings.RadioInfo"))),
            Eintrag.Oeffnen("Benachrichtigungsprotokoll", "Alle bisherigen Benachrichtigungen", listOf(
                comp("com.android.settings", "com.android.settings.Settings\$NotificationStationActivity"),
                comp("com.android.settings", "com.android.settings.Settings\$NotificationHistoryActivity"))),
            Eintrag.Oeffnen("Laufende Dienste", "Was gerade im Hintergrund läuft", listOf(
                comp("com.android.settings", "com.android.settings.Settings\$DevRunningServicesActivity"))),
            Eintrag.Oeffnen("System UI Tuner", "Versteckter Android-Tuner", listOf(
                comp("com.android.systemui", "com.android.systemui.tuner.TunerActivity"))),
            Eintrag.Oeffnen("Samsung Hardware-Test", "Display, Sensoren, Lautsprecher testen", listOf(
                comp("com.sec.android.app.hwmoduletest", "com.sec.android.app.hwmoduletest.HwModuleTest"))),
            Eintrag.Oeffnen("Service-Modus (Funk)", "Samsung Netz-/Band-Informationen", listOf(
                comp("com.sec.android.RilServiceModeApp", "com.sec.android.RilServiceModeApp.ServiceModeApp"))),
            Eintrag.Oeffnen("Akku-Diagnose (Samsung Members)", "Akkuzustand prüfen", listOf(
                comp("com.samsung.android.voc", "com.samsung.android.voc.diagnosis.hardware.DiagnosisDetailActivity"),
                { packageManager.getLaunchIntentForPackage("com.samsung.android.voc") ?: Intent("x") })),
            Eintrag.Oeffnen("Entwickleroptionen", "Direkt öffnen", listOf(aktion(Settings.ACTION_APPLICATION_DEVELOPMENT_SETTINGS))),
            Eintrag.Oeffnen("Alle Apps (inkl. System)", "Komplette App-Liste", listOf(aktion(Settings.ACTION_MANAGE_ALL_APPLICATIONS_SETTINGS))),
            Eintrag.Oeffnen("Akku-Optimierung pro App", "Ausnahmen festlegen", listOf(aktion(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS))),
            Eintrag.Oeffnen("Nutzungsdatenzugriff", "Welche Apps Nutzungsdaten lesen", listOf(aktion(Settings.ACTION_USAGE_ACCESS_SETTINGS))),
        )),
        Kategorie("Geheimcodes", "Samsung-Codes für das Telefon-Wählfeld", Color.rgb(120, 120, 130), "#", listOf(
            Eintrag.Code("*#0*#", "Hardware-Testmenü"),
            Eintrag.Code("*#0228#", "Akkustatus"),
            Eintrag.Code("*#1234#", "Firmware-Version"),
            Eintrag.Code("*#06#", "IMEI anzeigen"),
            Eintrag.Code("*#0011#", "Netz-Info (Service-Modus)"),
            Eintrag.Code("*#7353#", "Schnelltest-Menü"),
            Eintrag.Code("*#2663#", "Touch-Firmware"),
            Eintrag.Code("*#0283#", "Audio-Loopback-Test"),
            Eintrag.Code("*#12580*369#", "Software-/Hardware-Info"),
            Eintrag.Code("*#9900#", "SysDump / Logs"),
        )),
    ) }

    private fun skalen() = listOf("Aus" to "0", "0,25×" to "0.25", "0,5× (schnell)" to "0.5", "0,75×" to "0.75",
        "1× (Standard)" to "1.0", "1,5×" to "1.5", "2×" to "2.0", "5× (Zeitlupe)" to "5.0")

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.statusBarColor = HG
        window.navigationBarColor = HG
        scroll = ScrollView(this).apply { setBackgroundColor(HG); isVerticalScrollBarEnabled = false }
        setContentView(scroll)
        zeige()
        App.zeigeAbsturz(this)
    }

    override fun onResume() { super.onResume(); zeige() }

    @Deprecated("Deprecated in Java")
    override fun onBackPressed() {
        if (offen != null) { offen = null; zeige(); scroll.scrollTo(0, 0) } else super.onBackPressed()
    }

    private fun zeige() {
        val k = offen
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(12), dp(12), dp(12), dp(40))
        }
        if (k == null) hauptseite(root) else unterseite(root, k)
        scroll.removeAllViews()
        scroll.addView(root)
    }

    // ---------- Seiten ----------

    private fun hauptseite(root: LinearLayout) {
        root.addView(TextView(this).apply {
            text = "Geheime\nEinstellungen"
            textSize = 34f; setTextColor(TEXT); typeface = Typeface.DEFAULT_BOLD
            setPadding(dp(16), dp(70), dp(16), dp(10))
        })
        root.addView(TextView(this).apply {
            text = "${Build.MANUFACTURER.replaceFirstChar { it.uppercase() }} ${Build.MODEL} · Android ${Build.VERSION.RELEASE}"
            textSize = 14f; setTextColor(GRAU); setPadding(dp(16), 0, dp(16), dp(28))
        })

        if (!hatRecht()) root.addView(adbKarte())

        // Gruppen wie in den Samsung-Einstellungen
        val gruppen = listOf(listOf(0, 1), listOf(2, 3), listOf(4, 5), listOf(6, 7))
        for (g in gruppen) {
            val karte = karte()
            g.forEachIndexed { i, idx ->
                if (i > 0) karte.addView(trenner(dp(76)))
                val kat = kategorien[idx]
                karte.addView(kategorieZeile(kat))
            }
            root.addView(karte)
        }
    }

    private fun unterseite(root: LinearLayout, k: Kategorie) {
        root.addView(LinearLayout(this).apply {
            gravity = Gravity.CENTER_VERTICAL
            setPadding(dp(4), dp(16), dp(16), dp(20))
            addView(TextView(this@MainActivity).apply {
                text = "‹"; textSize = 34f; setTextColor(TEXT)
                setPadding(dp(14), 0, dp(18), dp(4))
                setOnClickListener { onBackPressed() }
            })
            addView(TextView(this@MainActivity).apply {
                text = k.name; textSize = 24f; setTextColor(TEXT); typeface = Typeface.DEFAULT_BOLD
            })
        })
        if (!hatRecht() && k.eintraege.any { it !is Eintrag.Oeffnen && it !is Eintrag.Code }) root.addView(adbKarte())

        val karte = karte()
        k.eintraege.forEachIndexed { i, e ->
            if (i > 0) karte.addView(trenner(dp(24)))
            karte.addView(eintragZeile(e))
        }
        root.addView(karte)

        root.addView(TextView(this).apply {
            text = "Nicht jede Option existiert auf jedem Gerät bzw. jeder One UI-Version. Änderungen lassen sich hier jederzeit zurückstellen."
            textSize = 13f; setTextColor(GRAU); setPadding(dp(20), dp(8), dp(20), 0)
        })
    }

    // ---------- Zeilen ----------

    private fun kategorieZeile(k: Kategorie): View = LinearLayout(this).apply {
        gravity = Gravity.CENTER_VERTICAL
        setPadding(dp(18), dp(16), dp(18), dp(16))
        background = klickHintergrund()
        addView(TextView(this@MainActivity).apply {
            text = k.symbol; textSize = 17f; setTextColor(Color.WHITE); gravity = Gravity.CENTER
            typeface = Typeface.DEFAULT_BOLD
            background = GradientDrawable().apply { shape = GradientDrawable.OVAL; setColor(k.farbe) }
            layoutParams = LinearLayout.LayoutParams(dp(38), dp(38)).apply { rightMargin = dp(20) }
        })
        addView(LinearLayout(this@MainActivity).apply {
            orientation = LinearLayout.VERTICAL
            addView(titelText(k.name))
            addView(infoText(k.beschreibung))
        })
        setOnClickListener { offen = k; zeige(); scroll.scrollTo(0, 0) }
    }

    private fun eintragZeile(e: Eintrag): View {
        val zeile = LinearLayout(this).apply {
            gravity = Gravity.CENTER_VERTICAL
            setPadding(dp(24), dp(16), dp(20), dp(16))
            background = klickHintergrund()
        }
        val texte = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
        }
        zeile.addView(texte)
        texte.addView(titelText(e.titel))

        when (e) {
            is Eintrag.Schalter -> {
                texte.addView(infoText(e.info))
                val sw = schalter(istAn(e))
                zeile.addView(sw)
                val umschalten = {
                    val neu = !istAn(e)
                    if (schreibe(e.t, e.key, if (neu) e.an else e.aus)) sw.isChecked = neu
                    else sw.isChecked = istAn(e)
                }
                sw.setOnClickListener { umschalten() }
                zeile.setOnClickListener { umschalten() }
            }
            is Eintrag.Symbol -> {
                val sw = schalter(!versteckt().contains(e.slot))
                zeile.addView(sw)
                val umschalten = {
                    val liste = versteckt().toMutableSet()
                    if (!liste.remove(e.slot)) liste.add(e.slot)
                    if (schreibe(T.SECURE, "icon_blacklist", liste.joinToString(","))) sw.isChecked = !liste.contains(e.slot)
                    else sw.isChecked = !versteckt().contains(e.slot)
                }
                sw.setOnClickListener { umschalten() }
                zeile.setOnClickListener { umschalten() }
            }
            is Eintrag.Auswahl -> {
                val aktuell = lese(e.t, e.key)
                val name = e.optionen.firstOrNull { gleich(it.second, aktuell) }?.first ?: (aktuell ?: "Standard")
                texte.addView(wertText(name))
                texte.addView(infoText(e.info))
                zeile.setOnClickListener {
                    val idx = e.optionen.indexOfFirst { gleich(it.second, lese(e.t, e.key)) }
                    AlertDialog.Builder(this).setTitle(e.titel)
                        .setSingleChoiceItems(e.optionen.map { it.first }.toTypedArray(), idx) { d, w ->
                            schreibe(e.t, e.key, e.optionen[w].second); d.dismiss(); zeige()
                        }
                        .setNegativeButton("Abbrechen", null).show()
                }
            }
            is Eintrag.Dns -> {
                val modus = lese(T.GLOBAL, "private_dns_mode")
                val host = lese(T.GLOBAL, "private_dns_specifier")
                val anzeige = when (modus) {
                    "off" -> "Aus"
                    "hostname" -> dnsListe.firstOrNull { it.second == host }?.first ?: (host ?: "Eigener Server")
                    else -> "Automatisch"
                }
                texte.addView(wertText(anzeige))
                texte.addView(infoText(e.info))
                zeile.setOnClickListener {
                    val namen = (listOf("Aus", "Automatisch") + dnsListe.map { it.first }).toTypedArray()
                    AlertDialog.Builder(this).setTitle(e.titel).setItems(namen) { _, w ->
                        when (w) {
                            0 -> schreibe(T.GLOBAL, "private_dns_mode", "off")
                            1 -> schreibe(T.GLOBAL, "private_dns_mode", "opportunistic")
                            else -> if (schreibe(T.GLOBAL, "private_dns_specifier", dnsListe[w - 2].second))
                                schreibe(T.GLOBAL, "private_dns_mode", "hostname")
                        }
                        zeige()
                    }.setNegativeButton("Abbrechen", null).show()
                }
            }
            is Eintrag.Oeffnen -> {
                texte.addView(infoText(e.info))
                zeile.addView(TextView(this).apply { text = "›"; textSize = 24f; setTextColor(GRAU) })
                zeile.setOnClickListener { starte(e) }
            }
            is Eintrag.Code -> {
                texte.addView(wertText(e.code))
                zeile.addView(TextView(this).apply { text = "☎"; textSize = 20f; setTextColor(BLAU) })
                zeile.setOnClickListener {
                    try {
                        startActivity(Intent(Intent.ACTION_DIAL, Uri.parse("tel:" + Uri.encode(e.code))))
                    } catch (_: Throwable) { toast("Telefon-App nicht gefunden") }
                }
            }
        }
        return zeile
    }

    private val dnsListe = listOf(
        "AdGuard (Werbeblocker)" to "dns.adguard-dns.com",
        "AdGuard Familie (+ Jugendschutz)" to "family.adguard-dns.com",
        "Cloudflare (schnell)" to "one.one.one.one",
        "Cloudflare (Malware-Schutz)" to "security.cloudflare-dns.com",
        "Quad9 (Sicherheit)" to "dns.quad9.net",
        "Mullvad (Werbeblocker)" to "adblock.dns.mullvad.net",
    )

    private fun starte(e: Eintrag.Oeffnen) {
        for (z in e.ziele) {
            try { startActivity(z().addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); return } catch (_: Throwable) {}
        }
        toast("Auf diesem Gerät nicht verfügbar")
    }

    // ---------- Einstellungen lesen/schreiben ----------

    private fun hatRecht() = checkSelfPermission(Manifest.permission.WRITE_SECURE_SETTINGS) == PackageManager.PERMISSION_GRANTED

    private fun lese(t: T, key: String): String? = try {
        when (t) {
            T.SYSTEM -> Settings.System.getString(contentResolver, key)
            T.SECURE -> Settings.Secure.getString(contentResolver, key)
            T.GLOBAL -> Settings.Global.getString(contentResolver, key)
        }
    } catch (_: Throwable) { null }

    private fun schreibe(t: T, key: String, wert: String): Boolean {
        return try {
            val ok = when (t) {
                T.SYSTEM -> Settings.System.putString(contentResolver, key, wert)
                T.SECURE -> Settings.Secure.putString(contentResolver, key, wert)
                T.GLOBAL -> Settings.Global.putString(contentResolver, key, wert)
            }
            if (!ok) toast("Konnte nicht gespeichert werden")
            ok
        } catch (_: SecurityException) {
            if (t == T.SYSTEM && !hatRecht() && !Settings.System.canWrite(this)) {
                toast("Bitte \"Systemeinstellungen ändern\" erlauben")
                try {
                    startActivity(Intent(Settings.ACTION_MANAGE_WRITE_SETTINGS, Uri.parse("package:$packageName")))
                } catch (_: Throwable) {}
            } else {
                zeigeAdbHilfe()
            }
            false
        } catch (e: Throwable) {
            toast("Fehler: ${e.message}")
            false
        }
    }

    private fun istAn(e: Eintrag.Schalter): Boolean {
        val w = lese(e.t, e.key) ?: return e.standardAn
        return w == e.an
    }

    private fun versteckt(): Set<String> =
        (lese(T.SECURE, "icon_blacklist") ?: "").split(",").map { it.trim() }.filter { it.isNotEmpty() }.toSet()

    private fun gleich(a: String, b: String?): Boolean {
        if (b == null) return false
        val x = a.toDoubleOrNull(); val y = b.toDoubleOrNull()
        return if (x != null && y != null) x == y else a == b
    }

    // ---------- ADB-Hinweis ----------

    private val befehl get() = "adb shell pm grant $packageName android.permission.WRITE_SECURE_SETTINGS"

    private fun adbKarte(): View = karte().apply {
        setPadding(dp(22), dp(20), dp(22), dp(20))
        addView(TextView(this@MainActivity).apply {
            text = "Einmalige Freischaltung nötig"
            textSize = 17f; setTextColor(TEXT); typeface = Typeface.DEFAULT_BOLD
        })
        addView(infoText("Versteckte System-Schalter darf nur eine per ADB freigeschaltete App ändern. Einmal am PC ausführen (USB-Debugging an):").apply {
            setPadding(0, dp(6), 0, dp(10))
        })
        addView(TextView(this@MainActivity).apply {
            text = befehl; textSize = 13f; setTextColor(BLAU); typeface = Typeface.MONOSPACE
            setTextIsSelectable(true)
        })
        addView(TextView(this@MainActivity).apply {
            text = "Befehl kopieren"
            textSize = 15f; setTextColor(Color.BLACK); typeface = Typeface.DEFAULT_BOLD; gravity = Gravity.CENTER
            background = GradientDrawable().apply { cornerRadius = dp(24).toFloat(); setColor(Color.rgb(190, 190, 186)) }
            setPadding(dp(24), dp(12), dp(24), dp(12))
            layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
                topMargin = dp(16); gravity = Gravity.CENTER_HORIZONTAL
            }
            setOnClickListener { kopiere() }
        })
    }

    private fun zeigeAdbHilfe() {
        AlertDialog.Builder(this)
            .setTitle("Freischaltung fehlt")
            .setMessage("Diese Einstellung ist geschützt. Am PC mit USB-Debugging einmal ausführen:\n\n$befehl\n\nOhne PC geht es z. B. mit Shizuku oder LADB (WLAN-Debugging).")
            .setPositiveButton("Befehl kopieren") { _, _ -> kopiere() }
            .setNegativeButton("OK", null).show()
    }

    private fun kopiere() {
        (getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager).setPrimaryClip(ClipData.newPlainText("ADB", befehl))
        toast("Kopiert")
    }

    // ---------- One UI Bausteine ----------

    private fun karte() = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        background = GradientDrawable().apply { cornerRadius = dp(26).toFloat(); setColor(KARTE) }
        clipToOutline = true
        layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
            bottomMargin = dp(18)
        }
    }

    private fun trenner(links: Int) = View(this).apply {
        setBackgroundColor(LINIE)
        layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 1).apply {
            leftMargin = links; rightMargin = dp(24)
        }
    }

    private fun titelText(s: String) = TextView(this).apply { text = s; textSize = 18f; setTextColor(TEXT) }
    private fun infoText(s: String) = TextView(this).apply { text = s; textSize = 13.5f; setTextColor(GRAU); setPadding(0, dp(2), 0, 0) }
    private fun wertText(s: String) = TextView(this).apply { text = s; textSize = 14.5f; setTextColor(BLAU); setPadding(0, dp(2), 0, 0) }

    private fun schalter(an: Boolean) = Switch(this).apply {
        isChecked = an
        val zustaende = arrayOf(intArrayOf(android.R.attr.state_checked), intArrayOf())
        thumbTintList = ColorStateList(zustaende, intArrayOf(Color.WHITE, Color.rgb(200, 200, 200)))
        trackTintList = ColorStateList(zustaende, intArrayOf(BLAU, Color.rgb(90, 90, 96)))
        layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
            leftMargin = dp(12)
        }
    }

    private fun klickHintergrund() = android.graphics.drawable.RippleDrawable(
        ColorStateList.valueOf(Color.argb(40, 255, 255, 255)), null, GradientDrawable().apply { setColor(Color.WHITE) })

    private fun toast(s: String) = Toast.makeText(this, s, Toast.LENGTH_SHORT).show()
    private fun dp(v: Int) = (v * resources.displayMetrics.density).toInt()
}
