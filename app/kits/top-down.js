// Walking about, seen from above: freely, in 8 or 4 directions, or a square at a time.
import { angleGap, approach, clamp, configure, ease, extend, num, pushOut, steps } from 'kits/core'
const SPEC = {
  settings: {
    x: 0, z: 0, heading: 0, move: { x: 0, y: 0 }, aim: null, dash: false,
    /** free, 8way, 4way, grid (a square at a time), or tank (y goes, x turns). */
    style: 'free', speed: 5, runUp: 50, turn: 14, dashSpeed: 0, dashTime: 0.18, dashWait: 0.6, cell: 1, stepTime: 0.16, radius: 0.4, walls: [], limits: null, active: true,
  },
  presets: { explorer: {}, retro: { style: '4way', runUp: 1e6 }, grid: { style: 'grid' }, twinStick: { speed: 7, dashSpeed: 20 }, tank: { style: 'tank', speed: 3, turn: 2.5 }, skater: { runUp: 8, speed: 9 }, snail: { speed: 1, runUp: 5 } },
  hooks: ['onStep', 'onBump', 'onDash', 'beforeMove'],
  parts: { /** With `grid`: may it go to this square? */ free: (me, x, z) => !pushOut({ x, z }, num(me.cell, 1, 0.01) * 0.3, me.walls) },
}
export function topDown(options) {
  const me = configure('top-down', SPEC, options)
  let going = null, dashing = 0, wait = 0
  extend(me, {
    vx: 0, vz: 0, speedNow: 0, moving: false,
    push(x = 0, z = 0) { me.vx += num(x); me.vz += num(z) },
    moveTo(x, z) { extend(me, { x, z, vx: 0, vz: 0 }); going = null },
    update(seconds) { steps(seconds, (dt) => { if (me.active) { me.beforeMove?.(dt, me); step(dt) } }) },
  })
  function step(dt) {
    let [x, z] = [num(me.move?.x, 0, -1, 1), -num(me.move?.y, 0, -1, 1)]
    if (me.style === 'grid') {
      if (!going && (Math.abs(x) > 0.4 || Math.abs(z) > 0.4)) {
        const c = num(me.cell, 1, 0.01), [sx, sz] = Math.abs(x) >= Math.abs(z) ? [Math.sign(x), 0] : [0, Math.sign(z)]
        me.heading = Math.atan2(-sx, -sz)
        const to = { x: me.x + sx * c, z: me.z + sz * c }
        const inside = !me.limits || (to.x >= me.limits.x[0] && to.x <= me.limits.x[1] && to.z >= me.limits.z[0] && to.z <= me.limits.z[1])
        if (inside && me.parts.free(me, to.x, to.z)) going = { from: { x: me.x, z: me.z }, to, t: 0 }
        else if (wait <= 0) { wait = 0.3; me.onBump?.(to) }
      }
      wait -= dt
      if (going) { going.t = Math.min(1, going.t + dt / num(me.stepTime, 0.16, 0.01, 5)); me.x = going.from.x + (going.to.x - going.from.x) * going.t; me.z = going.from.z + (going.to.z - going.from.z) * going.t; if (going.t >= 1) { going = null; me.onStep?.(me.x, me.z) } }
      me.moving = !!going; me.speedNow = going ? num(me.cell) / num(me.stepTime, 0.16, 0.01) : 0
      return
    }
    if (me.style === 'tank') { me.heading -= x * num(me.turn) * dt; const g = -z; x = -Math.sin(me.heading) * g; z = -Math.cos(me.heading) * g }
    else if (me.style === '4way') { if (Math.abs(x) >= Math.abs(z)) { x = Math.sign(x) * Number(Math.abs(x) > 0.2); z = 0 } else { z = Math.sign(z) * Number(Math.abs(z) > 0.2); x = 0 } }
    else if (me.style === '8way' && (x || z)) { const a = Math.round(Math.atan2(z, x) / (Math.PI / 4)) * Math.PI / 4; x = Math.cos(a); z = Math.sin(a) }
    const far = Math.hypot(x, z); if (far > 1) { x /= far; z /= far }
    dashing -= dt; wait -= dt
    if (me.dash && wait <= 0 && me.dashSpeed > 0) { const d = far > 0.1 ? [x / Math.min(1, far), z / Math.min(1, far)] : [-Math.sin(me.heading), -Math.cos(me.heading)]; me.vx = d[0] * num(me.dashSpeed); me.vz = d[1] * num(me.dashSpeed); dashing = num(me.dashTime, 0.18, 0.02, 3); wait = num(me.dashWait, 0.6, 0.05) + dashing; me.onDash?.() }
    if (dashing <= 0) { me.vx = approach(me.vx, x * num(me.speed), num(me.runUp, 50, 0) * dt); me.vz = approach(me.vz, z * num(me.speed), num(me.runUp, 50, 0) * dt) }
    if (me.style !== 'tank') { const to = me.aim ? Math.atan2(me.x - me.aim.x, me.z - me.aim.z) : far > 0.1 ? Math.atan2(-x, -z) : me.heading; me.heading += angleGap(me.heading, to) * ease(num(me.turn, 14), dt) }
    me.x += clamp(me.vx, -200, 200) * dt; me.z += clamp(me.vz, -200, 200) * dt
    const hit = pushOut(me, num(me.radius, 0.4, 0.02, 20), me.walls)
    if (hit) { const into = me.vx * hit.x + me.vz * hit.z; if (into < 0) { me.vx -= hit.x * into; me.vz -= hit.z * into; if (into < -2) me.onBump?.(hit.wall) } }
    if (me.limits) { me.x = clamp(me.x, ...me.limits.x); me.z = clamp(me.z, ...me.limits.z) }
    me.speedNow = Math.hypot(me.vx, me.vz); me.moving = me.speedNow > 0.1
  }
  return me
}
topDown.spec = SPEC
