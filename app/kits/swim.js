// Moving in water: fish, divers, submarines, ducks. The surface is at y = `surface`.
import { angleGap, clamp, configure, ease, extend, heightAt, num, pushOut, steps } from 'kits/core'
const SPEC = {
  settings: {
    /** 'side' uses x and y. '3d' uses x, y and z, with `view` for the way the camera looks. */
    view: 'side', x: 0, y: -3, z: 0, heading: 0, facing: 0, move: { x: 0, y: 0 }, rise: 0, dash: false,
    speed: 5, power: 12, drag: 1.6, float: 0, turn: 6, dashSpeed: 12, dashWait: 1, surface: 0, bed: -30, gravity: 18, air: Infinity, breath: 1, refill: 8, radius: 0.5, walls: [], current: { x: 0, y: 0, z: 0 }, active: true,
  },
  presets: { fish: {}, diver: { speed: 3, power: 7, float: 0.3, air: 30 }, submarine: { speed: 6, power: 3, drag: 0.5, turn: 1.2, radius: 1.5 }, jellyfish: { speed: 2, power: 3, drag: 1.2, float: -0.6, dashSpeed: 5, dashWait: 0.5 }, duck: { float: 7, speed: 4 }, dolphin: { speed: 11, power: 26, dashSpeed: 18, drag: 1.2 }, turtle: { speed: 2.5, power: 5, turn: 2.5 } },
  hooks: ['onSplash', 'onBreathe', 'onDrown', 'onBump', 'onDash'],
  parts: { /** How the water moves here: { x, y, z }. */ current: (me) => me.current },
}
export function swim(options) {
  const me = configure('swim', SPEC, options)
  let wait = 0, full = me.air, gone = false
  extend(me, {
    vx: 0, vy: 0, vz: 0, pitch: 0, wet: num(me.y) < num(me.surface), speedNow: 0,
    get depth() { return num(me.surface) - me.y },
    push(x = 0, y = 0, z = 0) { me.vx += num(x); me.vy += num(y); me.vz += num(z) },
    update(seconds) { steps(seconds, (dt) => { if (me.active) step(dt) }) },
  })
  function step(dt) {
    const s = num(me.surface), mx = num(me.move?.x, 0, -1, 1), my = num(me.move?.y, 0, -1, 1), p = num(me.power)
    let [wx, wy, wz] = [mx, my, 0]
    if (me.view === '3d') { const [sn, c] = [Math.sin(num(me.facing)), Math.cos(num(me.facing))]; wx = mx * c - my * sn; wz = -mx * sn - my * c; wy = num(me.rise, 0, -1, 1) }
    wait -= dt
    if (me.wet) {
      const w = me.parts.current(me) ?? {}, k = Math.exp(-num(me.drag, 0, 0) * dt), top = num(me.speed, 5, 0, 200)
      if (me.dash && wait <= 0 && me.dashSpeed > 0) { const far = Math.hypot(wx, wy, wz), d = far > 0.1 ? [wx / far, wy / far, wz / far] : [-Math.sin(me.heading), 0, me.view === '3d' ? -Math.cos(me.heading) : 0]; me.push(...d.map((v) => v * num(me.dashSpeed))); wait = num(me.dashWait, 1, 0.05); me.onDash?.() }
      const add = (v, want) => (Math.abs(v) < top || Math.sign(want) !== Math.sign(v) ? v + want * p * dt : v)
      me.vx = add(me.vx, wx) * k + num(w.x) * num(me.drag) * dt; me.vy = add(me.vy, wy) * k + (num(me.float) + num(w.y) * num(me.drag)) * dt; me.vz = add(me.vz, wz) * k + num(w.z) * num(me.drag) * dt
    } else me.vy -= num(me.gravity) * dt
    for (const v of ['vx', 'vy', 'vz']) me[v] = clamp(me[v], -80, 80)
    me.x += me.vx * dt; me.y += me.vy * dt; me.z += me.vz * dt
    const wet = me.y < s
    if (wet !== me.wet) {
      // Things that float bob instead of leaping out.
      if (!wet && me.float > 0 && me.vy < 4) { me.y = s; me.vy = Math.min(0, me.vy); } else { me.wet = wet; if (Math.abs(me.vy) > 2) me.onSplash?.(Math.abs(me.vy), wet) }
    }
    const bed = heightAt(me.bed, me.x, me.z); if (me.y < bed) { me.y = bed; me.vy = Math.max(0, me.vy) }
    const hit = pushOut(me, num(me.radius, 0.5, 0.02), me.walls, me.view === '3d' ? 'z' : 'y')
    if (hit) { const b = me.view === '3d' ? 'z' : 'y', vb = `v${b}`, into = me.vx * hit.x + me[vb] * hit[b]; if (into < 0) { me.vx -= hit.x * into; me[vb] -= hit[b] * into; if (into < -2) me.onBump?.(hit.wall) } }
    me.speedNow = Math.hypot(me.vx, me.vy, me.vz)
    const face = me.view === '3d' ? (Math.hypot(wx, wz) > 0.1 ? Math.atan2(-wx, -wz) : me.heading) : Math.abs(wx) > 0.1 ? (wx > 0 ? -Math.PI / 2 : Math.PI / 2) : me.heading
    me.heading += angleGap(me.heading, face) * ease(num(me.turn), dt); me.pitch += (clamp(Math.atan2(me.vy, Math.hypot(me.vx, me.vz) + 0.5), -1, 1) - me.pitch) * ease(5, dt)
    if (full !== Infinity) { if (me.y > s - 0.6) { if (me.air < full) { me.air = Math.min(num(full), num(me.air) + num(me.refill) * dt); if (me.air >= full) me.onBreathe?.() } gone = false } else { me.air = Math.max(0, num(me.air) - num(me.breath) * dt); if (me.air <= 0 && !gone) { gone = true; me.onDrown?.() } } }
  }
  return me
}
swim.spec = SPEC
