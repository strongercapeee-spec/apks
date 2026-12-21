package de.fernbedienung

import android.app.Activity
import android.app.AlertDialog
import android.content.Context
import android.content.SharedPreferences
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.hardware.ConsumerIrManager
import android.os.Bundle
import android.text.InputType
import android.view.Gravity
import android.view.HapticFeedbackConstants
import android.view.View
import android.widget.AdapterView
import android.widget.ArrayAdapter
import android.widget.Button
import android.widget.CheckBox
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.Spinner
import android.widget.TextView
import java.util.concurrent.Executors

class MainActivity : Activity() {

    private lateinit var inhalt: LinearLayout
    private lateinit var prefs: SharedPreferences
    private val bg = Executors.newSingleThreadExecutor()
    private val bg2 = Executors.newCachedThreadPool()
    @Volatile private var scanLauf = 0
    private var ir: ConsumerIrManager? = null
    private var suche: Suche? = null
    private var steuerung: Steuerung? = null
    private var tab = 0
    private var inSteuerung = false

    // Eingaben bleiben beim Tab-Wechsel erhalten
    private var irMarke = 0
    private var eigenProto = 0
    private var eigenAdr = "04"
    private var eigenCmd = "08"
    private var sigUdp = false
    private var sigIp = ""
    private var sigPort = ""
    private var sigText = ""
    private var sigHex = false
    private var sigMac = ""
    private var manuellIp = ""
    private var pjPasswort = ""

    private val dp get() = resources.displayMetrics.density
    private fun px(v: Int) = (v * dp).toInt()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        prefs = getSharedPreferences("fb", Context.MODE_PRIVATE)
        ir = getSystemService(Context.CONSUMER_IR_SERVICE) as? ConsumerIrManager

        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(Color.parseColor("#F5F5F7"))
        }
        inhalt = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(px(16), px(16), px(16), px(16))
        }
        root.addView(ScrollView(this).apply { addView(inhalt) }, LinearLayout.LayoutParams(-1, 0, 1f))

        val leiste = LinearLayout(this).apply { setBackgroundColor(Color.WHITE) }
        val namen = listOf("📡 Infrarot", "🔍 Netzwerk", "✉ Signal")
        for ((i, n) in namen.withIndex()) {
            leiste.addView(Button(this).apply {
                text = n
                isAllCaps = false
                setOnClickListener { wechsle(i) }
            }, LinearLayout.LayoutParams(0, px(56), 1f))
        }
        root.addView(leiste, LinearLayout.LayoutParams(-1, -2))
        setContentView(root)
        App.zeigeAbsturz(this)
        wechsle(0)
    }

    override fun onDestroy() {
        super.onDestroy()
        suche?.stop()
        steuerung?.schliessen()
        bg.shutdownNow()
        scanLauf++
    }

    @Deprecated("Deprecated in Java")
    override fun onBackPressed() {
        if (inSteuerung) {
            schliesseSteuerung()
            wechsle(1)
        } else super.onBackPressed()
    }

    private fun schliesseSteuerung() {
        val s = steuerung
        steuerung = null
        inSteuerung = false
        if (s != null) bg.execute { s.schliessen() }
    }

    private fun wechsle(t: Int) {
        if (inSteuerung) schliesseSteuerung()
        tab = t
        inhalt.removeAllViews()
        when (t) {
            0 -> zeigeIr()
            1 -> zeigeNetz()
            else -> zeigeSignal()
        }
    }

    // ------------------------------------------------------------ Helfer

    private fun titel(t: String) = TextView(this).apply {
        text = t; textSize = 24f; setTypeface(null, Typeface.BOLD); setTextColor(Color.parseColor("#1C1C1E"))
    }

    private fun text(t: String, groesse: Float = 14f, farbe: String = "#555555") = TextView(this).apply {
        text = t; textSize = groesse; setTextColor(Color.parseColor(farbe)); setPadding(0, px(6), 0, px(6))
    }

    private fun karte(): LinearLayout = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        setPadding(px(14), px(12), px(14), px(12))
        background = GradientDrawable().apply { setColor(Color.WHITE); cornerRadius = px(14).toFloat() }
        layoutParams = LinearLayout.LayoutParams(-1, -2).apply { topMargin = px(12) }
    }

    private fun knopf(t: String, klick: (Button) -> Unit) = Button(this).apply {
        text = t; isAllCaps = false
        setOnClickListener { it.performHapticFeedback(HapticFeedbackConstants.KEYBOARD_TAP); klick(this) }
    }

    private fun feld(hinweis: String, wert: String, zahl: Boolean = false) = EditText(this).apply {
        hint = hinweis; setText(wert); setSingleLine(true)
        if (zahl) inputType = InputType.TYPE_CLASS_NUMBER
    }

    private fun auswahl(eintraege: List<String>, start: Int, geaendert: (Int) -> Unit) = Spinner(this).apply {
        adapter = ArrayAdapter(this@MainActivity, android.R.layout.simple_spinner_dropdown_item, eintraege)
        setSelection(start)
        onItemSelectedListener = object : AdapterView.OnItemSelectedListener {
            var erster = true
            override fun onItemSelected(p: AdapterView<*>?, v: View?, pos: Int, id: Long) {
                if (erster) { erster = false; if (pos == start) return }
                geaendert(pos)
            }
            override fun onNothingSelected(p: AdapterView<*>?) {}
        }
    }

    /** Raster mit 3 Spalten; null = leerer Platz. */
    private fun raster(tasten: List<Taste?>, klick: (Taste) -> Unit): LinearLayout {
        val g = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        for (zeile in tasten.chunked(3)) {
            val r = LinearLayout(this)
            for (t in zeile) {
                val v: View = if (t == null) View(this) else knopf(t.label) { klick(t) }.apply { textSize = 16f }
                r.addView(v, LinearLayout.LayoutParams(0, px(60), 1f).apply { setMargins(px(3), px(3), px(3), px(3)) })
            }
            g.addView(r)
        }
        return g
    }

    // ------------------------------------------------------------ Tab 1: Infrarot

    private fun sendeIr(s: IrProto.Signal?, status: TextView) {
        val m = ir
        if (m == null || !m.hasIrEmitter()) { status.text = "Kein IR-Sender in diesem Gerät."; return }
        if (s == null) { status.text = "Taste für diese Marke nicht belegt"; return }
        try {
            m.transmit(s.frequenz, s.muster)
            status.text = "✔ IR-Signal gesendet (${s.frequenz / 1000} kHz, ${s.muster.size} Impulse)"
        } catch (e: Exception) {
            status.text = "Fehler: ${e.message}"
        }
    }

    private fun zeigeIr() {
        inhalt.addView(titel("Infrarot-Fernbedienung"))
        val hat = ir?.hasIrEmitter() == true
        inhalt.addView(text(
            if (hat) "IR-Sender gefunden. Richte das Handy auf Fernseher oder Beamer."
            else "⚠ Dieses Handy hat keinen IR-Sender (Blaster). Nutze den Tab „Netzwerk“ für WLAN-Geräte.",
            14f, if (hat) "#2E7D32" else "#C62828"
        ))
        val status = text("")

        val k = karte()
        k.addView(text("Marke", 13f))
        val namen = Marken.liste.map { it.name } + "Eigener Code"
        val tastenHalter = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        k.addView(auswahl(namen, irMarke) { irMarke = it; baueIrTasten(tastenHalter, status) })
        k.addView(tastenHalter)
        inhalt.addView(k)
        baueIrTasten(tastenHalter, status)

        // Eigener Code / Code-Suche
        val e = karte()
        e.addView(text("Eigener Code (z. B. Beamer)", 16f, "#1C1C1E").apply { setTypeface(null, Typeface.BOLD) })
        e.addView(text("Wenn dein Gerät nicht in der Liste ist: Protokoll, Adresse und Befehl (hex) eintragen. " +
                "Mit ◀ ▶ die Adresse durchprobieren, bis das Gerät reagiert (nur für deine eigenen Geräte).", 12f))
        val protos = listOf("NEC (8 Bit Adresse)", "NEC erweitert (16 Bit)", "Samsung32", "Sony 12 Bit")
        val protoId = listOf("NEC", "NECX", "SAMSUNG", "SONY")
        e.addView(auswahl(protos, eigenProto) { eigenProto = it })
        val zeile = LinearLayout(this)
        val adr = feld("Adresse hex", eigenAdr)
        val cmd = feld("Befehl hex", eigenCmd)
        zeile.addView(adr, LinearLayout.LayoutParams(0, -2, 1f))
        zeile.addView(cmd, LinearLayout.LayoutParams(0, -2, 1f))
        e.addView(zeile)
        fun lies(f: EditText) = f.text.toString().trim().removePrefix("0x").toIntOrNull(16)
        fun senden() {
            eigenAdr = adr.text.toString(); eigenCmd = cmd.text.toString()
            val a = lies(adr); val c = lies(cmd)
            if (a == null || c == null) { status.text = "Bitte gültige Hex-Werte eingeben"; return }
            sendeIr(IrProto.kodiere(protoId[eigenProto], a, c), status)
        }
        fun schritt(f: EditText, d: Int) {
            val v = lies(f) ?: 0
            f.setText("%02X".format((v + d) and (if (f === adr && eigenProto == 1) 0xFFFF else 0xFF)))
            senden()
        }
        val tasten = LinearLayout(this)
        tasten.addView(knopf("◀ Adr") { schritt(adr, -1) }, LinearLayout.LayoutParams(0, -2, 1f))
        tasten.addView(knopf("Senden") { senden() }, LinearLayout.LayoutParams(0, -2, 1f))
        tasten.addView(knopf("Adr ▶") { schritt(adr, 1) }, LinearLayout.LayoutParams(0, -2, 1f))
        e.addView(tasten)
        val tasten2 = LinearLayout(this)
        tasten2.addView(knopf("◀ Befehl") { schritt(cmd, -1) }, LinearLayout.LayoutParams(0, -2, 1f))
        tasten2.addView(knopf("Befehl ▶") { schritt(cmd, 1) }, LinearLayout.LayoutParams(0, -2, 1f))
        e.addView(tasten2)
        inhalt.addView(e)

        inhalt.addView(status)
        inhalt.addView(text("Hinweis: Handys können keine IR-Signale empfangen/lernen – nur senden. " +
                "Codes bekannter Marken sind eingebaut, andere kannst du oben eintragen.", 12f, "#8E8E93"))
    }

    private fun baueIrTasten(halter: LinearLayout, status: TextView) {
        halter.removeAllViews()
        if (irMarke >= Marken.liste.size) return
        val marke = Marken.liste[irMarke]
        halter.addView(raster(Std.filter(marke.befehle.keys)) { t -> sendeIr(marke.signal(t.id), status) })
    }

    // ------------------------------------------------------------ Tab 2: Netzwerk

    private fun zeigeNetz() {
        inhalt.addView(titel("Geräte im WLAN"))
        inhalt.addView(text("Sucht Fernseher, Beamer und Streaming-Geräte im selben WLAN (SSDP, mDNS, Port-Scan)."))
        val info = text("")
        val liste = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }

        fun aktualisieren() {
            val s = suche ?: return
            liste.removeAllViews()
            val l = s.liste()
            info.text = (if (s.laeuft) "Suche läuft … " else "Suche beendet. ") + "${l.size} Gerät(e)"
            for (g in l) liste.addView(geraeteKarte(g))
        }
        val s = suche ?: Suche(this) { runOnUiThread { if (tab == 1 && !inSteuerung) aktualisieren() } }.also { suche = it }

        inhalt.addView(knopf("🔍 Suche starten") { s.start() }.apply { textSize = 16f },
            LinearLayout.LayoutParams(-1, px(56)))
        inhalt.addView(info)
        inhalt.addView(liste)

        val m = karte()
        m.addView(text("Manuell verbinden", 16f, "#1C1C1E").apply { setTypeface(null, Typeface.BOLD) })
        val ip = feld("IP-Adresse, z. B. 192.168.1.50", manuellIp)
        m.addView(ip)
        val arten = listOf(Art.ROKU, Art.SAMSUNG, Art.LG, Art.PJLINK)
        var gewaehlt = 0
        m.addView(auswahl(arten.map { it.anzeige }, 0) { gewaehlt = it })
        m.addView(knopf("Verbinden") {
            manuellIp = ip.text.toString().trim()
            if (manuellIp.isEmpty()) return@knopf
            val g = Geraet(manuellIp).apply { art = arten[gewaehlt]; name = art.anzeige }
            oeffneSteuerung(g)
        })
        inhalt.addView(m)
        aktualisieren()
    }

    private fun geraeteKarte(g: Geraet): View {
        val k = karte()
        k.addView(text(g.name.ifEmpty { g.art.anzeige }, 17f, "#1C1C1E").apply { setTypeface(null, Typeface.BOLD) })
        k.addView(text("${g.ip} · ${g.art.anzeige}" + if (g.art.steuerbar) " · steuerbar" else " · nur erkannt", 13f))
        if (g.infos.isNotEmpty()) k.addView(text(g.infos.joinToString(", "), 12f, "#8E8E93"))
        k.setOnClickListener { oeffneSteuerung(g) }
        return k
    }

    private fun oeffneSteuerung(g: Geraet) {
        if (!g.art.steuerbar) {
            AlertDialog.Builder(this)
                .setTitle(g.name.ifEmpty { g.art.anzeige })
                .setMessage("${g.ip}\n\nFür diesen Gerätetyp gibt es kein offenes Steuerprotokoll in dieser App. " +
                        "Du kannst die IP in den Tab „Signal“ übernehmen und eigene Befehle senden – oder per Infrarot steuern.")
                .setPositiveButton("IP übernehmen") { _, _ -> sigIp = g.ip; wechsle(2) }
                .setNegativeButton("Schließen", null)
                .show()
            return
        }
        suche?.stop()
        steuerung?.schliessen()
        val st: Steuerung = when (g.art) {
            Art.ROKU -> RokuSteuerung(g.ip)
            Art.SAMSUNG -> SamsungSteuerung(g.ip, prefs)
            Art.LG -> LgSteuerung(g.ip, prefs)
            else -> PjSteuerung(g.ip, pjPasswort)
        }
        steuerung = st
        inSteuerung = true
        inhalt.removeAllViews()

        inhalt.addView(knopf("← Zurück zur Liste") { schliesseSteuerung(); wechsle(1) })
        inhalt.addView(titel(g.name.ifEmpty { g.art.anzeige }))
        inhalt.addView(text("${g.ip} · ${g.art.anzeige}"))
        val status = text(when (g.art) {
            Art.SAMSUNG -> "Beim ersten Mal erscheint am Fernseher eine Anfrage – bitte „Zulassen“ wählen."
            Art.LG -> "Experimentell. Beim ersten Mal am Fernseher die Kopplung bestätigen. Einschalten nur per Wake-on-LAN/IR."
            Art.PJLINK -> "PJLink: Standardprotokoll für Beamer (Netzwerksteuerung muss im Beamer aktiv sein)."
            else -> "Bereit."
        }, 13f, "#1C1C1E")
        inhalt.addView(status)

        if (st is PjSteuerung) {
            val pw = feld("PJLink-Passwort (falls gesetzt)", pjPasswort).apply {
                inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD
            }
            inhalt.addView(pw)
            pw.setOnFocusChangeListener { _, _ -> pjPasswort = pw.text.toString(); st.passwort = pjPasswort }
            pw.addTextChangedListener(object : android.text.TextWatcher {
                override fun afterTextChanged(s: android.text.Editable?) { pjPasswort = s.toString(); st.passwort = pjPasswort }
                override fun beforeTextChanged(s: CharSequence?, a: Int, b: Int, c: Int) {}
                override fun onTextChanged(s: CharSequence?, a: Int, b: Int, c: Int) {}
            })
        }
        inhalt.addView(raster(st.raster()) { t ->
            status.text = "Sende …"
            bg.execute {
                val r = st.senden(t.id)
                runOnUiThread { if (steuerung === st) status.text = r }
            }
        })
    }

    private fun fuelle(liste: LinearLayout, info: TextView, ip: EditText, port: EditText) {
        val s = suche ?: return
        liste.removeAllViews()
        val l = s.liste()
        info.text = (if (s.laeuft) "Suche läuft … (bis ~45 s) " else "Suche beendet. ") + "${l.size} Gerät(e)"
        for (g in l) {
            val z = karte()
            z.addView(text(g.name.ifEmpty { g.art.anzeige }, 15f, "#1C1C1E").apply { setTypeface(null, Typeface.BOLD) })
            z.addView(text("${g.ip} · ${g.art.anzeige}" + if (g.ports.isNotEmpty()) " · Ports ${g.ports.joinToString(", ")}" else "", 12f))
            z.addView(knopf("Übernehmen") {
                ip.setText(g.ip); sigIp = g.ip
                g.besterPort()?.let { port.setText(it.toString()); sigPort = it.toString() }
            })
            liste.addView(z)
        }
    }

    // ------------------------------------------------------------ Tab 3: Eigenes Signal

    private fun zeigeSignal() {
        inhalt.addView(titel("Eigenes Signal senden"))
        inhalt.addView(text("Schicke beliebige Daten per TCP oder UDP an ein Gerät im Netzwerk – z. B. Beamer-Befehle."))

        val k = karte()
        val ip = feld("IP-Adresse", sigIp)
        val port = feld("Port", sigPort, zahl = true)

        // ---- Finder: sucht Geräte im WLAN und trägt IP + Port ein
        val f = karte()
        f.addView(text("🔍 Geräte-Finder", 16f, "#1C1C1E").apply { setTypeface(null, Typeface.BOLD) })
        f.addView(text("Durchsucht das WLAN gründlich (SSDP, mDNS, 22 typische Ports, Web-Seiten, PJLink) " +
                "und trägt IP und passenden Port automatisch ein.", 12f))
        val fInfo = text("")
        val fListe = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        val fs = suche ?: Suche(this) { runOnUiThread { if (tab == 2 && !inSteuerung) fuelle(fListe, fInfo, ip, port) } }.also { suche = it }
        f.addView(knopf("🔍 WLAN gründlich absuchen") { fs.start() }.apply { textSize = 16f })
        f.addView(fInfo); f.addView(fListe)
        inhalt.addView(f)
        fuelle(fListe, fInfo, ip, port)

        k.addView(auswahl(listOf("TCP", "UDP"), if (sigUdp) 1 else 0) { sigUdp = it == 1 })
        val daten = feld("Daten (Text, \\r \\n erlaubt)", sigText)
        val hex = CheckBox(this).apply { text = "Daten sind Hex (z. B. 02 00 00 00)"; isChecked = sigHex }
        val ergebnis = text("").apply { typeface = Typeface.MONOSPACE; textSize = 12f }
        k.addView(ip); k.addView(port); k.addView(daten); k.addView(hex)
        k.addView(knopf("Senden") {
            sigIp = ip.text.toString().trim(); sigPort = port.text.toString().trim()
            sigText = daten.text.toString(); sigHex = hex.isChecked
            val p = sigPort.toIntOrNull()
            if (sigIp.isEmpty() || p == null || p !in 1..65535) { ergebnis.text = "IP und Port (1–65535) eingeben"; return@knopf }
            ergebnis.text = "Sende …"
            val udp = sigUdp
            bg.execute {
                val r = try { Roh.senden(udp, sigIp, p, Roh.daten(sigText, sigHex)) } catch (e: Exception) { "Fehler: ${e.message}" }
                runOnUiThread { ergebnis.text = r }
            }
        })
        k.addView(knopf("🔎 Alle Ports dieses Geräts prüfen (1–10000)") {
            val h = ip.text.toString().trim()
            if (h.isEmpty()) { ergebnis.text = "Erst IP eintragen oder oben im Finder wählen"; return@knopf }
            sigIp = h
            val sb = StringBuilder()
            var erster: Int? = null
            ergebnis.text = "Scanne $h … 0 %"
            scanLauf++
            val lauf = scanLauf
            bg2.execute {
                Roh.portScan(h, 1, 10000, { lauf == scanLauf && tab == 2 },
                    { pr -> runOnUiThread { if (lauf == scanLauf) ergebnis.text = "Scanne $h … $pr %\n$sb" } },
                    { p, was ->
                        synchronized(sb) { sb.append("Port $p: $was\n") }
                        val pref = listOf(4352, 8060, 8001, 3000, 3629, 23, 7142)
                        if (erster == null || (p in pref && (erster !in pref || pref.indexOf(p) < pref.indexOf(erster!!)))) {
                            erster = p
                            runOnUiThread { port.setText(p.toString()); sigPort = p.toString() }
                        }
                    })
                runOnUiThread {
                    if (lauf == scanLauf) ergebnis.text = if (sb.isEmpty()) "Fertig: keine offenen Ports gefunden (Gerät aus, anderes Netz oder Firewall)."
                    else "Fertig. Offene Ports:\n$sb" + (erster?.let { "→ Port $it eingetragen. Jetzt Daten eingeben und senden." } ?: "")
                }
            }
        })
        k.addView(ergebnis)
        inhalt.addView(k)

        val w = karte()
        w.addView(text("Wake-on-LAN", 16f, "#1C1C1E").apply { setTypeface(null, Typeface.BOLD) })
        w.addView(text("Weckt Fernseher/PCs auf, die im Standby auf das Netzwerk hören (WLAN-Gerät muss dafür aktiviert sein).", 12f))
        val mac = feld("MAC-Adresse AA:BB:CC:DD:EE:FF", sigMac)
        val wErg = text("")
        w.addView(mac)
        w.addView(knopf("Aufwecken") {
            sigMac = mac.text.toString().trim()
            bg.execute {
                val r = try { Roh.wakeOnLan(sigMac) } catch (e: Exception) { "Fehler: ${e.message}" }
                runOnUiThread { wErg.text = r }
            }
        })
        w.addView(wErg)
        inhalt.addView(w)
    }
}
