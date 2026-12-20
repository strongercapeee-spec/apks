package de.fernbedienung

import android.app.AlertDialog
import android.app.Application
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.os.Build
import java.io.File

/** Speichert Abstürze, damit sie beim nächsten Start angezeigt werden können. */
class App : Application() {
    override fun onCreate() {
        super.onCreate()
        val standard = Thread.getDefaultUncaughtExceptionHandler()
        Thread.setDefaultUncaughtExceptionHandler { t, e ->
            try {
                val info = "Gerät: ${Build.MANUFACTURER} ${Build.MODEL}, Android ${Build.VERSION.RELEASE} (API ${Build.VERSION.SDK_INT})\n" +
                        "App: $packageName\n\n" + e.stackTraceToString()
                datei(this).writeText(info)
            } catch (_: Throwable) {
            }
            standard?.uncaughtException(t, e)
        }
    }

    companion object {
        private fun datei(c: Context) = File(c.filesDir, "absturz.txt")

        /** Zeigt den letzten Absturz an (falls vorhanden) und löscht ihn danach. */
        fun zeigeAbsturz(c: android.app.Activity) {
            val f = datei(c)
            if (!f.exists()) return
            val text = try { f.readText() } catch (_: Throwable) { "" }
            f.delete()
            if (text.isBlank()) return
            AlertDialog.Builder(c)
                .setTitle("App ist beim letzten Mal abgestürzt")
                .setMessage(text.take(4000))
                .setPositiveButton("Fehler kopieren") { _, _ ->
                    val cm = c.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                    cm.setPrimaryClip(ClipData.newPlainText("Absturz", text))
                }
                .setNegativeButton("OK", null)
                .show()
        }
    }
}
