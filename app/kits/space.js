// Drifting in space: thrust, gravity from planets, orbits, landing, docking.
import { angleGap, clamp, configure, ease, extend, num, steps } from 'kits/core'
const SPEC = {
  settings: {
    /** 'top' uses x and z, 'side' uses x and y with y up. */
    view: 'top', x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, heading: 0,
    thrust: 0, steer: 0, brake: 0, power: 9, turn: 3.2, topSpeed: 18, drag: 0, gravity: 0, fuel: Infinity, burn: 1, radius: 0.7,
    /** Each { x, y or z, r, pull }. pull is the gravity at its surface. */
    planets: [], /** For 'side': flat places to land, { x, y, w }, with y the top. */ pads: [], wrap: null, softLanding: 3, straight: 0.35, active: true,
  },
  presets: {
    rocks: { drag: 0.15 }, lander: { view: 'side', gravity: 2.5, power: 7, turn: 2, fuel: 30, topSpeed: 40 }, orbiter: { power: 4, topSpeed: 60 }, fighter: { drag: 1.2, power: 26, turn: 4.5 }, tug: { power: 3, turn: 1.4, drag: 0.1, radius: 1.5 },
  },
  hooks: ['onLand', 'onCrash', 'onEmpty', 'beforeMove'],
  parts: { /** Any other pull on it: { x, y or z } each second. */ pull: () => null },
}
export function space(options) {
  const me = configure('space', SPEC, options)
  const b = me.view === 'side' ? 'y' : 'z', vb = `v${b}`, sign = b === 'y' ? 1 : -1
  let empty = false
  const pullOf = (at) => {
    let [px, pb] = [0, b === 'y' ? -num(me.gravity) : 0]
    for (const p of me.planets) { const [dx, db] = [p.x - at.x, num(p[b]) - at[b]], far = Math.max(num(p.r, 1, 0.1), Math.hypot(dx, db)), g = num(p.pull, 5) * (num(p.r, 1, 0.1) / far) ** 2; px += dx / far * g; pb += db / far * g }
    const more = me.parts.pull(at, me) ?? {}
    return [px + num(more.x), pb + num(more[b])]
  }
  const nose = () => [-Math.sin(me.heading), sign * Math.cos(me.heading)]
  extend(me, {
    landed: null,
    get speed() { return Math.hypot(me.vx, me[vb]) },
    /** The speed needed to go round a planet in a circle from here, already pointed the right way. */
    orbit(p) { const [dx, db] = [me.x - p.x, me[b] - num(p[b])], far = Math.max(0.1, Math.hypot(dx, db)), v = Math.sqrt(num(p.pull, 5) * num(p.r, 1, 0.1) ** 2 / far); me.vx = -db / far * v; me[vb] = dx / far * v },
    /** Where it will drift to, as a list of places, to draw a dotted line. */
    ahead(seconds = 6, every = 0.2) { const g = { x: me.x, [b]: me[b], vx: me.vx, [vb]: me[vb] }, out = []; const n = clamp(Math.round(num(seconds) / Math.max(0.02, every)), 0, 300); for (let i = 0; i < n; i++) { for (let j = 0; j < 4; j++) { const [px, pb] = pullOf(g), dt = every / 4; g.vx += px * dt; g[vb] += pb * dt; g.x += g.vx * dt; g[b] += g[vb] * dt } if (me.planets.some((p) => Math.hypot(p.x - g.x, num(p[b]) - g[b]) < num(p.r))) break; out.push({ x: g.x, y: b === 'y' ? g.y : 0, z: b === 'z' ? g.z : 0 }) } return out },
    push(x = 0, o = 0) { me.vx += num(x); me[vb] += num(o); me.landed = null },
    update(seconds) { steps(seconds, (dt) => { if (me.active) { me.beforeMove?.(dt, me); step(dt) } }) },
  })
  function step(dt) {
    const go = num(me.thrust, 0, -1, 1), full = me.fuel > 0
    if (me.landed) { const p = me.landed; if (go > 0 && full) me.landed = null; else { me.vx = me[vb] = 0; if (p.vx || p[vb]) { me.x += num(p.vx) * dt; me[b] += num(p[vb]) * dt } return } }
    me.heading -= num(me.steer, 0, -1, 1) * num(me.turn) * dt
    const [nx, nb] = nose(), [px, pb] = pullOf(me)
    if (go && full) { me.vx += nx * num(me.power) * go * dt; me[vb] += nb * num(me.power) * go * dt; me.fuel -= Math.abs(go) * num(me.burn) * dt }
    if (me.fuel <= 0 && !empty) { empty = true; me.onEmpty?.() } else if (me.fuel > 0) empty = false
    me.vx += px * dt; me[vb] += pb * dt
    const slow = Math.exp(-(num(me.drag, 0, 0) + num(me.brake, 0, 0, 1) * 2) * dt); me.vx *= slow; me[vb] *= slow
    const s = me.speed, top = num(me.topSpeed, 18, 0, 500); if (s > top) { me.vx *= top / s; me[vb] *= top / s }
    me.x += me.vx * dt; me[b] += me[vb] * dt
    if (me.wrap) { const [w, h] = [num(me.wrap.w, 40, 1) / 2, num(me.wrap.h, 24, 1) / 2]; if (Math.abs(me.x) > w) me.x = -Math.sign(me.x) * w; if (Math.abs(me[b]) > h) me[b] = -Math.sign(me[b]) * h }
    for (const p of me.planets) {
      const [dx, db] = [me.x - p.x, me[b] - num(p[b])], far = Math.hypot(dx, db) || 1, r = num(p.r) + num(me.radius)
      if (far >= r) continue
      const [ux, ub] = [dx / far, db / far], into = -(me.vx * ux + me[vb] * ub), up = b === 'y' ? Math.atan2(-ux, ub) : Math.atan2(-ux, -ub)
      me.x = p.x + ux * r; me[b] = num(p[b]) + ub * r
      land(p, into, up)
    }
    for (const p of me.pads) if (b === 'y' && me.vy <= 0 && Math.abs(me.x - p.x) < num(p.w, 4) / 2 && me.y - num(me.radius) <= p.y && me.y > p.y - 1) { me.y = p.y + num(me.radius); land(p, -me.vy, 0) }
  }
  function land(p, speed, up) {
    const ok = speed <= num(me.softLanding) && Math.abs(angleGap(me.heading, up)) <= num(me.straight)
    if (ok) { me.landed = p; me.heading += angleGap(me.heading, up) * ease(20, 0.1); me.vx = me[vb] = 0; me.onLand?.(p, speed) } else { me.onCrash?.(p, speed); me.vx *= -0.4; me[vb] *= -0.4 }
  }
  return me
}
space.spec = SPEC
