// Sneaking: who can see you, who can hear you, and how close they are to noticing.
import { angleGap, clamp, clear, configure, extend, flat, headingTo, num } from 'kits/core'
const SPEC = {
  settings: { sight: 9, view: 1.2, close: 1.2, notice: 1.4, calm: 0.4, hear: 6, walls: [], hides: [], alarmFor: 8, crouch: 0.55, dark: 1 },
  presets: { normal: {}, easy: { notice: 0.8, sight: 7, view: 0.9 }, hard: { notice: 3, sight: 12, view: 1.6 }, cameras: { view: 0.8, notice: 2.5, hear: 0 }, dogs: { sight: 4, hear: 12, view: 2.5 } },
  hooks: ['onSuspect', 'onSpotted', 'onHear', 'onCalm', 'onAlarm'],
}
/** watchers need x, z and heading. Each gets `alert`, from 0 to 1, and `spotted`. */
export function stealth(options) {
  const me = configure('stealth', SPEC, options)
  return extend(me, {
    watchers: [], alarm: 0, hidden: false,
    /** 0 when it can't see them at all, up to 1 when they're close and in the open. */
    seen(w, p) { const f = flat(w, p), sight = num(w.sight, num(me.sight)) * (p.crouching ? num(me.crouch, 1) : 1) * num(me.dark, 1); if (me.hides.some((h) => flat(h, p) < num(h.r, 1)) && f > num(me.close)) return 0; if (!clear(w, p, me.walls)) return 0; if (f < num(me.close)) return 1; if (f > sight || Math.abs(angleGap(num(w.heading), headingTo(w, p))) > num(w.view, num(me.view)) / 2) return 0; return 0.35 + 0.65 * (1 - f / Math.max(0.01, sight)) },
    /** A sound at a place: loud 1 is a footstep, 3 is something breaking. */
    noise(at, loud = 1) { for (const w of me.watchers) if (flat(w, at) < num(w.hear, num(me.hear)) * num(loud, 1)) { w.heard = { x: at.x, z: num(at.z) }; w.alert = Math.max(num(w.alert), 0.5); me.onHear?.(w, w.heard) } },
    raise() { me.alarm = num(me.alarmFor); me.onAlarm?.() },
    update(dt, player) {
      dt = clamp(num(dt), 0, 0.1); if (me.alarm > 0) { me.alarm -= dt; if (me.alarm <= 0) { me.alarm = 0; me.onCalm?.() } } let any = false
      for (const w of me.watchers) { w.alert = num(w.alert); const s = me.seen(w, player), was = w.alert; any ||= s > 0; w.alert = clamp(was + (s > 0 ? s * num(me.notice) * (me.alarm > 0 ? 2 : 1) : -num(me.calm)) * dt, 0, 1); if (was < 0.3 && w.alert >= 0.3) me.onSuspect?.(w); if (w.alert >= 1 && !w.spotted) { w.spotted = true; me.onSpotted?.(w); if (!me.alarm) me.raise() } if (w.alert <= 0) { w.spotted = false; w.heard = null } if (s > 0) w.lastSaw = { x: player.x, z: num(player.z) } }
      me.hidden = !any
    },
    /** The shape a watcher can see, cut off by walls, to draw. */
    cone(w, rays = 24) { const out = [{ x: w.x, y: 0.03, z: w.z }], v = num(w.view, num(me.view)), s = num(w.sight, num(me.sight)) * num(me.dark, 1); for (let i = 0; i <= clamp(rays, 2, 200); i++) { const a = num(w.heading) + (i / rays - 0.5) * v; let [lo, hi] = [0, s]; const to = (d) => ({ x: w.x - Math.sin(a) * d, z: w.z - Math.cos(a) * d }); if (!clear(w, to(s), me.walls)) for (let n = 0; n < 9; n++) { const m = (lo + hi) / 2; if (clear(w, to(m), me.walls)) lo = m; else hi = m } else lo = s; out.push({ ...to(lo), y: 0.03 }) } return out },
    draw(stage) { for (const w of me.watchers) stage.fill(me.cone(w), num(w.alert) > 0.99 ? '#e6394666' : num(w.alert) > 0.3 ? '#ffb70366' : '#ffffff44') },
  })
}
stealth.spec = SPEC
