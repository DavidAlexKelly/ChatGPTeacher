// Always moving forwards: lanes, flapping, flipping gravity, dodging what comes.
import { approach, clamp, configure, extend, num, steps } from 'kits/core'
const SPEC = {
  settings: {
    /** lanes: 3D, x is across and things come from -z. jump, flap, flip and fly: seen from the side, y is up. */
    style: 'lanes', speed: 10, faster: 0.15, fastest: 30, lanes: 3, laneWide: 2.2, change: 14, jumpHeight: 2.2, gravity: 30, flap: 7, floor: 0, roof: 9, w: 0.8, h: 1.4, duck: 0.5, duckTime: 0.6, flySpeed: 7,
    ahead: 45, behind: 12, gap: 12, gapLess: 0.02, tightest: 6, lives: 1, safe: 1.2, active: true,
  },
  presets: { lanes: {}, jump: { style: 'jump', speed: 7, gap: 9 }, flappy: { style: 'flap', speed: 4, gravity: 18, flap: 6.5, faster: 0, gap: 6 }, flip: { style: 'flip', speed: 7, gravity: 40 }, shooter: { style: 'fly', speed: 6, faster: 0.05, gap: 5 }, river: { lanes: 5, speed: 7, jumpHeight: 0 } },
  hooks: ['onHit', 'onCollect', 'onPass', 'onEnd'],
  parts: {
    /** Makes what comes next. Give back a list: { lane or y, w, h, kind, good }. Boxes stand on y. */
    next(me) {
      if (me.style === 'lanes') { const n = Math.floor(num(me.lanes, 3, 1, 20)), open = Math.floor(Math.random() * n); return Array.from({ length: n }, (_, lane) => ({ lane, y: 0, w: 1.6, h: 1.2, kind: 'block' })).filter((o) => o.lane !== open && Math.random() < 0.6).concat(Math.random() < 0.6 ? [{ lane: open, y: 0.4, w: 0.8, h: 0.8, kind: 'coin', good: true }] : []) }
      if (me.style === 'flap') { const hole = 3.4, low = num(me.floor) + 0.8 + Math.random() * Math.max(0.1, num(me.roof) - num(me.floor) - hole - 1.6); return [{ y: num(me.floor), w: 1.2, h: low - num(me.floor), kind: 'pipe' }, { y: low + hole, w: 1.2, h: Math.max(0.1, num(me.roof) - low - hole), kind: 'pipe' }] }
      const up = Math.random() < 0.3; return [{ y: me.style === 'jump' ? num(me.floor) + (up ? 1.1 : 0) : num(me.floor) + Math.random() * (num(me.roof) - num(me.floor) - 1.5), w: 0.9, h: up ? 1.5 : 1, kind: up ? 'bird' : 'block' }]
    },
  },
}
export function runner(options) {
  const me = configure('runner', SPEC, options)
  let nextAt = num(me.gap, 12, 1), low = 0, safe = 0, going = 0
  extend(me, {
    distance: 0, /** How fast now. `speed` is how fast it starts. */ speedNow: num(me.speed), lane: Math.floor((num(me.lanes, 3, 1, 20) - 1) / 2), x: 0, y: num(me.floor), vy: 0, things: [], onGround: true, over: false, upside: false, collected: 0,
    /** lanes: 'left', 'right', 'jump', 'duck'. The others: 'jump' does whatever that style does. */
    press(what) {
      if (me.over || !me.active) return
      if (what === 'left' || what === 'right') me.lane = clamp(me.lane + (what === 'right' ? 1 : -1), 0, num(me.lanes, 3, 1, 20) - 1)
      else if (what === 'duck') { low = num(me.duckTime, 0.6, 0, 5); if (!me.onGround) me.vy = -15 }
      else if (me.style === 'flap') me.vy = num(me.flap)
      else if (me.style === 'flip') me.upside = !me.upside
      else if (me.onGround) { me.vy = Math.sqrt(2 * num(me.gravity, 30, 0) * num(me.jumpHeight, 2, 0)); me.onGround = false }
    },
    get ducking() { return low > 0 },
    /** For `fly`: up and down, -1 to 1. */
    move: 0,
    /** Where a lane is. */
    laneX: (l) => (l - (num(me.lanes, 3, 1, 20) - 1) / 2) * num(me.laneWide, 2.2),
    update(seconds) { steps(seconds, (dt) => { if (me.active && !me.over) step(dt) }) },
  })
  function step(dt) {
    going += num(me.faster) * dt; const s = num(me.speed, 10, 0, 200)
    me.speedNow = clamp(s + going, 0, Math.max(s, num(me.fastest, 30)))
    me.distance += me.speedNow * dt; low -= dt; safe -= dt
    const g = num(me.gravity, 30), floor = num(me.floor), roof = num(me.roof), tall = num(me.h, 1.4, 0.05) * (low > 0 ? num(me.duck, 0.5, 0.1, 1) : 1)
    if (me.style === 'lanes') me.x += (me.laneX(me.lane) - me.x) * (1 - Math.exp(-num(me.change, 14, 0) * dt))
    if (me.style === 'fly') me.y = clamp(me.y + num(me.move, 0, -1, 1) * num(me.flySpeed) * dt, floor, roof - tall)
    else {
      me.vy = clamp(me.vy - (me.upside ? -g : g) * dt, -40, 40); me.y += me.vy * dt; me.onGround = false
      if (me.y <= floor) { me.y = floor; me.vy = Math.max(0, me.vy); me.onGround = !me.upside; if (me.style === 'flap') hurt(null) }
      if (me.style !== 'lanes' && me.style !== 'jump' && me.y + tall >= roof) { me.y = roof - tall; me.vy = Math.min(0, me.vy); me.onGround = me.upside }
    }
    while (nextAt < me.distance + num(me.ahead, 45, 1, 300)) { for (const t of me.parts.next(me) ?? []) if (me.things.length < 300) me.things.push({ ...t, at: nextAt }); nextAt += Math.max(Math.min(num(me.tightest, 6, 0.5), num(me.gap, 12, 0.5)), num(me.gap, 12, 0.5) - me.distance * num(me.gapLess)) }
    for (const t of me.things) {
      // Where to draw it: along z in lanes, along x from the side.
      const far = t.at - me.distance
      if (me.style === 'lanes') { t.x = me.laneX(num(t.lane)); t.z = -far } else { t.x = far; t.z = 0 }
      if (t.done) continue
      const near = Math.abs(far) < (num(t.w, 1) + num(me.w, 0.8)) / 2 && (me.style !== 'lanes' || Math.abs(t.x - me.x) < (num(t.w, 1) + num(me.w, 0.8)) / 2 * 0.85) && me.y < num(t.y) + num(t.h, 1) && me.y + tall > num(t.y)
      if (near && t.good) { t.done = t.gone = true; me.collected++; me.onCollect?.(t) }
      else if (near && safe <= 0) { t.done = true; hurt(t) }
      else if (far < -1 && !t.good) { t.done = true; me.onPass?.(t) }
    }
    me.things = me.things.filter((t) => !t.gone && t.at > me.distance - num(me.behind, 12))
  }
  function hurt(t) { if (safe > 0) return; safe = num(me.safe, 1.2, 0.05); me.lives = approach(num(me.lives, 1), 0, 1); me.onHit?.(t); if (me.lives <= 0) { me.over = true; me.onEnd?.(me.distance) } }
  return me
}
runner.spec = SPEC
