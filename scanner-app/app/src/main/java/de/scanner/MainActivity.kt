package de.scanner

import android.app.Activity
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.graphics.Typeface
import android.net.Uri
import android.os.Bundle
import android.view.Gravity
import android.view.View
import android.widget.Button
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast
import com.google.zxing.integration.android.IntentIntegrator
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import kotlin.concurrent.thread

class MainActivity : Activity() {

    private lateinit var titel: TextView
    private lateinit var inhalt: TextView
    private lateinit var preis: TextView
    private lateinit var aktionen: LinearLayout

    private val produktFormate = setOf("EAN_13", "EAN_8", "UPC_A", "UPC_E")

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val dp = resources.displayMetrics.density
        val p = (16 * dp).toInt()

        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(p, p * 2, p, p)
            setBackgroundColor(Color.parseColor("#F5F5F7"))
        }

        root.addView(TextView(this).apply {
            text = "Barcode & QR Scanner"
            textSize = 24f
            setTypeface(null, Typeface.BOLD)
            setTextColor(Color.parseColor("#1C1C1E"))
        })

        root.addView(Button(this).apply {
            text = "📷  Jetzt scannen"
            textSize = 18f
            setOnClickListener { scannen() }
        }, LinearLayout.LayoutParams(-1, (64 * dp).toInt()).apply { topMargin = p })

        titel = TextView(this).apply {
            textSize = 20f
            setTypeface(null, Typeface.BOLD)
            setTextColor(Color.parseColor("#1C1C1E"))
            setPadding(0, p, 0, 0)
            text = "Tippe auf „Jetzt scannen“, um einen Barcode oder QR-Code zu scannen."
        }
        inhalt = TextView(this).apply {
            textSize = 16f
            setTextColor(Color.parseColor("#3A3A3C"))
            setTextIsSelectable(true)
            setPadding(0, p / 2, 0, 0)
        }
        preis = TextView(this).apply {
            textSize = 17f
            setTextColor(Color.parseColor("#0A7A2F"))
            setTextIsSelectable(true)
            setPadding(0, p, 0, 0)
        }
        aktionen = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(0, p, 0, 0)
        }

        val inner = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            addView(titel); addView(inhalt); addView(preis); addView(aktionen)
        }
        root.addView(ScrollView(this).apply { addView(inner) }, LinearLayout.LayoutParams(-1, 0, 1f))
        setContentView(root)

        App.zeigeAbsturz(this)
    }

    private fun scannen() {
        IntentIntegrator(this).apply {
            setPrompt("Code in den Rahmen halten")
            setBeepEnabled(true)
            setOrientationLocked(false)
            setDesiredBarcodeFormats(IntentIntegrator.ALL_CODE_TYPES)
        }.initiateScan()
    }

    @Deprecated("Deprecated in Java")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        val r = IntentIntegrator.parseActivityResult(requestCode, resultCode, data)
        if (r == null) {
            super.onActivityResult(requestCode, resultCode, data); return
        }
        val code = r.contents ?: return
        zeigeErgebnis(code, r.formatName ?: "")
    }

    private fun zeigeErgebnis(code: String, format: String) {
        aktionen.removeAllViews()
        preis.text = ""
        if (format in produktFormate) {
            titel.text = "Barcode ($format)"
            inhalt.text = code
            preis.text = "Suche Produkt und Preis …"
            ladeProdukt(code)
            knopf("🛒  Preise bei idealo vergleichen") {
                oeffne("https://www.idealo.de/preisvergleich/MainSearchProductCategory.html?q=$code")
            }
            knopf("🔎  Preis bei Google Shopping") {
                oeffne("https://www.google.com/search?tbm=shop&q=$code")
            }
        } else {
            titel.text = if (format == "QR_CODE") "QR-Code" else "Code ($format)"
            inhalt.text = code
            if (code.startsWith("http://", true) || code.startsWith("https://", true)) {
                knopf("🌐  Link öffnen") { oeffne(code) }
            } else {
                knopf("🔎  Im Web suchen") {
                    oeffne("https://www.google.com/search?q=" + URLEncoder.encode(code, "UTF-8"))
                }
            }
        }
        knopf("📋  Kopieren") {
            (getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager)
                .setPrimaryClip(ClipData.newPlainText("Code", code))
            Toast.makeText(this, "Kopiert", Toast.LENGTH_SHORT).show()
        }
    }

    private fun ladeProdukt(code: String) {
        thread {
            var name: String? = null
            val zeilen = mutableListOf<String>()
            try {
                val j = JSONObject(hole("https://world.openfoodfacts.org/api/v2/product/$code.json?fields=product_name,brands,quantity"))
                if (j.optInt("status") == 1) {
                    val pr = j.getJSONObject("product")
                    name = listOf(pr.optString("brands"), pr.optString("product_name"), pr.optString("quantity"))
                        .filter { it.isNotBlank() }.joinToString(" · ")
                }
            } catch (_: Throwable) {
            }
            try {
                val j = JSONObject(hole("https://prices.openfoodfacts.org/api/v1/prices?product_code=$code&order_by=-date&size=8"))
                val items = j.optJSONArray("items")
                if (items != null) for (i in 0 until items.length()) {
                    val it = items.getJSONObject(i)
                    val betrag = it.optDouble("price", Double.NaN)
                    if (betrag.isNaN()) continue
                    val wae = it.optString("currency", "")
                    val datum = it.optString("date", "")
                    val ort = it.optJSONObject("location")?.let { l ->
                        listOf(l.optString("osm_name"), l.optString("osm_address_city"))
                            .filter { s -> s.isNotBlank() && s != "null" }.joinToString(", ")
                    } ?: ""
                    zeilen += String.format("%.2f %s", betrag, wae) +
                            (if (ort.isNotBlank()) " – $ort" else "") +
                            (if (datum.isNotBlank()) " ($datum)" else "")
                }
            } catch (_: Throwable) {
            }
            runOnUiThread {
                if (!name.isNullOrBlank()) titel.text = name
                preis.text = if (zeilen.isNotEmpty())
                    "💶 Gemeldete Preise:\n" + zeilen.joinToString("\n")
                else
                    "Kein Preis in der offenen Preis-Datenbank gefunden.\nNutze die Buttons unten für einen Preisvergleich."
            }
        }
    }

    private fun hole(url: String): String {
        val c = URL(url).openConnection() as HttpURLConnection
        c.setRequestProperty("User-Agent", "ScannerApp/1.0 (Android)")
        c.connectTimeout = 10000
        c.readTimeout = 10000
        return c.inputStream.bufferedReader().use { it.readText() }
    }

    private fun knopf(text: String, aktion: () -> Unit) {
        aktionen.addView(Button(this).apply {
            this.text = text
            gravity = Gravity.CENTER
            setOnClickListener { aktion() }
        }, LinearLayout.LayoutParams(-1, -2).apply { topMargin = 8 })
    }

    private fun oeffne(url: String) {
        try {
            startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
        } catch (_: Throwable) {
            Toast.makeText(this, "Kein Browser gefunden", Toast.LENGTH_SHORT).show()
        }
    }
}
