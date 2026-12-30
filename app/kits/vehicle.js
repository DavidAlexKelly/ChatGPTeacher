// Anything that's driven: cars, tanks, hoverboats, boats, sleds, trains.
// It draws nothing. The game sets gas, brake and steer, and reads where it is.
import { ahead, approach, clamp, configure, ease, extend, heightAt, lerp, num, pushOut, steps } from 'kits/core'
const SPEC = {
  settings: {
    x: 0, y: 0, z: 0, heading: 0,
    /** What the game sets. -1 to 1 for steer, where 1 is right. */
    gas: 0, brake: 0, steer: 0, boost: 0, handbrake: 0,
    topSpeed: 22, reverse: 8, power: 14, brakes: 30, drag: 0.35, turn: 2.2, spinOnSpot: 0, grip: 9, boostPower: 1.6,
    hover: 0, bob: 0, spring: 40, lean: 0.12, gravity: 20, bounce: 0.35, radius: 1, tall: 1.5, climb: 1.2,
    ground: 0, walls: [], rail: null, active: true,
  },
  presets: {
    car: {}, kart: { topSpeed: 18, power: 18, turn: 2.8, grip: 7 }, racer: { topSpeed: 40, power: 22, grip: 11, turn: 1.9 }, drift: { grip: 2.2, turn: 3, power: 18 },
    truck: { topSpeed: 15, power: 7, turn: 1.3, radius: 1.6, lean: 0.2, brakes: 16 }, tank: { topSpeed: 8, power: 10, turn: 1.6, spinOnSpot: 1, grip: 20, radius: 1.5 }, bike: { topSpeed: 20, power: 12, turn: 2.6, lean: -0.5, radius: 0.5 },
    hoverboat: { hover: 0.6, bob: 0.08, grip: 1.3, turn: 2.4, spinOnSpot: 0.6, drag: 0.5, lean: -0.3 }, boat: { topSpeed: 14, power: 6, grip: 2, turn: 1.3, bob: 0.15, drag: 0.7, brakes: 5, lean: -0.15 }, sled: { grip: 1.6, power: 0, drag: 0.08, turn: 1.8, topSpeed: 35, brakes: 8 },
    trolley: { topSpeed: 9, power: 6, grip: 3, turn: 2, bounce: 0.7 }, train: { topSpeed: 25, power: 4, brakes: 8, turn: 0, grip: 50 }, toy: { topSpeed: 8, power: 20, turn: 4, grip: 8, radius: 0.4, spinOnSpot: 0.3 },
  },
  hooks: ['onHit', 'onLand', 'onSlide', 'onSurface', 'beforeMove'],
  parts: {
    /** Speed gained or lost each second. */
    engine(me, forward) {
      if (me.gas > 0) { const top = num(me.topSpeed) * me.surface.speed * (me.boost > 0 ? num(me.boostPower, 1) : 1); return forward < top ? num(me.power) * num(me.gas) * (me.boost > 0 ? num(me.boostPower, 1) : 1) * (forward > top * 0.6 ? 1.6 - forward / (top || 1) + 0.15 : 1) : -num(me.power) * 0.5 }
      return 0
    },
    /** Turning, in radians a second. Positive is right. */
    steering: (me, forward) => num(me.steer, 0, -1, 1) * num(me.turn) * Math.max(num(me.spinOnSpot, 0, 0, 1), clamp(Math.abs(forward) / 4, 0, 1)) * (forward < -0.2 ? -1 : 1) * (me.handbrake ? 1.35 : 1),
    /** What's underneath: { grip, speed, drag, name }. 1 is normal. */
    surface: () => null,
  },
}
const ROAD = { grip: 1, speed: 1, drag: 1, name: 'road' }
export const SURFACES = { road: ROAD, grass: { grip: 0.7, speed: 0.55, drag: 3, name: 'grass' }, ice: { grip: 0.12, speed: 1, drag: 0.4, name: 'ice' }, mud: { grip: 0.8, speed: 0.35, drag: 5, name: 'mud' }, sand: { grip: 0.6, speed: 0.6, drag: 3, name: 'sand' }, boost: { grip: 1.2, speed: 1.8, drag: 0, name: 'boost', push: 40 } }
export function vehicle(options) {
  const me = configure('vehicle', SPEC, options)
  const start = { x: me.x, y: me.y, z: me.z, heading: me.heading }
  let slid = false, clock = 0
  extend(me, {
    vx: 0, vy: 0, vz: 0, speed: 0, slide: 0, roll: 0, pitch: 0, onGround: true, surface: ROAD, along: 0,
    /** Back to the start, or anywhere else. */
    reset(at = start) { extend(me, { x: num(at.x), y: num(at.y), z: num(at.z), heading: num(at.heading), vx: 0, vy: 0, vz: 0, speed: 0, along: num(at.along) }) },
    /** A shove, such as from an explosion or a jump pad. */
    push(x = 0, y = 0, z = 0) { me.vx += num(x); me.vy += num(y); me.vz += num(z); if (y > 0) me.onGround = false },
    update(seconds) { steps(seconds, (dt) => { clock += dt; if (me.active) { me.beforeMove?.(dt, me); step(dt) } }) },
  })
  function step(dt) {
    const f0 = ahead(me.heading)
    let forward = me.vx * f0.x + me.vz * f0.z
    const was = me.surface
    me.surface = { ...ROAD, ...(me.parts.surface(me.x, me.z, me) ?? {}) }
    if (was.name !== me.surface.name) me.onSurface?.(me.surface.name, was.name)
    const { grip, drag, push = 0 } = me.surface
    if (me.rail) {
      forward = clamp(me.speed + me.parts.engine(me, me.speed) * dt, -1e3, 1e3)
      if (me.brake > 0) forward = approach(forward, 0, num(me.brakes) * me.brake * dt)
      forward *= Math.exp(-num(me.drag, 0, 0) * 0.3 * dt)
      me.along += forward * dt; me.speed = forward
      const p = me.rail.at(me.along)
      extend(me, { x: p.x, y: num(p.y), z: p.z, heading: p.heading, vx: ahead(p.heading).x * forward, vz: ahead(p.heading).z * forward })
      return
    }
    me.heading -= me.parts.steering(me, forward) * dt * (me.onGround ? 1 : 0.35)
    const f = ahead(me.heading), side = { x: -f.z, z: f.x }
    forward = me.vx * f.x + me.vz * f.z
    let across = me.vx * side.x + me.vz * side.z
    if (me.onGround) {
      forward += (me.parts.engine(me, forward) + push) * dt
      const b = num(me.brake, 0, 0, 1)
      if (b > 0) forward = forward > 0.1 ? approach(forward, 0, num(me.brakes) * b * dt) : approach(forward, -num(me.reverse), num(me.power, 0, 0) * 0.7 * b * dt)
      forward *= Math.exp(-num(me.drag, 0, 0) * drag * (me.gas > 0 ? 0.15 : 1) * dt)
      // Tyres keep some of a slide's speed, so a drift doesn't stop you dead.
      const lost = across * ease(num(me.grip, 0, 0) * grip * (me.handbrake ? 0.25 : 1), dt)
      across -= lost; forward += Math.abs(lost) * 0.35 * Math.sign(forward)
    }
    me.vx = clamp(f.x * forward + side.x * across, -300, 300); me.vz = clamp(f.z * forward + side.z * across, -300, 300)
    me.x += me.vx * dt; me.z += me.vz * dt
    const hit = pushOut(me, num(me.radius, 1, 0.05, 50), me.walls)
    if (hit) {
      const into = me.vx * hit.x + me.vz * hit.z
      if (into < 0) { const k = into * (1 + num(me.bounce, 0, 0, 1)); me.vx -= hit.x * k; me.vz -= hit.z * k; if (into < -1) me.onHit?.(hit.wall, -into) }
    }
    const h = heightAt(me.ground, me.x, me.z), high = h + num(me.hover, 0, 0) + Math.sin(clock * 2.2) * num(me.bob)
    if (me.hover > 0) { me.vy += ((high - me.y) * num(me.spring, 40, 0, 400) - me.vy * 8) * dt; if (me.y > high + 1) me.vy -= num(me.gravity) * dt; me.y += me.vy * dt; if (me.y < h) { me.y = h; me.vy = Math.max(0, me.vy) } me.onGround = me.y < high + 1 }
    else {
      const rise = me.onGround ? (h - me.lastH) / dt : 0
      me.vy -= num(me.gravity) * dt; me.y += me.vy * dt
      if (me.y <= high || (me.onGround && me.y - high < 0.25 && me.vy <= 0 && rise > -num(me.gravity) * 0.6)) { const fell = me.vy; const flew = !me.onGround; me.y = high; me.vy = me.onGround ? clamp(rise, 0, 30) : 0; me.onGround = true; if (flew && fell < -2) me.onLand?.(-fell) } else me.onGround = false
    }
    me.lastH = h
    me.speed = me.vx * f.x + me.vz * f.z; me.slide = across
    const slope = num(me.climb, 1, 0.1), tip = Math.atan2(heightAt(me.ground, me.x + f.x * slope, me.z + f.z * slope) - heightAt(me.ground, me.x - f.x * slope, me.z - f.z * slope), slope * 2)
    const cant = Math.atan2(heightAt(me.ground, me.x - side.x, me.z - side.z) - heightAt(me.ground, me.x + side.x, me.z + side.z), 2)
    // Going downhill makes it faster by itself, which is all a sled has.
    if (me.onGround && !me.hover) { me.vx -= f.x * Math.sin(tip) * num(me.gravity) * 0.6 * dt; me.vz -= f.z * Math.sin(tip) * num(me.gravity) * 0.6 * dt }
    me.pitch = lerp(me.pitch, me.onGround ? tip : clamp(me.vy * 0.03, -0.5, 0.5), ease(8, dt))
    me.roll = lerp(me.roll, clamp(num(me.steer, 0, -1, 1) * num(me.lean) * clamp(forward / 10, -1, 1), -0.8, 0.8) - cant, ease(8, dt))
    const sliding = me.onGround && Math.abs(across) > 2.5
    if (sliding !== slid) { slid = sliding; me.onSlide?.(sliding, across) }
  }
  me.lastH = heightAt(me.ground, me.x, me.z)
  me.y = Math.max(num(me.y), me.lastH + num(me.hover, 0, 0))
  return me
}
vehicle.spec = SPEC
/** How things in the hands-off way carry themselves: grip is how fast they stop going the old way. */
export const FEELS = { car: { go: 3.5, grip: 9 }, drift: { go: 3, grip: 2 }, truck: { go: 1.5, grip: 9 }, hoverboat: { go: 2, grip: 1.1, hover: 0.5, bob: 0.08 }, boat: { go: 1.3, grip: 1.8, bob: 0.12 }, sled: { go: 0.8, grip: 1.4 }, floaty: { go: 1.6, grip: 1.6, bob: 0.15, fall: 0.35 }, heavy: { go: 2.5, grip: 12, fall: 1.5 }, bouncy: { go: 8, grip: 8, spring: 0.6 } }
