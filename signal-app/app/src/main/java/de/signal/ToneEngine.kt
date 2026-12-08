package de.signal

import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioTrack
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.floor
import kotlin.math.pow
import kotlin.math.sin

/** Kontinuierlicher Signalgenerator über den Lautsprecher (Echtzeit, ohne Knacksen). */
class ToneEngine {
    enum class Wave(val label: String) { SINE("Sinus"), SQUARE("Rechteck"), TRIANGLE("Dreieck"), SAW("Sägezahn"), NOISE("Rauschen") }

    @Volatile var frequency = 440.0
    @Volatile var frequencyRight = 440.0
    @Volatile var binaural = false
    @Volatile var volume = 0.5
    @Volatile var wave = Wave.SINE
    @Volatile var pulseMs = 0          // 0 = Dauerton, sonst an/aus-Intervall
    @Volatile var sweep = false
    @Volatile var sweepFrom = 100.0
    @Volatile var sweepTo = 10000.0
    @Volatile var sweepSeconds = 5.0
    @Volatile var onSweep: ((Double) -> Unit)? = null

    @Volatile private var running = false
    private var thread: Thread? = null
    val isRunning get() = running

    fun start() {
        if (running) return
        running = true
        thread = Thread { loop() }.apply { priority = Thread.MAX_PRIORITY; start() }
    }

    fun stop() {
        running = false
        thread?.join(500)
        thread = null
    }

    private fun sample(w: Wave, phase: Double): Double {
        val p = phase - floor(phase)
        return when (w) {
            Wave.SINE -> sin(2 * PI * p)
            Wave.SQUARE -> if (p < 0.5) 1.0 else -1.0
            Wave.TRIANGLE -> 4 * abs(p - 0.5) - 1
            Wave.SAW -> 2 * p - 1
            Wave.NOISE -> Math.random() * 2 - 1
        }
    }

    private fun loop() {
        val rate = AudioTrack.getNativeOutputSampleRate(AudioTrack.MODE_STREAM).coerceAtLeast(44100)
        val minBuf = AudioTrack.getMinBufferSize(rate, AudioFormat.CHANNEL_OUT_STEREO, AudioFormat.ENCODING_PCM_16BIT)
        val track = AudioTrack.Builder()
            .setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA)
                .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).build())
            .setAudioFormat(AudioFormat.Builder().setSampleRate(rate)
                .setEncoding(AudioFormat.ENCODING_PCM_16BIT).setChannelMask(AudioFormat.CHANNEL_OUT_STEREO).build())
            .setBufferSizeInBytes(minBuf * 2)
            .setTransferMode(AudioTrack.MODE_STREAM)
            .build()
        val frames = 512
        val buf = ShortArray(frames * 2)
        var phL = 0.0
        var phR = 0.0
        var gain = 0.0
        var t = 0L
        var sweepT = 0.0
        track.play()
        try {
            while (running) {
                val w = wave
                for (i in 0 until frames) {
                    var fL = frequency
                    var fR = if (binaural) frequencyRight else fL
                    if (sweep) {
                        val k = (sweepT / sweepSeconds).coerceIn(0.0, 1.0)
                        // logarithmischer Sweep
                        fL = sweepFrom * (sweepTo / sweepFrom).pow(k)
                        fR = fL
                        sweepT += 1.0 / rate
                        if (sweepT >= sweepSeconds) sweepT = 0.0
                    }
                    val on = pulseMs <= 0 || ((t * 1000 / rate) / pulseMs) % 2 == 0L
                    val target = if (on) volume else 0.0
                    gain += (target - gain) * 0.002   // weiches Ein-/Ausblenden
                    phL += fL / rate; if (phL > 1e6) phL -= floor(phL)
                    phR += fR / rate; if (phR > 1e6) phR -= floor(phR)
                    buf[i * 2] = (sample(w, phL) * gain * 32000).toInt().toShort()
                    buf[i * 2 + 1] = (sample(w, phR) * gain * 32000).toInt().toShort()
                    t++
                }
                if (sweep) onSweep?.invoke(sweepFrom * (sweepTo / sweepFrom).pow((sweepT / sweepSeconds).coerceIn(0.0, 1.0)))
                track.write(buf, 0, buf.size)
            }
        } finally {
            track.stop(); track.release()
        }
    }

    companion object {
        /** Spielt eine Folge (Frequenz Hz, Dauer ms) einmal ab – blockierend. 0 Hz = Pause. */
        fun playSequence(seq: List<Pair<Double, Int>>, volume: Double, dual: List<Pair<Double, Double>>? = null, stop: () -> Boolean = { false }) {
            val rate = 44100
            val total = seq.sumOf { it.second } * rate / 1000
            val data = ShortArray(total + 1)
            var idx = 0
            seq.forEachIndexed { n, (f, ms) ->
                val len = ms * rate / 1000
                val f2 = dual?.getOrNull(n)
                for (i in 0 until len) {
                    val env = minOf(1.0, i / 200.0, (len - i) / 200.0)
                    val v = when {
                        f2 != null && f2.first > 0 -> (sin(2 * PI * f2.first * i / rate) + sin(2 * PI * f2.second * i / rate)) / 2
                        f > 0 -> sin(2 * PI * f * i / rate)
                        else -> 0.0
                    }
                    if (idx < data.size) data[idx++] = (v * env * volume * 32000).toInt().toShort()
                }
            }
            if (idx == 0 || stop()) return
            val track = AudioTrack.Builder()
                .setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).build())
                .setAudioFormat(AudioFormat.Builder().setSampleRate(rate)
                    .setEncoding(AudioFormat.ENCODING_PCM_16BIT).setChannelMask(AudioFormat.CHANNEL_OUT_MONO).build())
                .setBufferSizeInBytes(idx * 2)
                .setTransferMode(AudioTrack.MODE_STATIC)
                .build()
            track.write(data, 0, idx)
            track.play()
            val dur = idx * 1000L / rate
            var waited = 0L
            while (waited < dur + 100 && !stop()) { Thread.sleep(20); waited += 20 }
            track.stop(); track.release()
        }
    }
}
