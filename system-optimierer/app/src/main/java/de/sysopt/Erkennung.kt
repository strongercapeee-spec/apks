package de.sysopt

import android.content.Context
import android.os.Build
import android.provider.Settings
import android.telephony.TelephonyManager
import java.util.Locale
import java.util.TimeZone

/** Liest Android-Systemeigenschaften (wie "getprop" in der Konsole). */
object SysProp {
    fun get(key: String): String {
        try {
            val c = Class.forName("android.os.SystemProperties")
            val v = c.getMethod("get", String::class.java).invoke(null, key) as String
            if (v.isNotBlank()) return v.trim()
        } catch (_: Throwable) {
        }
        try {
            val p = Runtime.getRuntime().exec(arrayOf("getprop", key))
            val v = p.inputStream.bufferedReader().readText().trim()
            p.waitFor()
            return v
        } catch (_: Throwable) {
        }
        return ""
    }

    fun erste(vararg keys: String): String {
        for (k in keys) {
            val v = get(k)
            if (v.isNotBlank()) return v
        }
        return ""
    }
}

object Laender {
    val EU = setOf(
        "AT", "BE", "BG", "HR", "CY", "CZ", "DK", "EE", "FI", "FR", "DE", "GR", "HU", "IE",
        "IT", "LV", "LT", "LU", "MT", "NL", "PL", "PT", "RO", "SK", "SI", "ES", "SE"
    )
    val EWR_ZUSATZ = setOf("IS", "LI", "NO")

    fun name(iso: String): String =
        Locale("", iso.uppercase()).getDisplayCountry(Locale.GERMAN).ifBlank { iso.uppercase() }

    fun flagge(iso: String): String {
        val c = iso.uppercase()
        if (c.length != 2 || !c.all { it in 'A'..'Z' }) return "🏳️"
        val first = Character.codePointAt(c, 0) - 'A'.code + 0x1F1E6
        val second = Character.codePointAt(c, 1) - 'A'.code + 0x1F1E6
        return String(Character.toChars(first)) + String(Character.toChars(second))
    }

    fun mitFlagge(iso: String) = "${flagge(iso)} ${name(iso)}"
}

/**
 * Samsung-CSC-Codes (Vertriebsregion der Firmware).
 * Wert: ISO-Ländercode, oder "EU" für EU-weite Firmware, oder Regionsname mit Präfix "~".
 */
object CscCodes {
    val MAP = mapOf(
        // Deutschland
        "DBT" to "DE", "DTM" to "DE", "VD2" to "DE", "EPL" to "DE",
        // Österreich / Schweiz
        "ATO" to "AT", "MAX" to "AT", "AUT" to "CH", "SWC" to "CH",
        // Westeuropa
        "XEF" to "FR", "FTM" to "FR", "SFR" to "FR", "BOG" to "FR",
        "ITV" to "IT", "TIM" to "IT", "OMN" to "IT", "HUI" to "IT",
        "PHE" to "ES", "XEC" to "ES", "ATL" to "ES", "AMO" to "ES",
        "TPH" to "PT", "TMN" to "PT", "OPT" to "PT",
        "PHN" to "NL", "VDF" to "NL", "LUX" to "LU", "BEL" to "BE",
        "BTU" to "GB", "XEU" to "GB", "EVR" to "GB", "VOD" to "GB", "O2U" to "GB", "H3G" to "GB",
        "3IE" to "IE", "VDI" to "IE",
        // Nord- & Osteuropa
        "NEE" to "~Nordeuropa (DK/SE/FI/NO)", "XEO" to "PL", "PLS" to "PL", "IDE" to "PL",
        "ETL" to "CZ", "XEZ" to "CZ", "ORS" to "SK", "XSK" to "SK", "XEH" to "HU", "PAN" to "HU",
        "ROM" to "RO", "CNX" to "RO", "BGL" to "BG", "CRO" to "HR", "TWO" to "HR", "SIO" to "SI",
        "SEB" to "~Baltikum (EE/LV/LT)", "EUX" to "EU", "EUY" to "~Südosteuropa", "SEE" to "~Südosteuropa",
        "GRE" to "GR", "EUR" to "GR", "CYV" to "CY", "MOB" to "AT", "TRG" to "AT",
        // Nicht-EU Europa / Nahost
        "TUR" to "TR", "SEK" to "UA", "SER" to "RU", "CAU" to "~Kaukasus", "SKZ" to "KZ",
        "ILO" to "IL", "XSG" to "AE", "KSA" to "SA", "EGY" to "EG", "MWD" to "MA",
        // Amerika
        "XAA" to "US", "ATT" to "US", "TMB" to "US", "VZW" to "US", "SPR" to "US", "USC" to "US",
        "XAC" to "CA", "BMC" to "CA", "TCE" to "MX", "ZTO" to "BR", "ARO" to "AR", "CHO" to "CL",
        "COO" to "CO", "PET" to "PE",
        // Asien / Ozeanien / Afrika
        "INS" to "IN", "INU" to "IN", "XID" to "ID", "XME" to "MY", "XSP" to "SG", "THL" to "TH",
        "XTC" to "PH", "XXV" to "VN", "KOO" to "KR", "SKC" to "KR", "CHC" to "CN", "TGY" to "HK",
        "BRI" to "TW", "XSA" to "AU", "XNZ" to "NZ", "XFE" to "ZA", "PAK" to "PK", "BKD" to "BD"
    )
}

data class Geraet(
    val hersteller: String,
    val modellCode: String,
    val name: String,
    val istSamsung: Boolean,
    val istA57: Boolean,
    val android: String,
    val oneUi: String,
    val patch: String,
    val firmware: String
)

data class Herkunft(
    val landIso: String?,          // bester Tipp, z. B. "DE"
    val landText: String,          // Anzeigetext
    val quelle: String,            // woher die Info stammt
    val inEu: Boolean?,            // null = unbekannt
    val inEwr: Boolean?,
    val csc: String,
    val cscLand: String,
    val firmwareRegion: String,
    val modellVariante: String,
    val simLand: String,
    val netzLand: String,
    val sprachLand: String,
    val zeitzone: String
)

object Erkennung {

    private val MODELL = Regex("^SM-([A-Z])(\\d{3,4})([A-Z0-9]*)")

    fun geraet(ctx: Context): Geraet {
        val hersteller = Build.MANUFACTURER.replaceFirstChar { it.uppercase() }
        val code = Build.MODEL.trim()
        val istSamsung = Build.MANUFACTURER.equals("samsung", true)

        // Samsung hinterlegt meist den Verkaufsnamen als Gerätenamen ("Galaxy A57 5G")
        val geraeteName = try {
            Settings.Global.getString(ctx.contentResolver, "device_name")
        } catch (_: Exception) {
            null
        }
        val name = when {
            !geraeteName.isNullOrBlank() && geraeteName.contains("Galaxy", true) -> geraeteName
            istSamsung -> samsungName(code) ?: code
            else -> "$hersteller $code"
        }

        val istA57 = code.uppercase().startsWith("SM-A57") ||
                name.replace(" ", "").contains("A57", true)

        val oneUiRaw = SysProp.get("ro.build.version.oneui").toIntOrNull()
        val oneUi = if (oneUiRaw != null && oneUiRaw > 0)
            "${oneUiRaw / 10000}.${(oneUiRaw / 100) % 100}" else ""

        return Geraet(
            hersteller = hersteller,
            modellCode = code,
            name = name,
            istSamsung = istSamsung,
            istA57 = istA57,
            android = "${Build.VERSION.RELEASE} (API ${Build.VERSION.SDK_INT})",
            oneUi = oneUi,
            patch = Build.VERSION.SECURITY_PATCH ?: "",
            firmware = Build.DISPLAY
        )
    }

    /** Leitet aus dem Modellcode den Verkaufsnamen ab, z. B. SM-A576B -> Galaxy A57. */
    private fun samsungName(code: String): String? {
        val m = MODELL.find(code.uppercase()) ?: return null
        val serie = m.groupValues[1]
        val ziffern = m.groupValues[2]
        return when (serie) {
            "A", "M", "E" -> "Galaxy $serie${ziffern.substring(0, 2)}"
            "S" -> if (ziffern.startsWith("9") && ziffern.length >= 3) {
                val gen = 22 + ziffern[1].digitToInt()
                val zusatz = when (ziffern[2]) {
                    '6' -> "+"
                    '8' -> " Ultra"
                    else -> ""
                }
                "Galaxy S$gen$zusatz"
            } else null
            "F" -> "Galaxy Z (Fold/Flip)"
            "X" -> "Galaxy Tab"
            else -> null
        }
    }

    fun herkunft(ctx: Context, g: Geraet): Herkunft {
        val tm = ctx.getSystemService(Context.TELEPHONY_SERVICE) as? TelephonyManager
        val simLand = (tm?.simCountryIso ?: "").uppercase()
        val netzLand = (tm?.networkCountryIso ?: "").uppercase()
        val sprachLand = ctx.resources.configuration.locales[0].country.uppercase()
        val tz = TimeZone.getDefault().id

        // --- CSC (Samsung-Vertriebsregion) ---
        val csc = SysProp.erste("ro.csc.sales_code", "persist.omc.sales_code", "ril.sales_code")
            .uppercase()
        val cscIsoProp = SysProp.erste("ro.csc.countryiso_code", "ro.csc.country_code")
            .uppercase()
        val cscZiel = CscCodes.MAP[csc]
        val cscLandText = when {
            cscZiel == null && csc.isBlank() -> "nicht lesbar"
            cscZiel == null -> "unbekannter Code"
            cscZiel == "EU" -> "Europa (EU-Firmware)"
            cscZiel.startsWith("~") -> cscZiel.substring(1)
            else -> Laender.mitFlagge(cscZiel)
        }

        // --- Firmware-Region aus Build-Nummer, z. B. A576BXXU1AYC1 -> "XX" = Europa ---
        val fwRegionCode = firmwareRegionCode(g.modellCode)
        val fwRegion = when (fwRegionCode) {
            null -> "nicht erkennbar"
            "XX" -> "XX = Europa / offen"
            "DX" -> "DX = Südostasien"
            "DD", "DS" -> "$fwRegionCode = Indien / Südasien"
            "ZH", "ZC" -> "$fwRegionCode = China / Hongkong"
            "KS", "KO" -> "$fwRegionCode = Südkorea"
            "UE", "SQ", "UB" -> "$fwRegionCode = Amerika"
            "JX" -> "JX = Nahost / Afrika"
            else -> "$fwRegionCode (unbekannt)"
        }

        // --- Modellvariante aus Endbuchstaben ---
        val variante = modellVariante(g.modellCode)

        // --- Bester Tipp für das Herkunftsland ---
        var iso: String? = null
        var text: String
        var quelle: String
        var eu: Boolean? = null

        when {
            cscIsoProp.length == 2 && cscIsoProp.all { it.isLetter() } -> {
                iso = cscIsoProp; text = Laender.mitFlagge(iso); quelle = "Firmware-Länderkennung"
            }
            cscZiel != null && cscZiel.length == 2 && cscZiel != "EU" -> {
                iso = cscZiel; text = Laender.mitFlagge(iso); quelle = "Samsung-CSC $csc"
            }
            cscZiel == "EU" -> {
                text = "🇪🇺 Europa (länderübergreifend)"; quelle = "Samsung-CSC $csc"; eu = true
            }
            cscZiel != null && cscZiel.startsWith("~") -> {
                text = cscZiel.substring(1); quelle = "Samsung-CSC $csc"
                eu = cscZiel.contains("Nordeuropa") || cscZiel.contains("Baltikum")
            }
            fwRegionCode == "XX" -> {
                text = "🇪🇺 Europa"; quelle = "Firmware-Region XX"; eu = true
            }
            g.istSamsung && variante.startsWith("B") -> {
                text = "🌍 Europa / International"; quelle = "Modellvariante"; eu = null
            }
            simLand.isNotBlank() -> {
                iso = simLand; text = Laender.mitFlagge(iso); quelle = "SIM-Karte (nicht Gerät!)"
            }
            else -> {
                text = "unbekannt"; quelle = "keine Daten"
            }
        }

        if (iso != null) eu = iso in Laender.EU
        val ewr = when {
            iso != null -> iso in Laender.EU || iso in Laender.EWR_ZUSATZ
            eu == true -> true
            else -> null
        }

        return Herkunft(
            landIso = iso,
            landText = text,
            quelle = quelle,
            inEu = eu,
            inEwr = ewr,
            csc = csc.ifBlank { "–" },
            cscLand = cscLandText,
            firmwareRegion = fwRegion,
            modellVariante = variante,
            simLand = if (simLand.isBlank()) "keine SIM" else Laender.mitFlagge(simLand),
            netzLand = if (netzLand.isBlank()) "kein Netz" else Laender.mitFlagge(netzLand),
            sprachLand = if (sprachLand.isBlank()) "–" else Laender.mitFlagge(sprachLand),
            zeitzone = tz
        )
    }

    private fun firmwareRegionCode(modell: String): String? {
        val kern = modell.uppercase().removePrefix("SM-").substringBefore("/")
        val inc = Build.VERSION.INCREMENTAL.uppercase()
        if (kern.isBlank() || !inc.startsWith(kern) || inc.length < kern.length + 2) return null
        return inc.substring(kern.length, kern.length + 2)
    }

    private fun modellVariante(modell: String): String {
        val m = MODELL.find(modell.uppercase()) ?: return "–"
        val suffix = m.groupValues[3]
        val bedeutung = when {
            suffix.isEmpty() -> "Basismodell"
            suffix.startsWith("B") -> "Europa / International"
            suffix.startsWith("U1") -> "USA (entsperrt)"
            suffix.startsWith("U") -> "USA"
            suffix.startsWith("W") -> "Kanada"
            suffix.startsWith("N") -> "Südkorea"
            suffix.startsWith("0") -> "China"
            suffix.startsWith("E") -> "Asien"
            suffix.startsWith("F") -> "Global / Asien"
            suffix.startsWith("M") -> "Lateinamerika"
            suffix.startsWith("J") -> "Japan"
            else -> "unbekannt"
        }
        return if (suffix.isEmpty()) bedeutung else "$suffix = $bedeutung"
    }
}
