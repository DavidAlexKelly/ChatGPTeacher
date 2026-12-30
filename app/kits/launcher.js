// Aiming and throwing: catapults, cannons, slingshots, bows, basketball shots.
import { ahead, clamp, configure, extend, num } from 'kits/core'
const SPEC = {
  settings: { x: 0, y: 1, z: 0, heading: 0, angle: 0.8, power: 14, least: 2, most: 25, lowest: -0.2, highest: 1.5, gravity: 10, drag: 0, wind: { x: 0, y: 0, z: 0 }, pull: 5, charge: 14, wait: 0.4, ammo: Infinity, floor: 0, side: false },
  presets: { catapult: {}, cannon: { angle: 0.5, power: 20, most: 32 }, slingshot: { power: 0, least: 0, pull: 7, most: 22 }, bow: { angle: 0.15, most: 45, power: 0, charge: 40, gravity: 6 }, basketball: { angle: 1, power: 9, most: 14, y: 2 }, paint: { angle: 0.3, power: 15, wait: 0.12 }, dart: { angle: 0.05, power: 18, gravity: 5 } },
  hooks: ['onFire', 'onEmpty'],
}
/** side: true throws along x as seen from the side, for 2D. Otherwise it follows the heading. */
export function launcher(options) {
  const me = configure('launcher', SPEC, options)
  let wait = 0
  const speed = (power = me.power) => clamp(num(power), num(me.least), num(me.most, 25))
  const start = () => { const a = clamp(num(me.angle), me.side ? -10 : num(me.lowest), me.side ? 10 : num(me.highest)), v = speed(), f = me.side ? { x: 1, z: 0 } : ahead(me.heading); return { x: num(me.x), y: num(me.y), z: num(me.z), vx: f.x * Math.cos(a) * v, vy: Math.sin(a) * v, vz: f.z * Math.cos(a) * v } }
  const move = (p, dt) => { const k = Math.exp(-num(me.drag, 0, 0) * dt); p.vx = p.vx * k + num(me.wind.x) * dt; p.vy = p.vy * k + (num(me.wind.y) - num(me.gravity)) * dt; p.vz = p.vz * k + num(me.wind.z) * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt }
  extend(me, {
    shots: [], charging: false,
    /** Pull back to aim: how far the finger has moved, in metres. */
    drag2d(dx, dy) { me.angle = Math.atan2(-dy, -dx); me.power = speed(Math.hypot(dx, dy) * num(me.pull)) },
    /** The dotted line to draw: where it would go. */
    arc(points = 24, every = 0.08) { const p = start(), out = []; for (let i = 0; i < clamp(points, 0, 200); i++) { move(p, every); if (me.floor !== null && p.y < num(me.floor)) break; out.push({ x: p.x, y: p.y, z: p.z }) } return out },
    /** Sets the angle, and heading, to hit a place at this power. False when it's too far. `high` lobs it. */
    aimAt(t, high = false) { const far = me.side ? num(t.x) - me.x : Math.hypot(num(t.x) - me.x, num(t.z) - me.z), up = num(t.y) - me.y, v = speed(), g = Math.max(0.01, num(me.gravity)), d = Math.abs(far) || 0.01, in_ = v ** 4 - g * (g * d * d + 2 * up * v * v); if (!me.side) me.heading = Math.atan2(me.x - num(t.x), me.z - num(t.z)); if (in_ < 0) return false; const a = Math.atan((v * v + (high ? 1 : -1) * Math.sqrt(in_)) / (g * d)); me.angle = me.side && far < 0 ? Math.PI - a : a; return true },
    /** Throws. The shot moves by itself in update, or take its speed for a physics kit. */
    fire(about = {}) { if (wait > 0) return null; if (me.ammo <= 0) { me.onEmpty?.(); return null } wait = num(me.wait, 0.4, 0); me.ammo--; const s = { ...start(), age: 0, ...about }; me.shots.push(s); if (me.shots.length > 100) me.shots.shift(); me.charging = false; me.onFire?.(s); return s },
    /** Hold to build up power, then fire. */
    hold() { if (!me.charging) { me.charging = true; me.power = num(me.least) } },
    update(dt) { dt = clamp(num(dt), 0, 0.1); wait -= dt; if (me.charging) me.power = Math.min(num(me.most, 25), num(me.power) + num(me.charge) * dt); for (const s of me.shots) if (!s.stuck) { s.age += dt; move(s, dt) } me.shots = me.shots.filter((s) => !s.gone && s.age < 15 && s.y > num(me.floor ?? -1e5) - 30) },
  })
  return me
}
launcher.spec = SPEC
