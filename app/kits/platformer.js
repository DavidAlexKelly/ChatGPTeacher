// Running and jumping, seen from the side. y is up. x is the middle, y the feet.
import { approach, clamp, configure, extend, num, steps } from 'kits/core'
const SPEC = {
  settings: {
    x: 0, y: 0, w: 0.8, h: 1.6,
    /** What the game sets. */
    move: 0, jump: false, down: false, up: false, dash: false, fly: false,
    speed: 7, runUp: 60, slowDown: 70, air: 0.6, jumpHeight: 3, jumpTime: 0.36, fallFaster: 1.5, fastest: 20, jumps: 1, late: 0.1, early: 0.12, shortHops: true,
    wallJump: false, wallSlide: 0, dashSpeed: 0, dashTime: 0.16, climb: 4, crouch: 0.5, jet: 0, fuel: Infinity,
    /** Boxes { x, y, w, h } with x, y in the middle. Also: oneWay, slope (1 goes up to the right), vx, vy, bouncy, ice, conveyor, off. */
    solids: [], ladders: [], hazards: [], bottom: -30, active: true,
  },
  presets: {
    classic: {}, tight: { runUp: 200, slowDown: 200, air: 1, jumpTime: 0.3 }, floaty: { jumpHeight: 4, jumpTime: 0.6, fallFaster: 1, air: 0.4 }, heavy: { speed: 4.5, runUp: 25, jumpHeight: 1.8, w: 1.4, h: 2 },
    ninja: { speed: 9, jumps: 2, wallJump: true, wallSlide: 2, dashSpeed: 22 }, frog: { speed: 3, jumpHeight: 5, jumpTime: 0.5 }, ball: { w: 1, h: 1, runUp: 18, slowDown: 6, air: 0.9 }, jetpack: { jet: 32, jumpHeight: 1.5, fuel: 3 }, tiny: { w: 0.4, h: 0.5, speed: 5, jumpHeight: 2 },
  },
  hooks: ['onJump', 'onLand', 'onHurt', 'onFall', 'onBump', 'onDash', 'onStand', 'beforeMove'],
  parts: { /** Gravity right now. */ gravity: (me, g) => g * (me.vy < 0 ? num(me.fallFaster, 1) : 1) },
}
export function platformer(options) {
  const me = configure('platformer', SPEC, options)
  const start = { x: me.x, y: me.y }
  let since = 9, asked = 9, used = 0, held = false, dashing = 0, could = true, wallFor = 0
  const boxes = () => (typeof me.solids === 'function' ? me.solids(me) : me.solids)
  const high = () => num(me.h, 1.6, 0.1, 50) * (me.crouching ? num(me.crouch, 0.5, 0.1, 1) : 1)
  const over = (s, x = me.x, y = me.y) => Math.abs(x - s.x) < (s.w + num(me.w, 0.8, 0.05, 50)) / 2 - 1e-6 && y < s.y + s.h / 2 - 1e-6 && y + high() > s.y - s.h / 2 + 1e-6
  const slopeAt = (s) => { const t = clamp((me.x - s.x) / s.w + 0.5, 0, 1); return s.y - s.h / 2 + s.h * (s.slope > 0 ? t : 1 - t) }
  extend(me, {
    vx: 0, vy: 0, facing: 1, onGround: false, onWall: 0, onLadder: false, crouching: false, stand: null, dead: false,
    get gravity() { const t = num(me.jumpTime, 0.36, 0.05, 5); return 2 * num(me.jumpHeight, 3, 0, 100) / t / t },
    get speedX() { return Math.abs(me.vx) },
    /** Up into the air, whatever's going on: a spring or a stomp. */
    launch(height = me.jumpHeight) { me.vy = Math.sqrt(2 * me.gravity * Math.max(0, num(height))); me.onGround = false; me.stand = null },
    push(x = 0, y = 0) { me.vx += num(x); me.vy += num(y) },
    reset(at = start) { extend(me, { x: num(at.x), y: num(at.y), vx: 0, vy: 0, stand: null, dead: false }) },
    /** Did it come down on top of this thing? For squashing enemies. */
    stomps: (t) => me.vy < 0 && Math.abs(me.x - t.x) < (num(t.w, 1) + num(me.w)) / 2 && me.y >= num(t.y) + num(t.h, 1) * 0.35 && me.y <= num(t.y) + num(t.h, 1) + 0.2,
    touches: (t) => Math.abs(me.x - t.x) < (num(t.w, 1) + num(me.w)) / 2 && me.y < num(t.y) + num(t.h, 1) && me.y + high() > num(t.y),
    update(seconds) { steps(seconds, (dt) => { if (me.active) { me.beforeMove?.(dt, me); step(dt) } }, 1 / 120) },
  })
  function step(dt) {
    const all = boxes(), go = num(me.move, 0, -1, 1)
    if (go) me.facing = Math.sign(go)
    since += dt; asked += dt; wallFor -= dt
    if (me.jump && !held) asked = 0
    held = !!me.jump
    // What it stands on carries it.
    if (me.stand && !me.stand.off) { me.x += (num(me.stand.vx) + num(me.stand.conveyor)) * dt; me.y += num(me.stand.vy) * dt }
    const ladder = me.ladders.find((l) => Math.abs(me.x - l.x) < l.w / 2 + 0.1 && me.y < l.y + l.h / 2 && me.y + high() > l.y - l.h / 2)
    me.onLadder = !!ladder && (me.onLadder || me.up || (me.down && !me.onGround)) && !(asked < 0.02)
    const small = me.crouching
    me.crouching = !!me.down && me.onGround && !me.onLadder
    if (small && !me.crouching && all.some((s) => !s.off && !s.oneWay && !s.slope && over(s))) me.crouching = true
    const top = num(me.speed, 7) * (me.crouching ? 0.4 : 1), ice = me.stand?.ice ? 0.12 : 1
    if (wallFor <= 0) me.vx = approach(me.vx, go * top, (Math.abs(go) > 0.05 ? num(me.runUp, 60, 0) : num(me.slowDown, 70, 0)) * (me.onGround ? ice : num(me.air, 0.6, 0)) * dt)
    if (dashing > 0) { dashing -= dt; me.vy = 0; if (dashing <= 0) me.vx = me.facing * top }
    else if (me.dash && could && me.dashSpeed > 0) { dashing = num(me.dashTime, 0.16, 0.02, 2); me.vx = me.facing * num(me.dashSpeed); me.vy = 0; could = false; me.onDash?.() }
    if (!me.dash && me.onGround) could = true
    if (me.onLadder) { me.vy = (Number(!!me.up) - Number(!!me.down)) * num(me.climb, 4); used = 0 }
    else if (dashing <= 0) {
      me.vy -= me.parts.gravity(me, me.gravity) * dt
      if (me.fly && me.jet > 0 && me.fuel > 0) { me.vy = Math.min(me.vy + (num(me.jet) + me.gravity) * dt, 8); me.fuel -= dt }
      if (me.shortHops && !held && me.vy > 0 && me.leapt) me.vy -= me.gravity * 1.6 * dt
      if (me.onWall && me.wallSlide > 0 && me.vy < -num(me.wallSlide) && go === me.onWall) me.vy = -num(me.wallSlide)
      me.vy = Math.max(me.vy, -num(me.fastest, 20, 0, 200))
    }
    if (me.onGround || me.onLadder) { since = 0; used = 0 }
    if (asked < num(me.early, 0.12, 0, 1)) {
      const wall = !me.onGround && me.wallJump && me.onWall
      if (wall) { me.vx = -me.onWall * top * 1.1; me.facing = -me.onWall; wallFor = 0.16; leap() }
      else if (since < num(me.late, 0.1, 0.02, 1) && !used) leap()
      else if (since >= num(me.late, 0.1, 0.02, 1) && Math.max(1, used) < num(me.jumps, 1, 0)) { used = Math.max(1, used); leap() }
    }
    const flew = !me.onGround, fell = me.vy
    // Sideways, then up and down.
    me.x += me.vx * dt; me.onWall = 0
    for (const s of all) if (!s.off && !s.oneWay && !s.slope && over(s)) {
      const side = Math.sign(me.x - s.x) || 1, step = s.y + s.h / 2 - me.y
      if (step < 0.2 && (me.onGround || num(s.vy) > 0)) { me.y += step; continue }
      me.x = s.x + side * (s.w + num(me.w, 0.8, 0.05, 50)) / 2; if (Math.sign(me.vx) === -side) { if (Math.abs(me.vx) > 3) me.onBump?.(s, 'side'); me.vx = 0 } me.onWall = -side
    }
    const before = me.y, wasOn = me.onGround
    me.y += me.vy * dt; me.onGround = false; let on = null
    for (const s of all) {
      if (s.off) continue
      if (s.slope) { if (Math.abs(me.x - s.x) <= s.w / 2 && me.vy <= 0) { const at = slopeAt(s); if (me.y <= at + (wasOn ? 0.15 : 0) && me.y > at - s.h * 0.6 - 0.3) { me.y = at; on = s } } continue }
      const lid = s.y + s.h / 2
      if (s.oneWay) { if (me.vy <= 0 && before >= lid - 0.06 - Math.max(0, num(s.vy)) * dt && me.y <= lid && Math.abs(me.x - s.x) < (s.w + num(me.w)) / 2 && !(me.down && me.jump)) { me.y = lid; on = s } continue }
      if (!over(s)) continue
      if (me.vy <= num(s.vy)) { me.y = lid; on = s } else { me.y = s.y - s.h / 2 - high(); me.vy = 0; me.onBump?.(s, 'head') }
    }
    if (on) {
      if (flew && fell < -1) me.onLand?.(on, -fell)
      if (on !== me.stand) me.onStand?.(on)
      me.stand = on; me.onGround = true; me.vy = 0; me.leapt = false
      if (on.bouncy) me.launch(num(on.bouncy, 5) === 1 ? 5 : num(on.bouncy, 5))
    } else me.stand = null
    for (const t of me.hazards) if (!t.off && over(t)) { me.onHurt?.(t); break }
    if (me.y < num(me.bottom, -30) && !me.dead) { me.dead = true; me.onFall?.() }
  }
  function leap() { me.vy = Math.sqrt(2 * me.gravity * num(me.jumpHeight, 3, 0, 100)); used++; asked = since = 9; me.onGround = false; me.stand = null; me.onLadder = false; me.leapt = true; me.onJump?.(used) }
  return me
}
platformer.spec = SPEC
