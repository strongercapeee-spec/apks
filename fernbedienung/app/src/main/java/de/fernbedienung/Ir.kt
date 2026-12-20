package de.fernbedienung

/** Gemeinsame Tasten für alle Fernbedienungen (3 Spalten x 5 Zeilen). */
class Taste(val id: String, val label: String)

object Std {
    val raster = listOf(
        Taste("POWER", "⏻"), Taste("SOURCE", "Quelle"), Taste("MUTE", "🔇"),
        Taste("VOL_UP", "Vol +"), Taste("UP", "▲"), Taste("CH_UP", "Prog +"),
        Taste("LEFT", "◀"), Taste("OK", "OK"), Taste("RIGHT", "▶"),
        Taste("VOL_DOWN", "Vol −"), Taste("DOWN", "▼"), Taste("CH_DOWN", "Prog −"),
        Taste("BACK", "Zurück"), Taste("HOME", "Home"), Taste("MENU", "Menü")
    )

    /** Nur Tasten behalten, die das Gerät kennt; Rest bleibt leer. */
    fun filter(erlaubt: Set<String>): List<Taste?> = raster.map { if (it.id in erlaubt) it else null }
}

/** IR-Signale als Pulsfolge (Mikrosekunden, beginnend mit "an"). */
object IrProto {
    class Signal(val frequenz: Int, val muster: IntArray)

    private fun bitsLsb(wert: Int, anzahl: Int): List<Boolean> = (0 until anzahl).map { (wert shr it) and 1 == 1 }

    /** NEC: 9ms/4,5ms Kopf, 32 Bit (Adresse, ~Adresse, Befehl, ~Befehl). */
    fun nec(adresse: Int, befehl: Int): Signal {
        val a = adresse and 0xFF
        val c = befehl and 0xFF
        val bytes = listOf(a, a.inv() and 0xFF, c, c.inv() and 0xFF)
        val p = ArrayList<Int>()
        p += 9000; p += 4500
        for (b in bytes) for (bit in bitsLsb(b, 8)) { p += 560; p += if (bit) 1690 else 560 }
        p += 560
        return Signal(38000, p.toIntArray())
    }

    /** NEC mit 16-Bit-Adresse (erweitert), z. B. manche Beamer. */
    fun necExt(adresse16: Int, befehl: Int): Signal {
        val c = befehl and 0xFF
        val bytes = listOf(adresse16 and 0xFF, (adresse16 shr 8) and 0xFF, c, c.inv() and 0xFF)
        val p = ArrayList<Int>()
        p += 9000; p += 4500
        for (b in bytes) for (bit in bitsLsb(b, 8)) { p += 560; p += if (bit) 1690 else 560 }
        p += 560
        return Signal(38000, p.toIntArray())
    }

    /** Samsung32: 4,5ms/4,5ms Kopf, Adresse doppelt, Befehl + invertiert. */
    fun samsung(adresse: Int, befehl: Int): Signal {
        val a = adresse and 0xFF
        val c = befehl and 0xFF
        val bytes = listOf(a, a, c, c.inv() and 0xFF)
        val p = ArrayList<Int>()
        p += 4500; p += 4500
        for (b in bytes) for (bit in bitsLsb(b, 8)) { p += 560; p += if (bit) 1690 else 560 }
        p += 560
        return Signal(38000, p.toIntArray())
    }

    /** Sony SIRC 12 Bit (7 Bit Befehl, 5 Bit Adresse), dreimal gesendet. */
    fun sony(adresse: Int, befehl: Int): Signal {
        val p = ArrayList<Int>()
        repeat(3) {
            val start = p.size
            p += 2400; p += 600
            for (bit in bitsLsb(befehl, 7) + bitsLsb(adresse, 5)) { p += if (bit) 1200 else 600; p += 600 }
            var summe = 0
            for (i in start until p.size) summe += p[i]
            val luecke = 45000 - summe
            if (luecke > 0) p[p.size - 1] = p[p.size - 1] + luecke
        }
        return Signal(40000, p.toIntArray())
    }

    fun kodiere(protokoll: String, adresse: Int, befehl: Int): Signal = when (protokoll) {
        "SAMSUNG" -> samsung(adresse, befehl)
        "SONY" -> sony(adresse, befehl)
        "NECX" -> necExt(adresse, befehl)
        else -> nec(adresse, befehl)
    }
}

/** Bekannte Fernseher-Codes (Adresse + Befehl je Taste). */
class Marke(val name: String, val protokoll: String, val adresse: Int, val befehle: Map<String, Int>) {
    fun signal(taste: String): IrProto.Signal? = befehle[taste]?.let { IrProto.kodiere(protokoll, adresse, it) }
}

object Marken {
    val liste = listOf(
        Marke(
            "Samsung TV", "SAMSUNG", 0x07, mapOf(
                "POWER" to 0x02, "SOURCE" to 0x01, "MUTE" to 0x0F, "VOL_UP" to 0x07, "VOL_DOWN" to 0x0B,
                "UP" to 0x60, "DOWN" to 0x61, "LEFT" to 0x65, "RIGHT" to 0x62, "OK" to 0x68,
                "CH_UP" to 0x12, "CH_DOWN" to 0x10, "BACK" to 0x58, "HOME" to 0x79, "MENU" to 0x1A
            )
        ),
        Marke(
            "LG TV", "NEC", 0x04, mapOf(
                "POWER" to 0x08, "SOURCE" to 0x0B, "MUTE" to 0x09, "VOL_UP" to 0x02, "VOL_DOWN" to 0x03,
                "UP" to 0x40, "DOWN" to 0x41, "LEFT" to 0x07, "RIGHT" to 0x06, "OK" to 0x44,
                "CH_UP" to 0x00, "CH_DOWN" to 0x01, "BACK" to 0x28, "HOME" to 0x7C, "MENU" to 0x43
            )
        ),
        Marke(
            "Sony TV", "SONY", 0x01, mapOf(
                "POWER" to 0x15, "SOURCE" to 0x25, "MUTE" to 0x14, "VOL_UP" to 0x12, "VOL_DOWN" to 0x13,
                "UP" to 0x74, "DOWN" to 0x75, "LEFT" to 0x34, "RIGHT" to 0x33, "OK" to 0x65,
                "CH_UP" to 0x10, "CH_DOWN" to 0x11, "BACK" to 0x23, "MENU" to 0x60
            )
        )
    )
}
