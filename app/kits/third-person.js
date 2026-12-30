// Somebody seen from behind in a 3D place: running, jumping, rolling, gliding, locking on.
import { ahead, angleGap, approach, clamp, configure, ease, extend, headingTo, heightAt, num, pushOut, steps } from 'kits/core'
const SPEC = {
  settings: {
    x: 0, y: 0, z: 0, heading: 0,
    /** What the game sets: move from the stick, and `view`, the way the camera looks. */
    move: { x: 0, y: 0 }, view: 0, run: false, jump: false, roll: false, glide: false,
    speed: 5, runSpeed: 9, turn: 12, runUp: 40, air: 0.35, jumpHeight: 2, gravity: 22, jumps: 1, rollSpeed: 0, rollTime: 0.45, glideFall: 0, step: 0.5, steepest: 1.2, radius: 0.4, tall: 1.7,
    stamina: Infinity, tire: 1, rest: 1.5, lockOn: null, ground: 0, walls: [], platforms: [], active: true,
  },
  presets: { adventurer: { rollSpeed: 11, glideFall: 2 }, explorer: {}, sprinter: { speed: 8, runSpeed: 15, runUp: 60 }, heavy: { speed: 3, runSpeed: 5, runUp: 14, turn: 5, radius: 0.8, jumpHeight: 1 }, sneaker: { speed: 2.5, runSpeed: 5 }, moon: { gravity: 4, jumpHeight: 4, air: 0.2 }, acrobat: { jumps: 2, jumpHeight: 3, rollSpeed: 14, air: 0.8 } },
  hooks: ['onJump', 'onLand', 'onRoll', 'onHit', 'onTired', 'beforeMove'],
}
export function thirdPerson(options) {
  const me = configure('third-person', SPEC, options)
  let rolling = 0, held = false, used = 0, off = 9, full = num(me.stamina, Infinity, 0, Infinity)
  if (me.stamina === Infinity) full = Infinity
  extend(me, {
    vx: 0, vy: 0, vz: 0, speedNow: 0, onGround: true, gliding: false, rolling: false, tired: false,
    push(x = 0, y = 0, z = 0) { me.vx += num(x); me.vy += num(y); me.vz += num(z); if (y > 0) me.onGround = false },
    launch(height = 5) { me.vy = Math.sqrt(2 * num(me.gravity, 22, 0) * Math.max(0, num(height))); me.onGround = false },
    moveTo(x, y, z) { extend(me, { x, y, z, vx: 0, vy: 0, vz: 0 }) },
    update(seconds) { steps(seconds, (dt) => { if (me.active) { me.beforeMove?.(dt, me); step(dt) } }) },
  })
  const floor = () => { let h = heightAt(me.ground, me.x, me.z), on = null; for (const p of me.platforms) if (!p.off && Math.abs(me.x - p.x) < p.w / 2 && Math.abs(me.z - p.z) < p.d / 2) { const top = num(p.y) + num(p.h, 0) / 2; if (top <= me.y + num(me.step, 0.5) && top > h) { h = top; on = p } } return [h, on] }
  function step(dt) {
    off += dt
    if (me.stand) { me.x += num(me.stand.vx) * dt; me.z += num(me.stand.vz) * dt; me.y += num(me.stand.vy) * dt }
    let [mx, my] = [num(me.move?.x, 0, -1, 1), num(me.move?.y, 0, -1, 1)]
    const much = Math.min(1, Math.hypot(mx, my))
    const f = ahead(me.view), side = { x: -f.z, z: f.x }
    const dir = much > 0.05 ? { x: (f.x * my + side.x * mx) / Math.hypot(mx, my), z: (f.z * my + side.z * mx) / Math.hypot(mx, my) } : null
    const running = me.run && much > 0.1 && !me.tired
    if (full !== Infinity) { me.stamina = clamp(num(me.stamina) + (running || rolling > 0 || me.gliding ? -num(me.tire) : num(me.rest)) * dt, 0, full); if (me.stamina <= 0 && !me.tired) { me.tired = true; me.onTired?.() } if (me.stamina > full * 0.3) me.tired = false }
    if (me.roll && rolling <= 0 && me.rollSpeed > 0 && me.onGround && !me.tired) { rolling = num(me.rollTime, 0.45, 0.05, 3); const d = dir ?? ahead(me.heading); me.vx = d.x * num(me.rollSpeed); me.vz = d.z * num(me.rollSpeed); me.onRoll?.() }
    rolling = Math.max(0, rolling - dt); me.rolling = rolling > 0
    if (!me.rolling) {
      const want = num(running ? me.runSpeed : me.speed) * much, by = num(me.runUp, 40, 0) * (me.onGround ? 1 : num(me.air, 0.35, 0)) * dt
      me.vx = approach(me.vx, (dir?.x ?? 0) * want, by); me.vz = approach(me.vz, (dir?.z ?? 0) * want, by)
    }
    const face = me.lockOn ? headingTo(me, me.lockOn) : dir ? Math.atan2(-dir.x, -dir.z) : me.heading
    me.heading += angleGap(me.heading, face) * ease(num(me.turn, 12), dt)
    const pressed = me.jump && !held; held = !!me.jump
    if (me.onGround) { used = 0; off = 0 }
    if (pressed && (off < 0.1 && !used || (used || off >= 0.1) && Math.max(1, used) < num(me.jumps, 1))) { me.launch(me.jumpHeight); used = off < 0.1 ? 1 : Math.max(1, used) + 1; off = 9; me.onJump?.(used) }
    me.gliding = !!me.glide && !me.onGround && me.vy < 0 && me.glideFall > 0 && !me.tired
    me.vy = Math.max(me.vy - num(me.gravity, 22) * dt, me.gliding ? -num(me.glideFall) : -45)
    const [ox, oz] = [me.x, me.z], [h0] = floor()
    me.x += clamp(me.vx, -100, 100) * dt; me.z += clamp(me.vz, -100, 100) * dt; me.y += me.vy * dt
    const hit = pushOut(me, num(me.radius, 0.4, 0.05, 20), me.walls)
    if (hit) { const into = me.vx * hit.x + me.vz * hit.z; if (into < 0) { me.vx -= hit.x * into; me.vz -= hit.z * into; if (into < -3) me.onHit?.(hit.wall) } }
    let [h, on] = floor()
    // Too steep to walk up.
    const moved = Math.hypot(me.x - ox, me.z - oz)
    if (me.onGround && !on && moved > 1e-5 && (h - h0) / moved > num(me.steepest, 1.2)) { me.x = ox; me.z = oz; h = h0 }
    if (me.y <= h || (me.onGround && me.vy <= 0 && me.y - h < num(me.step, 0.5) * 0.6)) { const fell = -me.vy, flew = !me.onGround; me.y = h; me.vy = 0; me.onGround = true; me.stand = on; if (flew && fell > 2) me.onLand?.(fell) } else { me.onGround = false; me.stand = null }
    me.speedNow = Math.hypot(me.vx, me.vz)
  }
  return me
}
thirdPerson.spec = SPEC
