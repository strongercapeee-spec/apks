package de.animlauncher

import android.animation.Animator
import android.animation.AnimatorListenerAdapter
import android.animation.ValueAnimator
import android.content.Context
import android.view.View
import android.view.ViewGroup
import android.view.ViewPropertyAnimator
import android.view.animation.AccelerateDecelerateInterpolator
import android.view.animation.BounceInterpolator
import android.view.animation.DecelerateInterpolator
import android.view.animation.LinearInterpolator
import android.view.animation.OvershootInterpolator
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.sin

enum class Preset(
    val id: String,
    val titel: String,
    val emoji: String,
    val info: String,
    val oeffnenAnim: Int
) {
    LEBENDIG("lebendig", "Lebendig", "🌱", "Federt mit Schwung auf", R.anim.oe_lebendig),
    WOBBLY("wobbly", "Wobbly", "🍮", "Wackelt nach wie Wackelpudding", R.anim.oe_wobbly),
    JELLY("jelly", "Jelly", "🫧", "Quetscht und dehnt sich", R.anim.oe_jelly),
    BOUNCE("bounce", "Bounce", "🏀", "Fällt rein und hüpft", R.anim.oe_bounce),
    ZOOM("zoom", "Zoom", "🔍", "Zoomt schnell aus der Mitte", R.anim.oe_zoom),
    SLIDE("slide", "Slide", "⬆️", "Gleitet von unten rein", R.anim.oe_slide),
    KREISEL("kreisel", "Kreisel", "🌀", "Dreht sich hinein", R.anim.oe_kreisel),
    SANFT("sanft", "Sanft", "☁️", "Blendet weich ein", R.anim.oe_fade);

    companion object {
        fun von(id: String?) = values().firstOrNull { it.id == id } ?: LEBENDIG
    }
}

/** Gespeicherte Einstellungen. */
class Prefs(ctx: Context) {
    private val sp = ctx.getSharedPreferences("animationen", Context.MODE_PRIVATE)
    var oeffnen: Preset
        get() = Preset.von(sp.getString("oeffnen", null))
        set(v) = sp.edit().putString("oeffnen", v.id).apply()
    var schliessen: Preset
        get() = Preset.von(sp.getString("schliessen", Preset.WOBBLY.id))
        set(v) = sp.edit().putString("schliessen", v.id).apply()
    /** Faktor für die Dauer: 0.5 = doppelt so schnell, 2.0 = halb so schnell. */
    var tempo: Float
        get() = sp.getFloat("tempo", 1f)
        set(v) = sp.edit().putFloat("tempo", v).apply()
}

object Anim {

    private fun d(ms: Long, tempo: Float) = (ms * tempo).toLong().coerceAtLeast(1)

    /** Frischer Animator ohne Reste (Verzögerung/Interpolator) von vorher. */
    private fun a(v: View): ViewPropertyAnimator =
        v.animate().setStartDelay(0).setInterpolator(DecelerateInterpolator())

    fun zuruecksetzen(v: View) {
        v.animate().cancel()
        v.scaleX = 1f; v.scaleY = 1f
        v.rotation = 0f; v.alpha = 1f
        v.translationX = 0f; v.translationY = 0f
    }

    /** Gedämpftes Wackeln (wie ein Wackelpudding). */
    fun wackeln(v: View, amplitude: Float, dauer: Long, schwingungen: Float = 3f, verzoegerung: Long = 0) {
        ValueAnimator.ofFloat(0f, 1f).apply {
            duration = dauer
            startDelay = verzoegerung
            interpolator = LinearInterpolator()
            addUpdateListener {
                val t = it.animatedValue as Float
                v.rotation = (amplitude * sin(t * 2 * PI * schwingungen) * (1 - t)).toFloat()
            }
            addListener(object : AnimatorListenerAdapter() {
                override fun onAnimationEnd(animation: Animator) {
                    v.rotation = 0f
                }
            })
            start()
        }
    }

    /** Kurze Animation des angetippten Icons, bevor die App startet. */
    fun iconTippen(v: View, p: Preset, tempo: Float) {
        zuruecksetzen(v)
        when (p) {
            Preset.LEBENDIG, Preset.JELLY ->
                a(v).scaleX(1.25f).scaleY(0.8f).setDuration(d(90, tempo)).withEndAction {
                    a(v).scaleX(1f).scaleY(1f).setInterpolator(OvershootInterpolator(3f))
                        .setDuration(d(280, tempo)).start()
                }.start()

            Preset.WOBBLY -> wackeln(v, 16f, d(500, tempo))

            Preset.KREISEL ->
                a(v).rotation(360f).setInterpolator(AccelerateDecelerateInterpolator())
                    .setDuration(d(350, tempo)).withEndAction { v.rotation = 0f }.start()

            Preset.BOUNCE ->
                a(v).translationY(-v.height * 0.35f).setDuration(d(120, tempo)).withEndAction {
                    a(v).translationY(0f).setInterpolator(BounceInterpolator())
                        .setDuration(d(400, tempo)).start()
                }.start()

            else ->
                a(v).scaleX(0.85f).scaleY(0.85f).setDuration(d(80, tempo)).withEndAction {
                    a(v).scaleX(1f).scaleY(1f).setDuration(d(160, tempo)).start()
                }.start()
        }
    }

    /** Animation, wenn man zum Startbildschirm zurückkehrt (= App schließen). */
    fun homeRein(c: ViewGroup, p: Preset, tempo: Float) {
        val kinder = (0 until c.childCount).map { c.getChildAt(it) }
        zuruecksetzen(c)
        kinder.forEach { zuruecksetzen(it) }
        val h = c.height.toFloat().coerceAtLeast(400f)

        when (p) {
            Preset.LEBENDIG -> kinder.forEachIndexed { i, v ->
                v.scaleX = 0.3f; v.scaleY = 0.3f; v.alpha = 0f
                a(v).scaleX(1f).scaleY(1f).alpha(1f)
                    .setStartDelay(d(i * 22L, tempo)).setDuration(d(480, tempo))
                    .setInterpolator(OvershootInterpolator(2.5f)).start()
            }

            Preset.WOBBLY -> kinder.forEachIndexed { i, v ->
                v.alpha = 0f; v.scaleX = 0.85f; v.scaleY = 0.85f
                val verz = d(i * 18L, tempo)
                a(v).alpha(1f).scaleX(1f).scaleY(1f)
                    .setStartDelay(verz).setDuration(d(220, tempo)).start()
                wackeln(v, 14f, d(800, tempo), 3.5f, verz)
            }

            Preset.JELLY -> {
                c.alpha = 0f
                a(c).alpha(1f).setDuration(d(150, tempo)).start()
                ValueAnimator.ofFloat(0f, 1f).apply {
                    duration = d(750, tempo)
                    interpolator = LinearInterpolator()
                    addUpdateListener {
                        val t = it.animatedValue as Float
                        val w = (cos(t * 3 * PI) * (1 - t)).toFloat()
                        c.scaleX = 1 - 0.3f * w
                        c.scaleY = 1 + 0.25f * w
                    }
                    addListener(object : AnimatorListenerAdapter() {
                        override fun onAnimationEnd(animation: Animator) {
                            c.scaleX = 1f; c.scaleY = 1f
                        }
                    })
                    start()
                }
            }

            Preset.BOUNCE -> kinder.forEachIndexed { i, v ->
                v.translationY = -h
                a(v).translationY(0f).setStartDelay(d(i * 25L, tempo))
                    .setDuration(d(750, tempo)).setInterpolator(BounceInterpolator()).start()
            }

            Preset.ZOOM -> {
                c.scaleX = 1.3f; c.scaleY = 1.3f; c.alpha = 0f
                a(c).scaleX(1f).scaleY(1f).alpha(1f).setDuration(d(340, tempo))
                    .setInterpolator(DecelerateInterpolator(2f)).start()
            }

            Preset.SLIDE -> kinder.forEachIndexed { i, v ->
                v.translationY = h * 0.4f; v.alpha = 0f
                a(v).translationY(0f).alpha(1f).setStartDelay(d(i * 15L, tempo))
                    .setDuration(d(420, tempo)).setInterpolator(DecelerateInterpolator(2.5f)).start()
            }

            Preset.KREISEL -> kinder.forEachIndexed { i, v ->
                v.rotation = -180f; v.scaleX = 0f; v.scaleY = 0f
                a(v).rotation(0f).scaleX(1f).scaleY(1f).setStartDelay(d(i * 15L, tempo))
                    .setDuration(d(480, tempo)).setInterpolator(DecelerateInterpolator(2f)).start()
            }

            Preset.SANFT -> {
                c.alpha = 0f
                a(c).alpha(1f).setDuration(d(320, tempo)).start()
            }
        }
    }
}
