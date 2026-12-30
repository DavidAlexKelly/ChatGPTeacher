// Hanging and swinging from a rope: grapples, vines, webs, bungees, wrecking balls.
import { clamp, configure, extend, num, steps } from 'kits/core'
const SPEC = {
  settings: { x: 0, y: 0, vx: 0, vy: 0, gravity: 18, /** How long the rope is. Left alone, it's as long as the way to what it holds. */ length: null, reach: 14, stretch: 0, pump: 9, reel: 0, reelSpeed: 5, shortest: 0.8, drag: 0.05, boost: 1.1, move: 0, floor: null, anchors: [], active: true },
  presets: { grapple: { reelSpeed: 9 }, vine: { pump: 6, boost: 1.2 }, web: { reach: 20, boost: 1.25, pump: 12 }, bungee: { stretch: 1, drag: 0.15 }, wreckingBall: { pump: 4, drag: 0.02 }, pendulum: { pump: 0, drag: 0 }, yoyo: { length: 3, reelSpeed: 14, shortest: 0.2 } },
  hooks: ['onAttach', 'onRelease', 'onLand'],
}
export function swing(options) {
  const me = configure('swing', SPEC, options), own = me.length === null ? null : num(me.length, 6, 0.05)
  extend(me, {
    rope: null,
    get angle() { return me.rope ? Math.atan2(me.x - me.rope.x, me.rope.y - me.y) : 0 },
    /** Holds on to a point. With none given, the nearest anchor within reach that's above. */
    attach(at) {
      const p = at ?? [...me.anchors].filter((a) => a.y > me.y).sort((a, b) => Math.hypot(a.x - me.x, a.y - me.y) - Math.hypot(b.x - me.x, b.y - me.y))[0]
      if (!p || Math.hypot(p.x - me.x, p.y - me.y) > num(me.reach, 14)) return false
      me.rope = p; me.length = Math.max(num(me.shortest, 0.8, 0.05), own ?? Math.hypot(p.x - me.x, p.y - me.y)); me.onAttach?.(p); return true
    },
    release() { if (!me.rope) return; me.rope = null; me.vx *= num(me.boost, 1, 0, 5); me.vy *= num(me.boost, 1, 0, 5); me.onRelease?.() },
    update(seconds) { steps(seconds, (dt) => { if (me.active) step(dt) }, 1 / 120) },
  })
  function step(dt) {
    me.vy -= num(me.gravity, 18) * dt
    const k = Math.exp(-num(me.drag, 0, 0) * dt); me.vx = clamp(me.vx * k, -80, 80); me.vy = clamp(me.vy * k, -80, 80)
    if (me.rope) {
      const a = me.angle; me.vx += Math.cos(a) * num(me.move, 0, -1, 1) * num(me.pump) * dt; me.vy += Math.sin(a) * num(me.move, 0, -1, 1) * num(me.pump) * dt
      // reel 1 pulls in, -1 lets out.
      me.length = clamp(me.length - num(me.reel, 0, -1, 1) * num(me.reelSpeed) * dt, num(me.shortest, 0.8, 0.05), Math.max(num(me.reach, 14, 1), me.length))
    } else me.vx += num(me.move, 0, -1, 1) * num(me.pump) * 0.4 * dt
    me.x += me.vx * dt; me.y += me.vy * dt
    if (me.rope) {
      const [dx, dy] = [me.x - me.rope.x, me.y - me.rope.y], far = Math.hypot(dx, dy) || 1e-6, more = far - me.length
      if (more > 0) {
        const [nx, ny] = [dx / far, dy / far]
        if (me.stretch > 0) { const pull = more * 40 / num(me.stretch, 1, 0.05, 50); me.vx -= nx * pull * dt; me.vy -= ny * pull * dt }
        else { me.x -= nx * more; me.y -= ny * more; const out = me.vx * nx + me.vy * ny; if (out > 0) { me.vx -= nx * out; me.vy -= ny * out } }
      }
    }
    if (me.floor !== null && me.y < num(me.floor)) { me.y = num(me.floor); const hit = -me.vy; me.vy = 0; me.vx *= Math.exp(-6 * dt); if (hit > 1) me.onLand?.(hit) }
  }
  return me
}
swing.spec = SPEC
