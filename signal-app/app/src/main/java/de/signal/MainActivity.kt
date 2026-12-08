package de.signal

import android.Manifest
import android.app.Activity
import android.content.Context
import android.content.pm.PackageManager
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.hardware.ConsumerIrManager
import android.hardware.camera2.CameraCharacteristics
import android.hardware.camera2.CameraManager
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.VibrationEffect
import android.os.Vibrator
import android.text.InputType
import android.view.Gravity
import android.view.View
import android.view.WindowManager
import android.widget.*
import kotlin.math.ln
import kotlin.math.exp
import kotlin.math.roundToInt

class MainActivity : Activity() {

    private val bg = Color.parseColor("#EFEFEF")
    private val card = Color.WHITE
    private val accent = Color.parseColor("#3C3C3C")
    private val txt = Color.parseColor("#222222")
    private val dim = Color.parseColor("#7A7A7A")
    private var dp = 1f
    private val ui = Handler(Looper.getMainLooper())

    private val tone = ToneEngine()
    @Volatile private var strobeOn = false
    @Volatile private var screenFlash = false
    private var stopAt = 0L
    private val analyzer = Analyzer { f, db, sp -> ui.post { onAnalysis?.invoke(f, db, sp) } }
    private var onAnalysis: ((Double, Double, FloatArray) -> Unit)? = null
    @Volatile private var busy = false
    @Volatile private var cancel = false

    private lateinit var content: FrameLayout
    private val tabs = mutableListOf<TextView>()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        dp = resources.displayMetrics.density
        window.statusBarColor = bg
        window.decorView.systemUiVisibility = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR or (if (Build.VERSION.SDK_INT >= 26) View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR else 0)
        window.navigationBarColor = bg
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)

        val root = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setBackgroundColor(bg) }
        root.addView(TextView(this).apply {
            text = "Signal Studio"
            textSize = 24f; setTypeface(null, Typeface.BOLD); setTextColor(txt)
            setPadding(px(20), px(24), px(20), px(4))
        })
        root.addView(TextView(this).apply {
            text = "Töne · Frequenzen · Infrarot · Morse · DTMF"
            textSize = 13f; setTextColor(dim); setPadding(px(20), 0, px(20), px(12))
        })
        val bar = LinearLayout(this).apply { setPadding(px(12), 0, px(12), px(8)) }
        listOf("Ton", "Messen", "IR", "Morse", "DTMF", "Licht").forEachIndexed { i, name ->
            val t = TextView(this).apply {
                text = name; gravity = Gravity.CENTER; textSize = 13f; maxLines = 1
                setPadding(0, px(10), 0, px(10))
                setOnClickListener { show(i) }
            }
            tabs += t
            bar.addView(t, LinearLayout.LayoutParams(0, -2, 1f).apply { setMargins(px(2), 0, px(2), 0) })
        }
        root.addView(bar)
        content = FrameLayout(this)
        root.addView(content, LinearLayout.LayoutParams(-1, 0, 1f))
        setContentView(root)
        show(intent.getIntExtra("tab", 0).coerceIn(0, 5))
        App.zeigeAbsturz(this)
    }

    override fun onDestroy() {
        super.onDestroy()
        cancel = true
        tone.stop()
        analyzer.stop(); strobeOn = false
        torch(false)
    }

    // ---------- UI-Helfer ----------
    private fun px(v: Int) = (v * dp).toInt()

    private fun round(color: Int, r: Int = 14) = GradientDrawable().apply { setColor(color); cornerRadius = r * dp }

    private fun show(i: Int) {
        tabs.forEachIndexed { n, t ->
            t.background = round(if (n == i) accent else card, 20)
            t.setTextColor(if (n == i) Color.WHITE else txt)
            t.setTypeface(null, if (n == i) Typeface.BOLD else Typeface.NORMAL)
        }
        if (i != 0) { tone.stop() }
        analyzer.stop(); strobeOn = false; screenFlash = false
        content.setBackgroundColor(Color.TRANSPARENT); setBright(false)
        cancel = true
        content.removeAllViews()
        val page = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(px(16), px(4), px(16), px(32)) }
        when (i) { 0 -> tonePage(page); 1 -> measurePage(page); 2 -> irPage(page); 3 -> morsePage(page); 4 -> dtmfPage(page); 5 -> lightPage(page) }
        content.addView(ScrollView(this).apply { addView(page) })
    }

    private fun section(parent: LinearLayout, title: String): LinearLayout {
        val c = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL; background = round(card).apply { setStroke(px(1), Color.parseColor("#DDDDDD")) }
            setPadding(px(16), px(14), px(16), px(16))
        }
        c.addView(label(title, 12f, accent, true))
        parent.addView(c, LinearLayout.LayoutParams(-1, -2).apply { topMargin = px(12) })
        return c
    }

    private fun label(s: String, size: Float = 14f, color: Int = txt, bold: Boolean = false) = TextView(this).apply {
        text = s; textSize = size; setTextColor(color); if (bold) setTypeface(null, Typeface.BOLD)
    }

    private fun button(s: String, primary: Boolean = false, onClick: (Button) -> Unit) = Button(this).apply {
        text = s; isAllCaps = false; textSize = 14f; maxLines = 1; minWidth = 0; minimumWidth = 0
        setPadding(px(2), px(8), px(2), px(8))
        background = round(if (primary) accent else Color.parseColor("#E4E4E4"), 12)
        setTextColor(if (primary) Color.WHITE else txt)
        setOnClickListener { onClick(this) }
    }

    private fun input(hint: String, value: String, type: Int = InputType.TYPE_CLASS_TEXT) = EditText(this).apply {
        this.hint = hint; setText(value); inputType = type; setTextColor(txt); setHintTextColor(dim)
        background = round(Color.parseColor("#F4F4F4"), 10); setPadding(px(12), px(10), px(12), px(10))
    }

    private fun row(vararg views: View): LinearLayout = LinearLayout(this).apply {
        views.forEach { addView(it, LinearLayout.LayoutParams(0, -2, 1f).apply { setMargins(px(3), px(6), px(3), 0) }) }
    }

    private fun slider(max: Int, value: Int, onChange: (Int) -> Unit) = SeekBar(this).apply {
        this.max = max; progress = value
        progressTintList = android.content.res.ColorStateList.valueOf(accent)
        thumbTintList = android.content.res.ColorStateList.valueOf(accent)
        progressBackgroundTintList = android.content.res.ColorStateList.valueOf(Color.parseColor("#BBBBBB"))
        setPadding(px(8), px(12), px(8), px(12))
        setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
            override fun onProgressChanged(s: SeekBar?, p: Int, fromUser: Boolean) { if (fromUser) onChange(p) }
            override fun onStartTrackingTouch(s: SeekBar?) {}
            override fun onStopTrackingTouch(s: SeekBar?) {}
        })
    }

    private fun chips(parent: LinearLayout, items: List<String>, selected: Int, onPick: (Int) -> Unit) {
        val views = mutableListOf<TextView>()
        fun paint(sel: Int) = views.forEachIndexed { n, v ->
            v.background = round(if (n == sel) accent else Color.parseColor("#E4E4E4"), 16)
            v.setTextColor(if (n == sel) Color.WHITE else txt)
        }
        val r = LinearLayout(this)
        items.forEachIndexed { i, s ->
            val v = TextView(this).apply {
                text = s; gravity = Gravity.CENTER; textSize = 12f; setPadding(px(4), px(8), px(4), px(8))
                setOnClickListener { paint(i); onPick(i) }
            }
            views += v
            r.addView(v, LinearLayout.LayoutParams(0, -2, 1f).apply { setMargins(px(3), px(8), px(3), 0) })
        }
        paint(selected)
        parent.addView(r)
    }

    private fun toast(s: String) = Toast.makeText(this, s, Toast.LENGTH_SHORT).show()

    // ---------- Ton / Frequenzgenerator ----------
    private val fMin = 1.0
    private val fMax = 22000.0
    private fun fToSlider(f: Double) = ((ln(f / fMin) / ln(fMax / fMin)) * 10000).roundToInt()
    private fun sliderToF(p: Int) = fMin * exp(ln(fMax / fMin) * p / 10000.0)
    private fun fmt(f: Double) = if (f >= 1000) String.format("%.2f kHz", f / 1000) else String.format("%.1f Hz", f)

    private fun tonePage(page: LinearLayout) {
        val s = section(page, "FREQUENZ")
        val big = label(fmt(tone.frequency), 40f, txt, true).apply { gravity = Gravity.CENTER; setPadding(0, px(8), 0, px(4)) }
        s.addView(big)
        val fIn = input("Hz", tone.frequency.roundToInt().toString(), InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_FLAG_DECIMAL)
        lateinit var bar: SeekBar
        fun setF(f: Double, fromText: Boolean = false) {
            tone.frequency = f.coerceIn(fMin, fMax)
            big.text = fmt(tone.frequency)
            bar.progress = fToSlider(tone.frequency)
            if (!fromText) fIn.setText(String.format("%.1f", tone.frequency).removeSuffix(".0"))
        }
        bar = slider(10000, fToSlider(tone.frequency)) { setF(sliderToF(it)) }
        s.addView(bar)
        s.addView(row(
            button("−100") { setF(tone.frequency - 100) }, button("−1") { setF(tone.frequency - 1) },
            button("+1") { setF(tone.frequency + 1) }, button("+100") { setF(tone.frequency + 100) }))
        s.addView(row(
            button("÷2 Okt") { setF(tone.frequency / 2) }, fIn, button("×2 Okt") { setF(tone.frequency * 2) }))
        fIn.setOnEditorActionListener { _, _, _ -> fIn.text.toString().replace(',', '.').toDoubleOrNull()?.let { setF(it, true) }; false }
        s.addView(button("Frequenz übernehmen") { fIn.text.toString().replace(',', '.').toDoubleOrNull()?.let { setF(it, true) } ?: toast("Ungültige Zahl") }
            .apply { layoutParams = LinearLayout.LayoutParams(-1, -2).apply { topMargin = px(6) } })

        val prof = section(page, "SCHNELLE PROFILE (tippen = sofort an)")
        data class P(val n: String, val f: Double, val w: ToneEngine.Wave, val puls: Int, val sweep: Boolean = false)
        val profile = listOf(
            P("Alarm", 2600.0, ToneEngine.Wave.SQUARE, 250), P("Pfeife", 3150.0, ToneEngine.Wave.SINE, 0),
            P("Signal-Piep", 1000.0, ToneEngine.Wave.SINE, 500), P("Stimmton A", 440.0, ToneEngine.Wave.SINE, 0),
            P("Bass-Test", 40.0, ToneEngine.Wave.SINE, 0), P("Hochton 17k", 17400.0, ToneEngine.Wave.SINE, 0),
            P("Hundepfeife", 20000.0, ToneEngine.Wave.SINE, 300), P("Sirene", 600.0, ToneEngine.Wave.TRIANGLE, 0, true),
            P("Weißes Rauschen", 440.0, ToneEngine.Wave.NOISE, 0))
        profile.chunked(3).forEach { ch ->
            prof.addView(row(*ch.map { pr -> button(pr.n) {
                tone.frequency = pr.f; tone.wave = pr.w; tone.pulseMs = pr.puls; tone.binaural = false
                tone.sweep = pr.sweep
                if (pr.sweep) { tone.sweepFrom = 600.0; tone.sweepTo = 1400.0; tone.sweepSeconds = 1.5 }
                tone.start(); show(0)
            } }.toTypedArray()))
        }

        val pre = section(page, "VORLAGEN")
        val presets = listOf(50.0, 100.0, 440.0, 1000.0, 2600.0, 8000.0, 15000.0, 17400.0, 19000.0, 21000.0)
        presets.chunked(5).forEach { ch ->
            pre.addView(row(*ch.map { f -> button(if (f >= 1000) "${(f / 1000).toString().removeSuffix(".0")}k" else f.toInt().toString()) { setF(f) } }.toTypedArray()))
        }
        pre.addView(label("17–21 kHz: Ultraschall-nah, für viele Erwachsene unhörbar.", 12f, dim).apply { setPadding(0, px(8), 0, 0) })

        val w = section(page, "WELLENFORM")
        chips(w, ToneEngine.Wave.values().map { it.label }, tone.wave.ordinal) { tone.wave = ToneEngine.Wave.values()[it] }

        val v = section(page, "LAUTSTÄRKE & PULS")
        val vl = label("Lautstärke: ${(tone.volume * 100).toInt()} %", 13f, dim)
        v.addView(vl)
        v.addView(slider(100, (tone.volume * 100).toInt()) { tone.volume = it / 100.0; vl.text = "Lautstärke: $it %" })
        val pl = label("Puls: aus (Dauerton)", 13f, dim)
        v.addView(pl)
        v.addView(slider(1000, tone.pulseMs) { tone.pulseMs = it; pl.text = if (it == 0) "Puls: aus (Dauerton)" else "Puls: $it ms an / $it ms aus" })

        val b = section(page, "STEREO / BINAURAL")
        val bl = label("Rechts: ${fmt(tone.frequencyRight)}  (Differenz ${String.format("%.1f", tone.frequencyRight - tone.frequency)} Hz)", 13f, dim)
        val bs = Switch(this).apply { text = "Rechter Kanal eigene Frequenz"; setTextColor(txt); isChecked = tone.binaural
            setOnCheckedChangeListener { _, c -> tone.binaural = c } }
        b.addView(bs); b.addView(bl)
        b.addView(slider(400, ((tone.frequencyRight - tone.frequency) * 10 + 200).toInt().coerceIn(0, 400)) {
            tone.frequencyRight = tone.frequency + (it - 200) / 10.0
            bl.text = "Rechts: ${fmt(tone.frequencyRight)}  (Differenz ${String.format("%.1f", (it - 200) / 10.0)} Hz)"
        })

        val sw = section(page, "SWEEP (FREQUENZDURCHLAUF)")
        val from = input("von Hz", tone.sweepFrom.toInt().toString(), InputType.TYPE_CLASS_NUMBER)
        val to = input("bis Hz", tone.sweepTo.toInt().toString(), InputType.TYPE_CLASS_NUMBER)
        val sec = input("Sek.", tone.sweepSeconds.toInt().toString(), InputType.TYPE_CLASS_NUMBER)
        sw.addView(row(label("von", 12f, dim), label("bis", 12f, dim), label("Dauer s", 12f, dim)))
        sw.addView(row(from, to, sec))
        sw.addView(Switch(this).apply { text = "Sweep aktiv"; setTextColor(txt); isChecked = tone.sweep
            setPadding(0, px(8), 0, 0)
            setOnCheckedChangeListener { _, c ->
                tone.sweepFrom = (from.text.toString().toDoubleOrNull() ?: 100.0).coerceIn(fMin, fMax)
                tone.sweepTo = (to.text.toString().toDoubleOrNull() ?: 10000.0).coerceIn(fMin, fMax)
                tone.sweepSeconds = (sec.text.toString().toDoubleOrNull() ?: 5.0).coerceAtLeast(0.5)
                tone.sweep = c
            } })
        tone.onSweep = { f -> ui.post { if (tone.sweep) big.text = fmt(f) } }

        val tm = section(page, "AUTO-STOPP")
        val tl = label(if (stopAt > System.currentTimeMillis()) "Stoppt automatisch" else "Aus – läuft bis Stopp", 13f, dim)
        tm.addView(tl)
        tm.addView(row(*listOf("Aus" to 0, "10 s" to 10, "30 s" to 30, "1 min" to 60, "5 min" to 300).map { (n, sec) ->
            button(n) {
                stopAt = if (sec == 0) 0L else System.currentTimeMillis() + sec * 1000L
                tl.text = if (sec == 0) "Aus – läuft bis Stopp" else "Stoppt nach $n"
                if (sec > 0) ui.postDelayed({ if (stopAt != 0L && System.currentTimeMillis() >= stopAt - 50) { tone.stop(); stopAt = 0L; if (content.childCount > 0) show(0) } }, sec * 1000L)
            } }.toTypedArray()))

        val play = button(if (tone.isRunning) "■  Stopp" else "▶  Signal senden", true) {}
        play.textSize = 18f
        play.setOnClickListener {
            if (tone.isRunning) { tone.stop(); play.text = "▶  Signal senden" }
            else { tone.start(); play.text = "■  Stopp" }
        }
        page.addView(play, 0, LinearLayout.LayoutParams(-1, px(60)).apply { topMargin = px(8) })
    }

    // ---------- Infrarot ----------
    private fun irPage(page: LinearLayout) {
        val ir = getSystemService(Context.CONSUMER_IR_SERVICE) as? ConsumerIrManager
        val has = ir?.hasIrEmitter() == true
        val info = section(page, "IR-SENDER")
        info.addView(label(if (has) "IR-Sender gefunden" else "Dieses Gerät hat keinen IR-Sender (z. B. Galaxy S4–S6 / Note 4 haben einen).", 14f, if (has) accent else Color.parseColor("#A04040")))
        if (has) {
            val ranges = try { ir!!.carrierFrequencies?.joinToString { "${it.minFrequency / 1000}–${it.maxFrequency / 1000} kHz" } } catch (_: Throwable) { null }
            if (!ranges.isNullOrBlank()) info.addView(label("Unterstützte Trägerfrequenzen: $ranges", 12f, dim))
        }

        val c = section(page, "TRÄGERFREQUENZ")
        val carrier = input("Hz", "38000", InputType.TYPE_CLASS_NUMBER)
        c.addView(carrier)
        c.addView(row(*listOf(30000, 33000, 36000, 38000, 40000, 56000).map { f ->
            button("${f / 1000}") { carrier.setText(f.toString()) } }.toTypedArray()))

        fun send(pattern: IntArray, repeat: Int = 1) {
            if (!has) { toast("Kein IR-Sender vorhanden"); return }
            val f = carrier.text.toString().toIntOrNull() ?: 38000
            try {
                repeat(repeat.coerceIn(1, 20)) { ir!!.transmit(f, pattern); Thread.sleep(40) }
                toast("Gesendet: ${pattern.size} Pulse @ ${f / 1000.0} kHz")
            } catch (e: Throwable) { toast("Fehler: ${e.message}") }
        }

        val p = section(page, "PROTOKOLL-CODE")
        var proto = 0
        chips(p, listOf("NEC", "Samsung", "Sony 12"), 0) { proto = it }
        val addr = input("Adresse (hex)", "07")
        val cmd = input("Befehl (hex)", "02")
        val rep = input("Wiederh.", "1", InputType.TYPE_CLASS_NUMBER)
        p.addView(row(label("Adresse hex", 12f, dim), label("Befehl hex", 12f, dim), label("Wiederh.", 12f, dim)))
        p.addView(row(addr, cmd, rep))
        p.addView(label("Beispiel Samsung-TV: Samsung, 07 / 02 = Power, 07 / 07 = Lauter, 07 / 0B = Leiser", 12f, dim).apply { setPadding(0, px(6), 0, 0) })
        p.addView(button("Code senden", true) {
            val a = addr.text.toString().toIntOrNull(16); val cm = cmd.text.toString().toIntOrNull(16)
            if (a == null || cm == null) { toast("Hex-Werte prüfen"); return@button }
            val r = rep.text.toString().toIntOrNull() ?: 1
            when (proto) {
                0 -> { carrier.setText("38000"); send(IrCodes.nec(a, cm), r) }
                1 -> { carrier.setText("38000"); send(IrCodes.samsung(a, cm), r) }
                else -> { carrier.setText("40000"); send(IrCodes.sony12(a, cm), maxOf(3, r)) }
            }
        }.apply { layoutParams = LinearLayout.LayoutParams(-1, px(52)).apply { topMargin = px(10) } })

        val raw = section(page, "ROHES MUSTER (µs, an/aus abwechselnd)")
        val pat = input("z. B. 9000 4500 560 560 …", "9000 4500 560 560 560 1690 560 40000",
            InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_MULTI_LINE)
        pat.minLines = 3; pat.gravity = Gravity.TOP
        raw.addView(pat)
        raw.addView(button("Muster senden", true) {
            val arr = pat.text.toString().split(Regex("[\\s,;]+")).mapNotNull { it.trim().toIntOrNull() }.filter { it > 0 }
            if (arr.isEmpty()) toast("Leeres Muster") else send(arr.toIntArray())
        }.apply { layoutParams = LinearLayout.LayoutParams(-1, px(52)).apply { topMargin = px(10) } })
    }

    // ---------- Morse ----------
    private fun hasFlash(): Boolean = packageManager.hasSystemFeature(PackageManager.FEATURE_CAMERA_FLASH)

    private fun torch(on: Boolean) {
        try {
            val cm = getSystemService(Context.CAMERA_SERVICE) as CameraManager
            val id = cm.cameraIdList.firstOrNull { cm.getCameraCharacteristics(it).get(CameraCharacteristics.FLASH_INFO_AVAILABLE) == true } ?: return
            cm.setTorchMode(id, on)
        } catch (_: Throwable) {}
    }

    private fun morsePage(page: LinearLayout) {
        val sosBox = section(page, "NOTRUF")
        val sosBtn = button("SOS senden  (Licht + Ton, endlos)", true) {}
        sosBtn.textSize = 17f
        sosBox.addView(sosBtn, LinearLayout.LayoutParams(-1, px(64)).apply { topMargin = px(8) })
        sosBox.addView(label("Ein Tipp startet sofort. Nochmal tippen = Stopp.", 12f, dim).apply { setPadding(0, px(6), 0, 0) })

        val s = section(page, "TEXT")
        val msgIn = input("Nachricht", "SOS")
        s.addView(msgIn)
        val code = label(Morse.encode("SOS"), 18f, accent, true).apply { setPadding(0, px(10), 0, 0); typeface = Typeface.MONOSPACE }
        s.addView(code)
        msgIn.addTextChangedListener(object : android.text.TextWatcher {
            override fun afterTextChanged(e: android.text.Editable?) { code.text = Morse.encode(e.toString()) }
            override fun beforeTextChanged(a: CharSequence?, b: Int, c: Int, d: Int) {}
            override fun onTextChanged(a: CharSequence?, b: Int, c: Int, d: Int) {}
        })

        val q = section(page, "SCHNELLAUSWAHL TEXT")
        listOf(listOf("SOS", "HILFE", "OK", "JA"), listOf("NEIN", "CQ", "73", "HIER")).forEach { r ->
            q.addView(row(*r.map { t -> button(t) { msgIn.setText(t) } }.toTypedArray()))
        }

        val o = section(page, "AUSGABE")
        var useTone = true; var useLight = false; var useVib = false
        val swTone = Switch(this).apply { text = "Ton"; setTextColor(txt); isChecked = true; setOnCheckedChangeListener { _, c -> useTone = c } }
        val swLight = Switch(this).apply { text = "Taschenlampe (Licht)"; setTextColor(txt); isEnabled = hasFlash(); setOnCheckedChangeListener { _, c -> useLight = c } }
        val swVib = Switch(this).apply { text = "Vibration"; setTextColor(txt); setOnCheckedChangeListener { _, c -> useVib = c } }
        o.addView(label("Schnell:", 12f, dim).apply { setPadding(0, px(4), 0, 0) })
        o.addView(row(
            button("Nur Ton") { swTone.isChecked = true; swLight.isChecked = false; swVib.isChecked = false },
            button("Nur Licht") { swTone.isChecked = false; swLight.isChecked = hasFlash(); swVib.isChecked = false },
            button("Lautlos") { swTone.isChecked = false; swLight.isChecked = false; swVib.isChecked = true },
            button("Alles") { swTone.isChecked = true; swLight.isChecked = hasFlash(); swVib.isChecked = true }))
        o.addView(swTone); o.addView(swLight); o.addView(swVib)
        var wpm = 15; var hz = 700
        val wl = label("Tempo: $wpm WpM", 13f, dim); o.addView(wl)
        val wBar = slider(35, wpm - 5) { wpm = it + 5; wl.text = "Tempo: $wpm WpM" }
        o.addView(wBar)
        o.addView(row(*listOf("Langsam" to 8, "Normal" to 15, "Schnell" to 25).map { (n, v) ->
            button(n) { wpm = v; wBar.progress = v - 5; wl.text = "Tempo: $wpm WpM" } }.toTypedArray()))
        val hl = label("Tonhöhe: $hz Hz", 13f, dim); o.addView(hl)
        o.addView(slider(2400, hz - 200) { hz = it + 200; hl.text = "Tonhöhe: $hz Hz" })
        var loop = false
        val swLoop = Switch(this).apply { text = "Endlos wiederholen"; setTextColor(txt); setOnCheckedChangeListener { _, c -> loop = c } }
        o.addView(swLoop)

        val go = button("▶  Morse senden", true) {}
        go.textSize = 18f
        go.setOnClickListener {
            if (busy) { cancel = true; return@setOnClickListener }
            val msg = msgIn.text.toString()
            if (Morse.encode(msg).isBlank()) { toast("Kein sendbarer Text"); return@setOnClickListener }
            busy = true; cancel = false; go.text = "■  Stopp"
            if (useLight && checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
                requestPermissions(arrayOf(Manifest.permission.CAMERA), 1)
            }
            val vib = getSystemService(Context.VIBRATOR_SERVICE) as Vibrator
            Thread {
                try {
                    do {
                        val unit = 1200 / wpm
                        for ((on, units) in Morse.timings(msg)) {
                            if (cancel) break
                            val ms = units * unit
                            if (on) {
                                if (useLight) torch(true)
                                if (useVib) { if (Build.VERSION.SDK_INT >= 26) vib.vibrate(VibrationEffect.createOneShot(ms.toLong(), 255)) else @Suppress("DEPRECATION") vib.vibrate(ms.toLong()) }
                                if (useTone) ToneEngine.playSequence(listOf(hz.toDouble() to ms), 0.8) { cancel } else Thread.sleep(ms.toLong())
                                if (useLight) torch(false)
                            } else Thread.sleep(ms.toLong())
                        }
                        if (loop && !cancel) Thread.sleep((7 * 1200 / wpm).toLong())
                    } while (loop && !cancel)
                } finally {
                    torch(false); busy = false
                    ui.post { go.text = "▶  Morse senden" }
                }
            }.start()
        }
        sosBtn.setOnClickListener {
            if (busy) { cancel = true; return@setOnClickListener }
            msgIn.setText("SOS"); swTone.isChecked = true; swLight.isChecked = hasFlash(); swLoop.isChecked = true
            wpm = 12; wBar.progress = 7; wl.text = "Tempo: $wpm WpM"
            go.performClick()
        }
        page.addView(go, 0, LinearLayout.LayoutParams(-1, px(60)).apply { topMargin = px(8) })
    }

    // ---------- Messen ----------
    private fun measurePage(page: LinearLayout) {
        val s = section(page, "MIKROFON-ANALYSE")
        val big = label("– Hz", 40f, txt, true).apply { gravity = Gravity.CENTER; setPadding(0, px(8), 0, 0) }
        val note = label("Note: –", 15f, dim).apply { gravity = Gravity.CENTER }
        val lvl = label("Pegel: –", 15f, dim).apply { gravity = Gravity.CENTER; setPadding(0, 0, 0, px(8)) }
        val spec = SpectrumView(this)
        s.addView(big); s.addView(note); s.addView(lvl)
        s.addView(spec, LinearLayout.LayoutParams(-1, px(140)))
        s.addView(row(label("20 Hz", 11f, dim), label("1 kHz", 11f, dim).apply { gravity = Gravity.CENTER }, label("20 kHz", 11f, dim).apply { gravity = Gravity.END }))
        var peak = -200.0; var hold = false; var last = 0.0
        val pk = label("Spitze: –", 13f, dim)
        val st = section(page, "STATISTIK")
        st.addView(pk)
        st.addView(row(
            button("Wert halten") { hold = !hold; it.text = if (hold) "Weiter" else "Wert halten" },
            button("Spitze zurücksetzen") { peak = -200.0; pk.text = "Spitze: –" },
            button("→ Als Ton") { if (last > 0) { tone.frequency = last.coerceIn(1.0, 22000.0); show(0) } }))
        st.addView(label("Pegel in dBFS (0 = Maximum des Mikrofons). Ungefährer Schalldruck ≈ dBFS + 94 (nicht kalibriert).", 12f, dim).apply { setPadding(0, px(8), 0, 0) })
        onAnalysis = { f, db, sp ->
            if (!hold) {
                last = f
                big.text = if (f > 0) fmt(f) else "– Hz"
                note.text = "Note: ${Analyzer.note(f)}"
                lvl.text = String.format("Pegel: %.1f dBFS  (≈ %.0f dB)", db, db + 94)
                spec.data = sp; spec.invalidate()
                if (db > peak) { peak = db; pk.text = String.format("Spitze: %.1f dBFS  (≈ %.0f dB)", db, db + 94) }
            }
        }
        val go = button("▶  Messung starten", true) {}
        go.textSize = 18f
        go.setOnClickListener {
            if (analyzer.isRunning) { analyzer.stop(); go.text = "▶  Messung starten"; return@setOnClickListener }
            if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
                requestPermissions(arrayOf(Manifest.permission.RECORD_AUDIO), 2); toast("Bitte Mikrofon erlauben und erneut tippen"); return@setOnClickListener
            }
            analyzer.start(); go.text = "■  Stopp"
        }
        page.addView(go, 0, LinearLayout.LayoutParams(-1, px(60)).apply { topMargin = px(8) })
    }

    // ---------- Licht ----------
    private fun setBright(on: Boolean) {
        window.attributes = window.attributes.apply { screenBrightness = if (on) 1f else WindowManager.LayoutParams.BRIGHTNESS_OVERRIDE_NONE }
    }

    private fun lightPage(page: LinearLayout) {
        var hz = 5.0
        val t = section(page, "TASCHENLAMPE")
        var lampOn = false
        t.addView(button("Lampe an / aus", true) { lampOn = !lampOn; torch(lampOn) }.apply { layoutParams = LinearLayout.LayoutParams(-1, px(56)).apply { topMargin = px(8) } })
        if (!hasFlash()) t.addView(label("Kein Blitz gefunden.", 13f, Color.parseColor("#A04040")))

        val s = section(page, "STROBOSKOP")
        val hl = label("Frequenz: 5.0 Hz", 15f, txt, true); s.addView(hl)
        val bar = slider(249, 49) { hz = (it + 1) / 10.0; hl.text = "Frequenz: ${hz} Hz" }
        s.addView(bar)
        s.addView(row(*listOf(1.0, 2.0, 5.0, 10.0, 15.0, 25.0).map { f ->
            button(f.toInt().toString()) { hz = f; bar.progress = (f * 10).toInt() - 1; hl.text = "Frequenz: ${hz} Hz" } }.toTypedArray()))
        var useTorch = true
        s.addView(Switch(this).apply { text = "Mit Taschenlampe"; setTextColor(txt); isChecked = true; isEnabled = hasFlash(); setOnCheckedChangeListener { _, c -> useTorch = c } })
        var useScreen = false
        s.addView(Switch(this).apply { text = "Mit Bildschirm (weiß blinken)"; setTextColor(txt); setOnCheckedChangeListener { _, c -> useScreen = c } })
        s.addView(label("Vorsicht bei Lichtempfindlichkeit / Epilepsie.", 12f, dim).apply { setPadding(0, px(6), 0, 0) })
        val go = button("▶  Stroboskop starten", true) {}
        s.addView(go, LinearLayout.LayoutParams(-1, px(56)).apply { topMargin = px(10) })
        go.setOnClickListener {
            if (strobeOn) { strobeOn = false; return@setOnClickListener }
            strobeOn = true; go.text = "■  Stopp"
            if (useScreen) setBright(true)
            Thread {
                var on = false
                try {
                    while (strobeOn) {
                        on = !on
                        if (useTorch) torch(on)
                        if (useScreen) { val o = on; ui.post { content.setBackgroundColor(if (o) Color.WHITE else Color.BLACK) } }
                        Thread.sleep((500.0 / hz).toLong().coerceAtLeast(15))
                    }
                } finally {
                    torch(false)
                    ui.post { content.setBackgroundColor(Color.TRANSPARENT); setBright(false); go.text = "▶  Stroboskop starten" }
                }
            }.start()
        }

        val sc = section(page, "BILDSCHIRM-LICHT")
        sc.addView(label("Ganzer Bildschirm in einer Farbe, volle Helligkeit. Antippen zum Beenden.", 12f, dim))
        sc.addView(row(*listOf("Weiß" to Color.WHITE, "Warm" to Color.parseColor("#FFD9A0"), "Rot" to Color.parseColor("#B00000"), "Grün" to Color.parseColor("#008000")).map { (n, col) ->
            button(n) {
                val v = View(this).apply { setBackgroundColor(col) }
                val d = android.app.Dialog(this, android.R.style.Theme_Black_NoTitleBar_Fullscreen)
                d.setContentView(v); v.setOnClickListener { d.dismiss() }
                d.window?.attributes = d.window?.attributes?.apply { screenBrightness = 1f }
                d.show()
            } }.toTypedArray()))
    }

    // ---------- DTMF ----------
    private fun dtmfPage(page: LinearLayout) {
        val low = mapOf('1' to 697, '2' to 697, '3' to 697, 'A' to 697, '4' to 770, '5' to 770, '6' to 770, 'B' to 770,
            '7' to 852, '8' to 852, '9' to 852, 'C' to 852, '*' to 941, '0' to 941, '#' to 941, 'D' to 941)
        val high = mapOf('1' to 1209, '4' to 1209, '7' to 1209, '*' to 1209, '2' to 1336, '5' to 1336, '8' to 1336, '0' to 1336,
            '3' to 1477, '6' to 1477, '9' to 1477, '#' to 1477, 'A' to 1633, 'B' to 1633, 'C' to 1633, 'D' to 1633)
        fun play(seq: String) {
            val keys = seq.uppercase().filter { it in low }
            if (keys.isEmpty()) return
            val s = mutableListOf<Pair<Double, Int>>(); val d = mutableListOf<Pair<Double, Double>>()
            keys.forEach { k -> s += 1.0 to 120; d += low[k]!!.toDouble() to high[k]!!.toDouble(); s += 0.0 to 80; d += 0.0 to 0.0 }
            Thread { ToneEngine.playSequence(s, 0.8, d) }.start()
        }
        val s = section(page, "TASTENFELD")
        val disp = label("", 26f, txt, true).apply { gravity = Gravity.CENTER; typeface = Typeface.MONOSPACE; setPadding(0, px(6), 0, px(6)) }
        s.addView(disp)
        listOf("123A", "456B", "789C", "*0#D").forEach { r ->
            s.addView(row(*r.map { k -> button(k.toString()) { disp.text = (disp.text.toString() + k).takeLast(24); play(k.toString()) }
                .apply { textSize = 22f; minHeight = px(60) } }.toTypedArray()))
        }
        s.addView(row(
            button("Löschen") { disp.text = "" },
            button("▶ Abspielen", true) { play(disp.text.toString()) }))
        s.addView(label("Dual-Tone-Multi-Frequency: jede Taste = zwei überlagerte Frequenzen (z. B. 1 = 697 + 1209 Hz).", 12f, dim).apply { setPadding(0, px(10), 0, 0) })
    }
}
