package de.fernbedienung

import android.util.Base64
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.io.InputStream
import java.io.OutputStream
import java.net.DatagramPacket
import java.net.DatagramSocket
import java.net.HttpURLConnection
import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.Socket
import java.net.SocketTimeoutException
import java.net.URL
import java.security.MessageDigest
import java.security.SecureRandom
import java.security.cert.X509Certificate
import javax.net.ssl.SSLContext
import javax.net.ssl.SSLSocket
import javax.net.ssl.TrustManager
import javax.net.ssl.X509TrustManager

// ---------------------------------------------------------------- HTTP

fun httpHol(url: String, timeout: Int = 1500): String? = try {
    val c = URL(url).openConnection() as HttpURLConnection
    c.connectTimeout = timeout
    c.readTimeout = timeout
    c.inputStream.bufferedReader().use { it.readText() }
} catch (_: Exception) {
    null
}

fun xmlWert(xml: String, tag: String): String? =
    Regex("<$tag>([^<]*)</$tag>").find(xml)?.groupValues?.get(1)?.trim()?.ifEmpty { null }

// ---------------------------------------------------------------- WebSocket (minimal, ohne Bibliothek)

/** Vertraut jedem Zertifikat – nur für die selbstsignierten Zertifikate von Fernsehern im eigenen WLAN. */
private object LokalVertrauen : X509TrustManager {
    override fun checkClientTrusted(chain: Array<out X509Certificate>?, authType: String?) {}
    override fun checkServerTrusted(chain: Array<out X509Certificate>?, authType: String?) {}
    override fun getAcceptedIssuers(): Array<X509Certificate> = arrayOf()
}

class WebSocket(private val host: String, private val port: Int, private val pfad: String, private val tls: Boolean) {
    private var sock: Socket? = null
    private var inp: InputStream? = null
    private var out: OutputStream? = null
    private val zufall = SecureRandom()

    fun verbinden(timeout: Int = 4000) {
        val roh = Socket()
        roh.connect(InetSocketAddress(host, port), timeout)
        roh.soTimeout = timeout
        val s: Socket = if (tls) {
            val ctx = SSLContext.getInstance("TLS")
            ctx.init(null, arrayOf<TrustManager>(LokalVertrauen), SecureRandom())
            val ss = ctx.socketFactory.createSocket(roh, host, port, true) as SSLSocket
            ss.startHandshake()
            ss
        } else roh
        sock = s
        inp = s.getInputStream()
        out = s.getOutputStream()
        val schluessel = Base64.encodeToString(ByteArray(16).also { zufall.nextBytes(it) }, Base64.NO_WRAP)
        val anfrage = "GET $pfad HTTP/1.1\r\nHost: $host:$port\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n" +
                "Sec-WebSocket-Key: $schluessel\r\nSec-WebSocket-Version: 13\r\n\r\n"
        out!!.write(anfrage.toByteArray())
        out!!.flush()
        val kopf = StringBuilder()
        while (!kopf.endsWith("\r\n\r\n")) {
            val b = inp!!.read()
            if (b < 0) throw IOException("Verbindung beendet")
            kopf.append(b.toChar())
            if (kopf.length > 8192) throw IOException("Ungültige Antwort")
        }
        if (!kopf.startsWith("HTTP/1.1 101")) throw IOException("WebSocket abgelehnt: ${kopf.lineSequence().first()}")
    }

    private fun frame(opcode: Int, daten: ByteArray) {
        val o = ByteArrayOutputStream()
        o.write(0x80 or opcode)
        val n = daten.size
        when {
            n < 126 -> o.write(0x80 or n)
            n < 65536 -> { o.write(0x80 or 126); o.write(n shr 8); o.write(n and 0xFF) }
            else -> { o.write(0x80 or 127); for (i in 7 downTo 0) o.write(if (i > 3) 0 else (n shr (8 * i)) and 0xFF) }
        }
        val maske = ByteArray(4).also { zufall.nextBytes(it) }
        o.write(maske)
        for (i in daten.indices) o.write(daten[i].toInt() xor maske[i % 4].toInt())
        out!!.write(o.toByteArray())
        out!!.flush()
    }

    fun senden(text: String) = frame(1, text.toByteArray(Charsets.UTF_8))

    private fun lies(n: Int): ByteArray {
        val b = ByteArray(n)
        var g = 0
        while (g < n) {
            val r = inp!!.read(b, g, n - g)
            if (r < 0) throw IOException("Verbindung beendet")
            g += r
        }
        return b
    }

    /** Nächste Textnachricht oder null bei Zeitüberschreitung. */
    fun empfangen(timeoutMs: Int): String? {
        val s = sock ?: throw IOException("nicht verbunden")
        s.soTimeout = timeoutMs
        try {
            while (true) {
                val k = lies(2)
                val op = k[0].toInt() and 0x0F
                var len = (k[1].toInt() and 0x7F).toLong()
                if (len == 126L) { val e = lies(2); len = (((e[0].toInt() and 0xFF) shl 8) or (e[1].toInt() and 0xFF)).toLong() }
                else if (len == 127L) { val e = lies(8); len = 0; for (x in e) len = (len shl 8) or (x.toLong() and 0xFF) }
                if (len > 2_000_000L) throw IOException("Nachricht zu groß")
                val maskiert = (k[1].toInt() and 0x80) != 0
                val maske = if (maskiert) lies(4) else null
                val d = lies(len.toInt())
                if (maske != null) for (i in d.indices) d[i] = (d[i].toInt() xor maske[i % 4].toInt()).toByte()
                when (op) {
                    0, 1 -> return String(d, Charsets.UTF_8)
                    9 -> frame(10, d)
                    8 -> throw IOException("Gegenstelle hat die Verbindung geschlossen")
                }
            }
        } catch (_: SocketTimeoutException) {
            return null
        }
    }

    fun schliessen() {
        try { sock?.close() } catch (_: Exception) {}
        sock = null
    }
}

// ---------------------------------------------------------------- Steuerungen

abstract class Steuerung {
    abstract fun raster(): List<Taste?>
    /** Läuft im Hintergrund-Thread. Gibt eine kurze Statusmeldung zurück. */
    abstract fun senden(id: String): String
    open fun schliessen() {}
}

class RokuSteuerung(private val ip: String) : Steuerung() {
    private val map = mapOf(
        "POWER" to "Power", "SOURCE" to "InputHDMI1", "MUTE" to "VolumeMute", "VOL_UP" to "VolumeUp",
        "VOL_DOWN" to "VolumeDown", "UP" to "Up", "DOWN" to "Down", "LEFT" to "Left", "RIGHT" to "Right",
        "OK" to "Select", "CH_UP" to "ChannelUp", "CH_DOWN" to "ChannelDown", "BACK" to "Back",
        "HOME" to "Home", "MENU" to "Info"
    )

    override fun raster() = Std.filter(map.keys)

    override fun senden(id: String): String {
        val key = map[id] ?: return "Taste nicht belegt"
        return try {
            val c = URL("http://$ip:8060/keypress/$key").openConnection() as HttpURLConnection
            c.requestMethod = "POST"
            c.doOutput = true
            c.connectTimeout = 2000
            c.readTimeout = 2000
            c.outputStream.use { it.write(ByteArray(0)) }
            if (c.responseCode == 200) "✔ $key gesendet" else "Fehler: HTTP ${c.responseCode}"
        } catch (e: Exception) {
            "Fehler: ${e.message}"
        }
    }
}

class SamsungSteuerung(private val ip: String, private val speicher: android.content.SharedPreferences) : Steuerung() {
    private val map = mapOf(
        "POWER" to "KEY_POWER", "SOURCE" to "KEY_SOURCE", "MUTE" to "KEY_MUTE", "VOL_UP" to "KEY_VOLUP",
        "VOL_DOWN" to "KEY_VOLDOWN", "UP" to "KEY_UP", "DOWN" to "KEY_DOWN", "LEFT" to "KEY_LEFT",
        "RIGHT" to "KEY_RIGHT", "OK" to "KEY_ENTER", "CH_UP" to "KEY_CHUP", "CH_DOWN" to "KEY_CHDOWN",
        "BACK" to "KEY_RETURN", "HOME" to "KEY_HOME", "MENU" to "KEY_MENU"
    )
    private var ws: WebSocket? = null

    override fun raster() = Std.filter(map.keys)

    private fun verbinden(): String? {
        val name = Base64.encodeToString("Fernbedienung".toByteArray(), Base64.NO_WRAP)
        val token = speicher.getString("samsung_token_$ip", null)
        var fehler = "keine Verbindung"
        for (tls in listOf(true, false)) {
            val port = if (tls) 8002 else 8001
            val pfad = "/api/v2/channels/samsung.remote.control?name=$name" + (if (tls && token != null) "&token=$token" else "")
            val w = WebSocket(ip, port, pfad, tls)
            try {
                w.verbinden()
                // Beim ersten Mal muss der Fernseher die Verbindung bestätigen.
                val ende = System.currentTimeMillis() + 30000
                while (System.currentTimeMillis() < ende) {
                    val m = w.empfangen(2000) ?: continue
                    if (m.contains("ms.channel.connect")) {
                        Regex("\"token\"\\s*:\\s*\"?(\\d+)").find(m)?.let {
                            speicher.edit().putString("samsung_token_$ip", it.groupValues[1]).apply()
                        }
                        ws = w
                        return null
                    }
                    if (m.contains("unauthorized")) { fehler = "Am Fernseher nicht erlaubt (Verbindung bestätigen)"; break }
                }
                if (ws !== w) w.schliessen()
            } catch (e: Exception) {
                fehler = e.message ?: "Fehler"
                w.schliessen()
            }
        }
        return fehler
    }

    @Synchronized
    override fun senden(id: String): String {
        val key = map[id] ?: return "Taste nicht belegt"
        val befehl = JSONObject().put("method", "ms.remote.control").put(
            "params", JSONObject().put("Cmd", "Click").put("DataOfCmd", key)
                .put("Option", "false").put("TypeOfRemote", "SendRemoteKey")
        ).toString()
        for (versuch in 0..1) {
            if (ws == null) {
                val f = verbinden()
                if (f != null) return "Fehler: $f"
            }
            try {
                ws!!.senden(befehl)
                return "✔ $key gesendet"
            } catch (_: Exception) {
                ws?.schliessen(); ws = null
            }
        }
        return "Fehler: Senden fehlgeschlagen"
    }

    override fun schliessen() { ws?.schliessen(); ws = null }
}

/** LG webOS (experimentell): Verbindung per WebSocket auf Port 3000, Kopplung am Fernseher bestätigen. */
class LgSteuerung(private val ip: String, private val speicher: android.content.SharedPreferences) : Steuerung() {
    private val taste = mapOf(
        "UP" to "UP", "DOWN" to "DOWN", "LEFT" to "LEFT", "RIGHT" to "RIGHT", "OK" to "ENTER",
        "BACK" to "BACK", "HOME" to "HOME", "MENU" to "MENU"
    )
    private val ssap = mapOf(
        "POWER" to "ssap://system/turnOff", "VOL_UP" to "ssap://audio/volumeUp", "VOL_DOWN" to "ssap://audio/volumeDown",
        "CH_UP" to "ssap://tv/channelUp", "CH_DOWN" to "ssap://tv/channelDown"
    )
    private var ws: WebSocket? = null
    private var zeiger: WebSocket? = null
    private var stumm = false
    private var zaehler = 0

    override fun raster() = Std.filter(taste.keys + ssap.keys + "MUTE")

    private fun verbinden(): String? {
        var fehler = "keine Verbindung"
        for (tls in listOf(false, true)) {
            val w = WebSocket(ip, if (tls) 3001 else 3000, "/", tls)
            try {
                w.verbinden()
                val key = speicher.getString("lg_key_$ip", null)
                val reg = JSONObject().put("type", "register").put("id", "reg").put(
                    "payload", JSONObject().put("forcePairing", false).put("pairingType", "PROMPT")
                        .put("manifest", JSONObject().put("manifestVersion", 1).put("appVersion", "1.1")
                            .put("permissions", org.json.JSONArray(listOf(
                                "CONTROL_POWER", "CONTROL_INPUT_JOYSTICK", "CONTROL_MOUSE_AND_KEYBOARD",
                                "CONTROL_AUDIO", "CONTROL_INPUT_TV", "READ_CURRENT_CHANNEL"))))
                )
                if (key != null) reg.getJSONObject("payload").put("client-key", key)
                w.senden(reg.toString())
                val ende = System.currentTimeMillis() + 40000
                while (System.currentTimeMillis() < ende) {
                    val m = w.empfangen(2000) ?: continue
                    val j = try { JSONObject(m) } catch (_: Exception) { continue }
                    val typ = j.optString("type")
                    if (typ == "registered") {
                        j.optJSONObject("payload")?.optString("client-key")?.takeIf { it.isNotEmpty() }?.let {
                            speicher.edit().putString("lg_key_$ip", it).apply()
                        }
                        ws = w
                        return null
                    }
                    if (typ == "error") { fehler = j.optString("error", "Fehler"); break }
                }
                if (ws !== w) w.schliessen()
            } catch (e: Exception) {
                fehler = e.message ?: "Fehler"
                w.schliessen()
            }
        }
        return fehler
    }

    private fun anfrage(uri: String, payload: JSONObject? = null): JSONObject? {
        val id = "r${++zaehler}"
        val j = JSONObject().put("type", "request").put("id", id).put("uri", uri)
        if (payload != null) j.put("payload", payload)
        ws!!.senden(j.toString())
        val ende = System.currentTimeMillis() + 4000
        while (System.currentTimeMillis() < ende) {
            val m = ws!!.empfangen(1000) ?: continue
            val r = try { JSONObject(m) } catch (_: Exception) { continue }
            if (r.optString("id") == id) return r
        }
        return null
    }

    private fun zeigerVerbinden() {
        val r = anfrage("ssap://com.webos.service.networkinput/getPointerInputSocket")
        val pfad = r?.optJSONObject("payload")?.optString("socketPath")
        if (pfad.isNullOrEmpty()) throw IOException("Zeiger-Kanal nicht verfügbar")
        val u = URL(pfad.replace("ws://", "http://").replace("wss://", "https://"))
        val tls = pfad.startsWith("wss")
        val w = WebSocket(ip, if (u.port > 0) u.port else if (tls) 3001 else 3000, u.path, tls)
        w.verbinden()
        zeiger = w
    }

    @Synchronized
    override fun senden(id: String): String {
        for (versuch in 0..1) {
            try {
                if (ws == null) {
                    val f = verbinden()
                    if (f != null) return "Fehler: $f"
                }
                if (id == "MUTE") {
                    stumm = !stumm
                    anfrage("ssap://audio/setMute", JSONObject().put("mute", stumm))
                    return "✔ Ton ${if (stumm) "aus" else "an"}"
                }
                ssap[id]?.let { anfrage(it); return "✔ gesendet" }
                val name = taste[id] ?: return "Taste nicht belegt"
                if (zeiger == null) zeigerVerbinden()
                zeiger!!.senden("type:button\nname:$name\n\n")
                return "✔ $name gesendet"
            } catch (_: Exception) {
                ws?.schliessen(); ws = null
                zeiger?.schliessen(); zeiger = null
            }
        }
        return "Fehler: Senden fehlgeschlagen"
    }

    override fun schliessen() {
        ws?.schliessen(); ws = null
        zeiger?.schliessen(); zeiger = null
    }
}

/** PJLink (Klasse 1): Standardprotokoll vieler Beamer auf TCP-Port 4352. */
class PjSteuerung(private val ip: String, var passwort: String = "") : Steuerung() {
    private val tasten = listOf(
        Taste("ON", "⏻ Einschalten"), Taste("OFF", "⏻ Ausschalten"), Taste("STATUS", "Status"),
        Taste("MUTE_ON", "Bild aus"), Taste("MUTE_OFF", "Bild an"), Taste("", ""),
        Taste("IN_D1", "Digital 1 (HDMI)"), Taste("IN_D2", "Digital 2"), Taste("IN_RGB", "RGB / VGA"),
        Taste("IN_VID", "Video"), Taste("IN_NET", "Netzwerk"), Taste("", "")
    )

    override fun raster(): List<Taste?> = tasten.map { if (it.id.isEmpty()) null else it }

    private fun befehl(cmd: String): String {
        Socket().use { s ->
            s.connect(InetSocketAddress(ip, 4352), 3000)
            s.soTimeout = 4000
            val i = s.getInputStream()
            val o = s.getOutputStream()
            fun zeile(): String {
                val b = StringBuilder()
                while (true) {
                    val c = i.read()
                    if (c < 0 || c == '\r'.code) break
                    b.append(c.toChar())
                }
                return b.toString()
            }
            val gruss = zeile()
            var praefix = ""
            if (gruss.startsWith("PJLINK ERRA")) throw IOException("Passwort falsch/nötig")
            if (gruss.startsWith("PJLINK 1 ")) {
                if (passwort.isEmpty()) throw IOException("Beamer verlangt ein Passwort")
                val salz = gruss.removePrefix("PJLINK 1 ").trim()
                val md5 = MessageDigest.getInstance("MD5").digest((salz + passwort).toByteArray())
                praefix = md5.joinToString("") { "%02x".format(it) }
            }
            o.write((praefix + cmd + "\r").toByteArray())
            o.flush()
            return zeile()
        }
    }

    override fun senden(id: String): String {
        return try {
            when (id) {
                "ON" -> antwort(befehl("%1POWR 1"), "Einschalten")
                "OFF" -> antwort(befehl("%1POWR 0"), "Ausschalten")
                "MUTE_ON" -> antwort(befehl("%1AVMT 31"), "Bild aus")
                "MUTE_OFF" -> antwort(befehl("%1AVMT 30"), "Bild an")
                "IN_D1" -> antwort(befehl("%1INPT 31"), "Digital 1")
                "IN_D2" -> antwort(befehl("%1INPT 32"), "Digital 2")
                "IN_RGB" -> antwort(befehl("%1INPT 11"), "RGB")
                "IN_VID" -> antwort(befehl("%1INPT 21"), "Video")
                "IN_NET" -> antwort(befehl("%1INPT 51"), "Netzwerk")
                "STATUS" -> {
                    val p = befehl("%1POWR ?").substringAfter('=', "?")
                    val lampe = befehl("%1LAMP ?").substringAfter('=', "?").split(' ').firstOrNull() ?: "?"
                    val text = when (p) { "0" -> "Standby"; "1" -> "An"; "2" -> "Kühlt ab"; "3" -> "Wärmt auf"; else -> p }
                    "Status: $text · Lampe: $lampe h"
                }
                else -> "Taste nicht belegt"
            }
        } catch (e: Exception) {
            "Fehler: ${e.message}"
        }
    }

    private fun antwort(r: String, was: String): String = when {
        r.endsWith("=OK") -> "✔ $was"
        r.endsWith("ERR3") -> "Beamer nicht bereit (Aufwärmen/Abkühlen?)"
        r.endsWith("ERR2") -> "Wert wird nicht unterstützt"
        r.endsWith("ERR1") -> "Befehl unbekannt"
        else -> r.ifEmpty { "keine Antwort" }
    }

    fun name(): String? = try { befehl("%1NAME ?").substringAfter('=', "").ifEmpty { null } } catch (_: Exception) { null }
}

// ---------------------------------------------------------------- Rohe Signale & Wake-on-LAN

object Roh {
    fun daten(text: String, hex: Boolean): ByteArray {
        if (hex) {
            val s = text.filter { it.isDigitLetterHex() }
            if (s.length % 2 != 0) throw IllegalArgumentException("Hex-Länge muss gerade sein")
            return ByteArray(s.length / 2) { s.substring(it * 2, it * 2 + 2).toInt(16).toByte() }
        }
        return text.replace("\\r", "\r").replace("\\n", "\n").replace("\\t", "\t").toByteArray()
    }

    private fun Char.isDigitLetterHex() = this in '0'..'9' || this in 'a'..'f' || this in 'A'..'F'

    fun senden(udp: Boolean, host: String, port: Int, d: ByteArray): String {
        if (udp) {
            DatagramSocket().use { s ->
                s.soTimeout = 1500
                s.send(DatagramPacket(d, d.size, InetAddress.getByName(host), port))
                return try {
                    val p = DatagramPacket(ByteArray(4096), 4096)
                    s.receive(p)
                    "✔ gesendet (${d.size} Byte)\nAntwort: " + vorschau(p.data.copyOf(p.length))
                } catch (_: SocketTimeoutException) {
                    "✔ gesendet (${d.size} Byte), keine Antwort"
                }
            }
        }
        Socket().use { s ->
            s.connect(InetSocketAddress(host, port), 3000)
            s.soTimeout = 1500
            s.getOutputStream().write(d)
            s.getOutputStream().flush()
            return try {
                val buf = ByteArray(4096)
                val n = s.getInputStream().read(buf)
                if (n > 0) "✔ gesendet (${d.size} Byte)\nAntwort: " + vorschau(buf.copyOf(n)) else "✔ gesendet (${d.size} Byte)"
            } catch (_: SocketTimeoutException) {
                "✔ gesendet (${d.size} Byte), keine Antwort"
            }
        }
    }

    private fun vorschau(b: ByteArray): String {
        val t = String(b, Charsets.UTF_8)
        val lesbar = t.all { it == '\n' || it == '\r' || it == '\t' || it.code in 32..126 || it.code > 160 }
        return if (lesbar) t.trim() else b.joinToString(" ") { "%02X".format(it) }
    }

    fun wakeOnLan(mac: String): String {
        val h = mac.filter { it in '0'..'9' || it in 'a'..'f' || it in 'A'..'F' }
        if (h.length != 12) throw IllegalArgumentException("MAC-Adresse muss 12 Hex-Zeichen haben")
        val m = ByteArray(6) { h.substring(it * 2, it * 2 + 2).toInt(16).toByte() }
        val paket = ByteArray(6 + 16 * 6)
        for (i in 0 until 6) paket[i] = 0xFF.toByte()
        for (i in 0 until 16) System.arraycopy(m, 0, paket, 6 + i * 6, 6)
        DatagramSocket().use { s ->
            s.broadcast = true
            for (port in intArrayOf(9, 7)) {
                s.send(DatagramPacket(paket, paket.size, InetAddress.getByName("255.255.255.255"), port))
            }
        }
        return "✔ Magic Packet gesendet"
    }

    /** Prüft einen offenen Port: liest ein Banner oder fragt per HTTP/PJLink nach. */
    fun erkenne(host: String, port: Int): String {
        try {
            Socket().use { s ->
                s.connect(InetSocketAddress(host, port), 1000)
                s.soTimeout = 800
                fun lies(): String {
                    return try {
                        val b = ByteArray(1024)
                        val n = s.getInputStream().read(b)
                        if (n > 0) vorschau(b.copyOf(n)) else ""
                    } catch (_: Exception) { "" }
                }
                var b = lies()
                if (b.isEmpty()) {
                    try { s.getOutputStream().write("GET / HTTP/1.0\r\n\r\n".toByteArray()); s.getOutputStream().flush() } catch (_: Exception) {}
                    b = lies()
                }
                val k = b.lineSequence().firstOrNull { it.isNotBlank() }?.take(80) ?: ""
                return when {
                    b.startsWith("PJLINK") -> "PJLink-Beamer ($k)"
                    b.startsWith("HTTP/") -> {
                        val t = Regex("<title[^>]*>([^<]*)</title>", RegexOption.IGNORE_CASE).find(b)?.groupValues?.get(1)?.trim()
                        val sv = Regex("(?i)server:\\s*([^\\r\\n]+)").find(b)?.groupValues?.get(1)
                        "Web-Dienst" + (t?.let { " „$it“" } ?: "") + (sv?.let { " · $it" } ?: "")
                    }
                    b.isNotEmpty() -> "Antwort: $k"
                    else -> "offen (keine Antwort)"
                }
            }
        } catch (e: Exception) {
            return "Fehler: ${e.message}"
        }
    }

    /** Scannt Ports von..bis eines Geräts und ruft für jeden offenen Fund [fund] auf. */
    fun portScan(host: String, von: Int, bis: Int, aktiv: () -> Boolean, fortschritt: (Int) -> Unit, fund: (Int, String) -> Unit) {
        val pool = java.util.concurrent.Executors.newFixedThreadPool(96)
        val fertig = java.util.concurrent.atomic.AtomicInteger(0)
        val gesamt = bis - von + 1
        for (p in von..bis) pool.execute {
            if (aktiv()) {
                val offen = try { Socket().use { it.connect(InetSocketAddress(host, p), 350); true } } catch (_: Exception) { false }
                if (offen) fund(p, erkenne(host, p))
            }
            val f = fertig.incrementAndGet()
            if (f % 200 == 0 || f == gesamt) fortschritt(f * 100 / gesamt)
        }
        pool.shutdown()
        pool.awaitTermination(10, java.util.concurrent.TimeUnit.MINUTES)
    }
}
