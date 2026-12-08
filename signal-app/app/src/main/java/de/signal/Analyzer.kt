package de.signal

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaRecorder
import android.view.View
import kotlin.math.*

/** Mikrofon-Analyse: dominante Frequenz, Pegel und Spektrum. */
class Analyzer(private val onResult: (freq: Double, db: Double, spectrum: FloatArray) -> Unit) {
    @Volatile private var running = false
    private var thread: Thread? = null
    val isRunning get() = running

    @SuppressLint("MissingPermission")
    fun start() {
        if (running) return
        running = true
        thread = Thread {
            val rate = 44100; val n = 4096
            val min = AudioRecord.getMinBufferSize(rate, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT)
            val rec = AudioRecord(MediaRecorder.AudioSource.UNPROCESSED.takeIf { android.os.Build.VERSION.SDK_INT >= 24 } ?: MediaRecorder.AudioSource.MIC,
                rate, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT, max(min, n * 2))
            if (rec.state != AudioRecord.STATE_INITIALIZED) { running = false; return@Thread }
            val buf = ShortArray(n); val re = DoubleArray(n); val im = DoubleArray(n)
            rec.startRecording()
            try {
                while (running) {
                    var got = 0
                    while (got < n && running) { val r = rec.read(buf, got, n - got); if (r <= 0) break; got += r }
                    var sum = 0.0
                    for (i in 0 until n) {
                        val v = buf[i] / 32768.0; sum += v * v
                        re[i] = v * (0.5 - 0.5 * cos(2 * PI * i / (n - 1))); im[i] = 0.0
                    }
                    fft(re, im)
                    val half = n / 2
                    val mag = DoubleArray(half) { hypot(re[it], im[it]) }
                    var best = 2
                    for (i in 2 until half - 1) if (mag[i] > mag[best]) best = i
                    val a = mag[best - 1]; val b = mag[best]; val c = mag[best + 1]
                    val d = (a - c) / (2 * (a - 2 * b + c)).let { if (it == 0.0) 1.0 else it }
                    val freq = (best + d.coerceIn(-0.5, 0.5)) * rate / n
                    val db = 20 * log10(sqrt(sum / n) + 1e-9)
                    // 64 logarithmische Bänder 20 Hz – 20 kHz
                    val spec = FloatArray(64) { k ->
                        val lo = (20 * 1000.0.pow(k / 64.0) * n / rate).toInt().coerceIn(1, half - 1)
                        val hi = (20 * 1000.0.pow((k + 1) / 64.0) * n / rate).toInt().coerceIn(lo + 1, half)
                        var m = 0.0; for (i in lo until hi) m = max(m, mag[i])
                        ((20 * log10(m + 1e-9) + 20) / 70).coerceIn(0.0, 1.0).toFloat()
                    }
                    onResult(if (b > 0.5) freq else 0.0, db, spec)
                }
            } finally { rec.stop(); rec.release() }
        }.apply { start() }
    }

    fun stop() { running = false; thread?.join(500); thread = null }

    private fun fft(re: DoubleArray, im: DoubleArray) {
        val n = re.size
        var j = 0
        for (i in 1 until n) {
            var bit = n shr 1
            while (j and bit != 0) { j = j xor bit; bit = bit shr 1 }
            j = j xor bit
            if (i < j) { var t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t }
        }
        var len = 2
        while (len <= n) {
            val ang = -2 * PI / len; val wr = cos(ang); val wi = sin(ang)
            var i = 0
            while (i < n) {
                var cr = 1.0; var ci = 0.0
                for (k in 0 until len / 2) {
                    val ur = re[i + k]; val ui = im[i + k]
                    val vr = re[i + k + len / 2] * cr - im[i + k + len / 2] * ci
                    val vi = re[i + k + len / 2] * ci + im[i + k + len / 2] * cr
                    re[i + k] = ur + vr; im[i + k] = ui + vi
                    re[i + k + len / 2] = ur - vr; im[i + k + len / 2] = ui - vi
                    val nr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = nr
                }
                i += len
            }
            len = len shl 1
        }
    }

    companion object {
        private val names = arrayOf("C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "H")
        fun note(f: Double): String {
            if (f <= 0) return "–"
            val m = 69 + 12 * log2(f / 440.0)
            val r = m.roundToInt(); val cents = ((m - r) * 100).roundToInt()
            return "${names[((r % 12) + 12) % 12]}${r / 12 - 1}  ${if (cents >= 0) "+" else ""}$cents ct"
        }
    }
}

class SpectrumView(c: Context) : View(c) {
    var data = FloatArray(64)
    private val p = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.parseColor("#3C3C3C") }
    private val g = Paint().apply { color = Color.parseColor("#E4E4E4") }
    override fun onDraw(cv: Canvas) {
        cv.drawRect(0f, 0f, width.toFloat(), height.toFloat(), g)
        val w = width / data.size.toFloat()
        data.forEachIndexed { i, v -> cv.drawRect(i * w + 1, height * (1 - v), (i + 1) * w - 1, height.toFloat(), p) }
    }
}
