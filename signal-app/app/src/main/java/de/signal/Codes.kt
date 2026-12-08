package de.signal

/** Erzeugt IR-Pulsmuster (Mikrosekunden, an/aus abwechselnd). */
object IrCodes {
    private fun bitsLsb(value: Int, count: Int, one: IntArray, zero: IntArray, out: MutableList<Int>) {
        for (i in 0 until count) out.addAll(if ((value shr i) and 1 == 1) one.toList() else zero.toList())
    }

    fun nec(address: Int, command: Int): IntArray {
        val o = mutableListOf(9000, 4500)
        val a = address and 0xFF; val c = command and 0xFF
        bitsLsb(a, 8, intArrayOf(560, 1690), intArrayOf(560, 560), o)
        bitsLsb(a.inv() and 0xFF, 8, intArrayOf(560, 1690), intArrayOf(560, 560), o)
        bitsLsb(c, 8, intArrayOf(560, 1690), intArrayOf(560, 560), o)
        bitsLsb(c.inv() and 0xFF, 8, intArrayOf(560, 1690), intArrayOf(560, 560), o)
        o += 560; o += 40000
        return o.toIntArray()
    }

    fun samsung(address: Int, command: Int): IntArray {
        val o = mutableListOf(4500, 4500)
        val a = address and 0xFF; val c = command and 0xFF
        bitsLsb(a, 8, intArrayOf(560, 1690), intArrayOf(560, 560), o)
        bitsLsb(a, 8, intArrayOf(560, 1690), intArrayOf(560, 560), o)
        bitsLsb(c, 8, intArrayOf(560, 1690), intArrayOf(560, 560), o)
        bitsLsb(c.inv() and 0xFF, 8, intArrayOf(560, 1690), intArrayOf(560, 560), o)
        o += 560; o += 46000
        return o.toIntArray()
    }

    fun sony12(address: Int, command: Int): IntArray {
        val o = mutableListOf(2400, 600)
        bitsLsb(command and 0x7F, 7, intArrayOf(1200, 600), intArrayOf(600, 600), o)
        bitsLsb(address and 0x1F, 5, intArrayOf(1200, 600), intArrayOf(600, 600), o)
        val used = o.sum()
        o[o.size - 1] = 600 + (45000 - used).coerceAtLeast(10000)
        return o.toIntArray()
    }
}

object Morse {
    private val table = mapOf(
        'A' to ".-", 'B' to "-...", 'C' to "-.-.", 'D' to "-..", 'E' to ".", 'F' to "..-.", 'G' to "--.", 'H' to "....",
        'I' to "..", 'J' to ".---", 'K' to "-.-", 'L' to ".-..", 'M' to "--", 'N' to "-.", 'O' to "---", 'P' to ".--.",
        'Q' to "--.-", 'R' to ".-.", 'S' to "...", 'T' to "-", 'U' to "..-", 'V' to "...-", 'W' to ".--", 'X' to "-..-",
        'Y' to "-.--", 'Z' to "--..", '0' to "-----", '1' to ".----", '2' to "..---", '3' to "...--", '4' to "....-",
        '5' to ".....", '6' to "-....", '7' to "--...", '8' to "---..", '9' to "----.", '.' to ".-.-.-", ',' to "--..--",
        '?' to "..--..", '!' to "-.-.--", '/' to "-..-.", '=' to "-...-", '+' to ".-.-.", '-' to "-....-", '@' to ".--.-.",
        'Ä' to ".-.-", 'Ö' to "---.", 'Ü' to "..--", 'ß' to "...--.."
    )

    fun encode(text: String): String = text.uppercase().split(Regex("\\s+")).filter { it.isNotEmpty() }
        .joinToString(" / ") { w -> w.mapNotNull { table[it] }.joinToString(" ") }.trim()

    /** Liste aus (an?, Einheiten). */
    fun timings(text: String): List<Pair<Boolean, Int>> {
        val out = mutableListOf<Pair<Boolean, Int>>()
        text.uppercase().split(Regex("\\s+")).filter { it.isNotEmpty() }.forEachIndexed { wi, w ->
            if (wi > 0) out += false to 7
            w.mapNotNull { table[it] }.forEachIndexed { ci, code ->
                if (ci > 0) out += false to 3
                code.forEachIndexed { si, sym ->
                    if (si > 0) out += false to 1
                    out += true to (if (sym == '-') 3 else 1)
                }
            }
        }
        return out
    }
}
