// Flying in air: planes, helicopters, drones, dragons, gliders, balloons.
import { ahead, approach, clamp, configure, ease, extend, heightAt, lerp, num, pushOut, steps } from 'kits/core'
const SPEC = {
  settings: {
    x: 0, y: 10, z: 0, heading: 0,
    /** What the game sets, -1 to 1. steer 1 is right, climb 1 is up. */
    gas: 0, steer: 0, climb: 0, strafe: 0, flap: false,
    /** wings: needs speed to stay up. hover: stays where it's left. float: only drifts up and down. */
    style: 'wings', topSpeed: 35, slowest: 12, power: 10, turn: 1.1, climbRate: 14, steepest: 0.9, bank: 0.9, settle: 3, drag: 0.4, gravity: 12, glide: 0.12, flapPower: 7,
    ceiling: 200, ground: 0, walls: [], radius: 1.2, tall: 1.5, wind: { x: 0, y: 0, z: 0 }, crashSpeed: 9, active: true,
  },
  presets: {
    plane: {}, jet: { topSpeed: 80, slowest: 25, power: 26, turn: 0.9, climbRate: 26 }, glider: { power: 0, topSpeed: 28, slowest: 7, glide: 0.06, turn: 1.3, bank: 0.7 }, paper: { power: 0, topSpeed: 12, slowest: 3, glide: 0.1, gravity: 5, turn: 2 },
    dragon: { topSpeed: 26, slowest: 0, style: 'hover', bank: 0.6, turn: 1.8, climbRate: 10, settle: 2 }, bird: { slowest: 0, topSpeed: 14, style: 'flap', gravity: 14, turn: 2.6, settle: 4 },
    helicopter: { style: 'hover', topSpeed: 20, turn: 1.6, climbRate: 8, bank: 0.35, settle: 1.6 }, drone: { style: 'hover', topSpeed: 14, turn: 2.6, climbRate: 7, bank: 0.3, settle: 5 }, ufo: { style: 'hover', topSpeed: 24, turn: 3, climbRate: 14, bank: 0.2, settle: 7 },
    balloon: { style: 'float', topSpeed: 3, climbRate: 4, settle: 0.6, bank: 0 }, jetpack: { style: 'flap', gravity: 16, topSpeed: 9, turn: 3, settle: 5, flapPower: 5 },
  },
  hooks: ['onLand', 'onCrash', 'onStall', 'beforeMove'],
  parts: { wind: (me) => me.wind },
}
export function flight(options) {
  const me = configure('flight', SPEC, options)
  let stalled = false
  extend(me, {
    vx: 0, vy: 0, vz: 0, speed: num(me.slowest), pitch: 0, roll: 0, onGround: false,
    /** How far below it the ground is. */
    get height() { return me.y - heightAt(me.ground, me.x, me.z) },
    push(x = 0, y = 0, z = 0) { me.vx += num(x); me.vy += num(y); me.vz += num(z) },
    update(seconds) { steps(seconds, (dt) => { if (me.active) { me.beforeMove?.(dt, me); step(dt) } }) },
  })
  function step(dt) {
    const steer = num(me.steer, 0, -1, 1), up = num(me.climb, 0, -1, 1), gas = num(me.gas, 0, -1, 1), top = num(me.topSpeed, 35, 0, 300)
    me.heading -= steer * num(me.turn) * dt
    const f = ahead(me.heading), side = { x: -f.z, z: f.x }, k = ease(num(me.settle, 3), dt)
    if (me.style === 'wings') {
      const low = num(me.slowest, 0, 0)
      me.speed = clamp(me.speed + (gas * num(me.power) - Math.sin(me.pitch) * num(me.gravity) * 0.7 - (me.speed / Math.max(1, top)) ** 2 * num(me.power, 0, 0) * num(me.drag) - me.speed * num(me.glide) * 0.15) * dt, 0, top)
      const stall = me.speed < low * 0.75 && !me.onGround
      if (stall !== stalled) { stalled = stall; if (stall) me.onStall?.() }
      const steep = num(me.steepest, 0.9, 0, 1.4)
      me.pitch = lerp(me.pitch, stall ? -0.6 : clamp(up * num(me.climbRate) / Math.max(4, me.speed), -steep, steep) - (gas > 0 ? 0 : num(me.glide)), k)
      const c = Math.cos(me.pitch) * me.speed
      me.vx += (f.x * c - me.vx) * k * 2; me.vz += (f.z * c - me.vz) * k * 2
      me.vy += (Math.sin(me.pitch) * me.speed - (stall ? num(me.gravity) * 0.6 : 0) - me.vy) * k * 2
      if (me.onGround && me.speed < low) me.vy = 0
      if (me.onGround && gas <= 0) me.speed = approach(me.speed, 0, 8 * dt)
    } else {
      const go = gas * top, over = num(me.strafe, 0, -1, 1) * top * 0.7
      me.vx += (f.x * go + side.x * over - me.vx) * k; me.vz += (f.z * go + side.z * over - me.vz) * k
      if (me.style === 'flap') { me.vy -= num(me.gravity) * dt; if (me.flap) { me.vy = Math.max(me.vy, num(me.flapPower)); me.flap = false } me.vy = Math.max(me.vy, -25) }
      else me.vy += (up * num(me.climbRate) - me.vy) * k
      me.speed = me.vx * f.x + me.vz * f.z
      me.pitch = lerp(me.pitch, me.style === 'flap' ? clamp(me.vy * 0.05, -0.8, 0.5) : -gas * num(me.bank) * 0.6, k)
    }
    me.roll = lerp(me.roll, -steer * num(me.bank) * (me.style === 'wings' ? 1 : 0.6) - num(me.strafe, 0, -1, 1) * num(me.bank) * 0.6, ease(5, dt))
    for (const a of ['vx', 'vy', 'vz']) me[a] = clamp(me[a], -300, 300)
    const w = me.parts.wind(me) ?? {}
    me.x += (me.vx + num(w.x)) * dt; me.y += (me.vy + num(w.y)) * dt; me.z += (me.vz + num(w.z)) * dt
    const hit = pushOut(me, num(me.radius, 1.2, 0.05), me.walls)
    if (hit) { const into = -(me.vx * hit.x + me.vz * hit.z); if (into > num(me.crashSpeed)) me.onCrash?.(hit.wall, into); if (into > 0) { me.vx += hit.x * into; me.vz += hit.z * into; me.speed *= 0.6 } }
    if (me.y > num(me.ceiling, 200)) { me.y = num(me.ceiling, 200); me.vy = Math.min(0, me.vy) }
    const h = heightAt(me.ground, me.x, me.z)
    if (me.y <= h) { const fell = -me.vy; me.y = h; if (!me.onGround) { if (fell > num(me.crashSpeed)) me.onCrash?.('ground', fell); else me.onLand?.(fell) } me.vy = Math.max(0, me.vy); me.pitch = Math.max(me.pitch, 0); me.onGround = true } else me.onGround = me.y < h + 0.02
  }
  return me
}
flight.spec = SPEC
