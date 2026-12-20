package de.fernbedienung

import android.content.Context
import android.net.ConnectivityManager
import android.net.nsd.NsdManager
import android.net.nsd.NsdServiceInfo
import android.net.wifi.WifiManager
import java.net.DatagramPacket
import java.net.DatagramSocket
import java.net.Inet4Address
import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.Socket
import java.net.SocketTimeoutException
import java.util.concurrent.CountDownLatch
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

enum class Art(val anzeige: String, val rang: Int, val steuerbar: Boolean) {
    ANDERE("Netzwerkgerät", 0, false),
    AIRPLAY("AirPlay-Gerät", 1, false),
    CAST("Chromecast / Google TV", 1, false),
    ANDROIDTV("Android TV", 1, false),
    LG("LG webOS TV", 2, true),
    SAMSUNG("Samsung Smart TV", 3, true),
    ROKU("Roku", 3, true),
    PJLINK("Beamer (PJLink)", 3, true)
}

class Geraet(val ip: String) {
    var name: String = ""
    var art: Art = Art.ANDERE
    val infos = linkedSetOf<String>()
}

/** Sucht Fernseher/Beamer im WLAN: SSDP, mDNS und ein Port-Scan des eigenen /24-Netzes. */
class Suche(private val ctx: Context, private val bei: () -> Unit) {
    val geraete = LinkedHashMap<String, Geraet>()
    @Volatile
    var laeuft = false
        private set

    private var lock: WifiManager.MulticastLock? = null
    private var pool: ExecutorService? = null
    private var nsd: NsdManager? = null
    private val nsdListener = mutableListOf<NsdManager.DiscoveryListener>()
    private val geholt = HashSet<String>()

    @Synchronized
    fun liste(): List<Geraet> = geraete.values.sortedWith(compareByDescending<Geraet> { it.art.rang }.thenBy { it.ip })

    @Synchronized
    private fun eintrag(ip: String, art: Art?, name: String?, info: String?) {
        if (ip.contains(':')) return
        val g = geraete.getOrPut(ip) { Geraet(ip) }
        if (art != null && art.rang > g.art.rang) g.art = art
        if (!name.isNullOrBlank() && (g.name.isEmpty() || name.length > g.name.length && g.name == g.ip)) g.name = name
        if (!info.isNullOrBlank()) g.infos += info
        bei()
    }

    fun start() {
        stop()
        synchronized(this) { geraete.clear(); geholt.clear() }
        laeuft = true
        bei()
        try {
            val wm = ctx.applicationContext.getSystemService(Context.WIFI_SERVICE) as WifiManager
            lock = wm.createMulticastLock("fernbedienung").apply { setReferenceCounted(false); acquire() }
        } catch (_: Exception) {}
        val p = Executors.newFixedThreadPool(40)
        pool = p
        p.execute { try { ssdp() } catch (_: Exception) {} }
        try { mdns(p) } catch (_: Exception) {}
        p.execute { try { portScan(p) } catch (_: Exception) {} }
        Thread {
            try { Thread.sleep(22000) } catch (_: InterruptedException) {}
            stop()
        }.start()
    }

    fun stop() {
        val war = laeuft
        laeuft = false
        nsd?.let { m -> nsdListener.forEach { try { m.stopServiceDiscovery(it) } catch (_: Exception) {} } }
        nsdListener.clear()
        pool?.shutdownNow()
        pool = null
        try { lock?.release() } catch (_: Exception) {}
        lock = null
        if (war) bei()
    }

    // -------- SSDP
    private fun ssdp() {
        val s = DatagramSocket(null)
        s.reuseAddress = true
        s.bind(InetSocketAddress(0))
        s.soTimeout = 1000
        val msg = ("M-SEARCH * HTTP/1.1\r\nHOST: 239.255.255.250:1900\r\nMAN: \"ssdp:discover\"\r\nMX: 2\r\nST: ssdp:all\r\n\r\n").toByteArray()
        val ziel = InetAddress.getByName("239.255.255.250")
        for (i in 0 until 3) {
            s.send(DatagramPacket(msg, msg.size, ziel, 1900))
            Thread.sleep(300)
        }
        val ende = System.currentTimeMillis() + 12000
        while (laeuft && System.currentTimeMillis() < ende) {
            try {
                val pk = DatagramPacket(ByteArray(4096), 4096)
                s.receive(pk)
                ssdpAntwort(pk.address.hostAddress ?: continue, String(pk.data, 0, pk.length))
            } catch (_: SocketTimeoutException) {
            }
        }
        s.close()
    }

    private fun ssdpAntwort(ip: String, text: String) {
        val h = HashMap<String, String>()
        for (z in text.lines()) {
            val i = z.indexOf(':')
            if (i > 0) h[z.substring(0, i).trim().lowercase()] = z.substring(i + 1).trim()
        }
        val server = (h["server"] ?: "").lowercase()
        val st = (h["st"] ?: h["nt"] ?: "").lowercase()
        var art: Art? = when {
            "roku" in server || "roku" in st -> Art.ROKU
            "samsung" in server -> Art.SAMSUNG
            "webos" in server || "lge" in server -> Art.LG
            else -> null
        }
        val relevant = art != null || "mediarenderer" in st || "dial" in st || "tvdevice" in st
        if (!relevant) return
        if (art == null) art = Art.ANDERE
        eintrag(ip, art, null, null)
        val loc = h["location"] ?: return
        val neu = synchronized(this) { geholt.add(ip) }
        if (neu) pool?.execute {
            val xml = httpHol(loc, 2000) ?: return@execute
            val hersteller = (xmlWert(xml, "manufacturer") ?: "").lowercase()
            val a = when {
                "samsung" in hersteller -> Art.SAMSUNG
                "lg" in hersteller -> Art.LG
                "roku" in hersteller -> Art.ROKU
                else -> null
            }
            val modell = xmlWert(xml, "modelName")
            eintrag(ip, a, xmlWert(xml, "friendlyName"), modell)
        }
    }

    // -------- mDNS
    private fun mdns(p: ExecutorService) {
        val m = ctx.applicationContext.getSystemService(Context.NSD_SERVICE) as NsdManager
        nsd = m
        val aufloeser = Executors.newSingleThreadExecutor()
        val typen = mapOf("_googlecast._tcp" to Art.CAST, "_airplay._tcp" to Art.AIRPLAY, "_androidtvremote2._tcp" to Art.ANDROIDTV)
        for ((typ, art) in typen) {
            val l = object : NsdManager.DiscoveryListener {
                override fun onStartDiscoveryFailed(t: String?, c: Int) {}
                override fun onStopDiscoveryFailed(t: String?, c: Int) {}
                override fun onDiscoveryStarted(t: String?) {}
                override fun onDiscoveryStopped(t: String?) {}
                override fun onServiceLost(i: NsdServiceInfo?) {}
                override fun onServiceFound(info: NsdServiceInfo) {
                    aufloeser.execute {
                        if (!laeuft) return@execute
                        val latch = CountDownLatch(1)
                        try {
                            @Suppress("DEPRECATION")
                            m.resolveService(info, object : NsdManager.ResolveListener {
                                override fun onResolveFailed(i: NsdServiceInfo?, c: Int) { latch.countDown() }
                                override fun onServiceResolved(i: NsdServiceInfo) {
                                    val ip = (i.host as? Inet4Address)?.hostAddress
                                    if (ip != null) {
                                        val fn = try { i.attributes["fn"]?.let { String(it) } } catch (_: Exception) { null }
                                        eintrag(ip, art, fn ?: i.serviceName, null)
                                    }
                                    latch.countDown()
                                }
                            })
                            latch.await(3, TimeUnit.SECONDS)
                        } catch (_: Exception) {}
                    }
                }
            }
            nsdListener += l
            try { m.discoverServices(typ, NsdManager.PROTOCOL_DNSSD, l) } catch (_: Exception) {}
        }
    }

    // -------- Port-Scan im eigenen /24-Netz
    private fun eigeneIp(): String? {
        val cm = ctx.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
        val lp = cm.getLinkProperties(cm.activeNetwork) ?: return null
        return lp.linkAddresses.map { it.address }.filterIsInstance<Inet4Address>().firstOrNull()?.hostAddress
    }

    private fun portScan(p: ExecutorService) {
        val eigen = eigeneIp() ?: return
        val basis = eigen.substringBeforeLast('.')
        val ports = listOf(8060 to Art.ROKU, 8001 to Art.SAMSUNG, 3000 to Art.LG, 4352 to Art.PJLINK)
        for (i in 1..254) {
            val ip = "$basis.$i"
            if (ip == eigen) continue
            p.execute {
                for ((port, art) in ports) {
                    if (!laeuft) return@execute
                    val offen = try {
                        Socket().use { it.connect(InetSocketAddress(ip, port), 350); true }
                    } catch (_: Exception) { false }
                    if (!offen) continue
                    var name: String? = null
                    when (art) {
                        Art.ROKU -> name = httpHol("http://$ip:8060/query/device-info")?.let { xmlWert(it, "friendly-device-name") ?: xmlWert(it, "user-device-name") }
                        Art.SAMSUNG -> name = httpHol("http://$ip:8001/api/v2/")?.let { Regex("\"name\"\\s*:\\s*\"([^\"]+)\"").find(it)?.groupValues?.get(1) }
                        Art.PJLINK -> name = PjSteuerung(ip).name()
                        else -> {}
                    }
                    eintrag(ip, art, name, "Port $port offen")
                }
            }
        }
    }
}
