// Balls on a table or in a box: pool, golf, pinball, breakout, bowling, marbles.
// Seen from above it uses x and z. With view 'side' it uses x and y, with y up.
import { clamp, configure, extend, num, pushOut, steps } from 'kits/core'
const SPEC = {
  settings: { view: 'top', friction: 0.6, bounce: 0.9, gravity: 0, fastest: 40, table: { w: 20, h: 12 }, open: [], walls: [], bumpers: [], holes: [], paddles: [], bricks: [], sinkSpeed: 12, collide: true, stopBelow: 0.08, steady: 0 },
  presets: { pool: { sinkSpeed: 30 }, golf: { friction: 0.9, bounce: 0.7, sinkSpeed: 9 }, pinball: { view: 'side', gravity: 12, friction: 0.02, bounce: 0.75, table: { w: 10, h: 18 }, open: ['bottom'] }, breakout: { view: 'side', friction: 0, bounce: 1, steady: 9, open: ['bottom'], collide: false }, pong: { friction: 0, bounce: 1, steady: 10, open: ['left', 'right'] }, bowling: { friction: 0.1, bounce: 0.3, table: { w: 3, h: 22 }, open: ['top'] }, marbles: { friction: 0.4 }, airHockey: { friction: 0.05, bounce: 1, open: [] } },
  hooks: ['onHit', 'onSink', 'onBrick', 'onOut', 'onBump', 'onStill', 'onPaddle'],
}
export function ball(options) {
  const me = configure('ball', SPEC, options)
  const b = me.view === 'side' ? 'y' : 'z', v = `v${b}`
  let rolling = false
  extend(me, {
    balls: [],
    add(about = {}) { const n = { x: 0, y: 0, z: 0, r: 0.4, mass: 1, vx: 0, vy: 0, vz: 0, spin: 0, ...about }; me.balls.push(n); return n },
    /** Hits a ball. angle 0 is away from you (up the screen), and it grows to the left. */
    hit(n, angle, power) { const p = num(power, 0, -100, 100); n.vx += -Math.sin(angle) * p; n[v] += (b === 'z' ? -1 : 1) * Math.cos(angle) * p; rolling = true },
    /** Hits it by pulling back, in metres. */
    flick(n, dx, d2, strength = 4) { n.vx -= num(dx) * strength; n[v] -= num(d2) * strength; rolling = true },
    speedOf: (n) => Math.hypot(n.vx, n[v]),
    get still() { return me.balls.every((n) => me.speedOf(n) < 0.05) },
    /** Where a ball hit this way would go: a list of places, with bounces off the edges. */
    guess(n, angle, far = 12) { const p = { x: n.x, [b]: n[b] }, d = [-Math.sin(angle), (b === 'z' ? -1 : 1) * Math.cos(angle)], out = [{ ...p }], [hw, hh] = [me.table.w / 2 - n.r, me.table.h / 2 - n.r]; for (let i = 0; i < 40 * far && i < 2000; i++) { p.x += d[0] * 0.025; p[b] += d[1] * 0.025; if (Math.abs(p.x) > hw) { d[0] *= -1; out.push({ ...p }) } if (Math.abs(p[b]) > hh) { d[1] *= -1; out.push({ ...p }) } if (me.balls.some((o) => o !== n && Math.hypot(o.x - p.x, o[b] - p[b]) < o.r + n.r)) break } out.push({ ...p }); return out },
    update(seconds) { steps(seconds, step, 1 / 240); if (rolling && me.still) { rolling = false; me.onStill?.() } },
  })
  const off = (n, hit, bounce) => { const into = n.vx * hit.x + n[v] * hit[b]; if (into < 0) { n.vx -= (1 + bounce) * into * hit.x; n[v] -= (1 + bounce) * into * hit[b] } return -into }
  function step(dt) {
    const bounce = num(me.bounce, 0.9, 0, 1.5), [hw, hh] = [num(me.table.w, 20, 1) / 2, num(me.table.h, 12, 1) / 2]
    for (const n of me.balls) {
      n[v] -= num(me.gravity) * dt * (b === 'y' ? 1 : -1)
      let s = me.speedOf(n); const top = num(me.fastest, 40, 0, 200), k = s > top ? top / s : 1, slow = Math.exp(-num(me.friction, 0, 0) * dt); n.vx *= k * slow; n[v] *= k * slow
      if (me.steady > 0 && s > 0.01) { const w = num(me.steady) / me.speedOf(n); n.vx *= w; n[v] *= w; if (Math.abs(n[v]) < me.steady * 0.15) n[v] = Math.sign(n[v] || 1) * me.steady * 0.2 }
      if (s < num(me.stopBelow) && !me.gravity && !me.steady) n.vx = n[v] = 0
      n.x += n.vx * dt; n[b] += n[v] * dt; n.spin += n.vx * dt / Math.max(0.05, n.r)
      for (const [axis, half, low, high] of [['x', hw, 'left', 'right'], [b, hh, b === 'y' ? 'bottom' : 'top', b === 'y' ? 'top' : 'bottom']]) { const lim = half - n.r, va = axis === 'x' ? 'vx' : v; if (Math.abs(n[axis]) > lim) { const side = n[axis] < 0 ? low : high; if (me.open.includes(side)) { if (Math.abs(n[axis]) > half + n.r) { n.out = side; me.onOut?.(n, side) } } else { const was = Math.abs(n[va]); n[axis] = Math.sign(n[axis]) * lim; n[va] = -Math.sign(n[axis]) * was * bounce; if (was > 1) me.onHit?.(n, 'edge', was) } } }
      const walls = b === 'y' ? me.walls.map((w) => ({ ...w, d: w.h, of: w })) : me.walls, hit = pushOut(n, n.r, walls, b); if (hit) { const hard = off(n, hit, bounce); if (hard > 0.5) me.onHit?.(n, hit.wall.of ?? hit.wall, hard) }
      for (const p of me.bumpers) { const h = pushOut(n, n.r, [p], b); if (h) { off(n, h, 1); const kick = num(p.kick, 8); n.vx += h.x * kick; n[v] += h[b] * kick; me.onBump?.(n, p) } }
      for (const p of me.paddles) { const h = pushOut(n, n.r, [b === 'y' ? { ...p, d: p.h } : p], b); if (h) { off(n, h, bounce); const at = clamp(b === 'y' || num(p.w) > num(p.d) ? (n.x - p.x) / (p.w / 2) : (n[b] - p[b]) / (num(p.d, 1) / 2), -1, 1), sp = Math.max(me.speedOf(n), num(me.steady)), aim = at * num(p.aim, 1); if (b === 'y' || num(p.w) > num(p.d)) { n.vx = Math.sin(aim) * sp; n[v] = Math.sign(h[b] || 1) * Math.cos(aim) * sp } else { n[v] = Math.sin(aim) * sp; n.vx = Math.sign(h.x || 1) * Math.cos(aim) * sp } if (p.kick) n[v] += num(p.kick); me.onPaddle?.(n, p) } }
      for (const p of me.bricks) if (!p.off) { const h = pushOut(n, n.r, [b === 'y' ? { ...p, d: p.h } : p], b); if (h) { off(n, h, 1); p.hits = num(p.hits, 1) - 1; if (p.hits <= 0) p.off = true; me.onBrick?.(n, p); break } }
      s = me.speedOf(n); for (const h of me.holes) { const far = Math.hypot(n.x - h.x, n[b] - num(h[b])), r = num(h.r, 0.6); if (far < r && s < num(me.sinkSpeed)) { n.sunk = true; me.onSink?.(n, h) } else if (far < r * 1.3) { n.vx += (h.x - n.x) * 6 * dt; n[v] += (num(h[b]) - n[b]) * 6 * dt } }
    }
    if (me.collide) for (let i = 0; i < me.balls.length; i++) for (let j = i + 1; j < me.balls.length; j++) {
      const [p, q] = [me.balls[i], me.balls[j]], [dx, d2] = [q.x - p.x, q[b] - p[b]], far = Math.hypot(dx, d2) || 1e-6, deep = p.r + q.r - far; if (deep <= 0 || p.sunk || q.sunk) continue
      const [nx, nb] = [dx / far, d2 / far], all = p.mass + q.mass; p.x -= nx * deep * q.mass / all; p[b] -= nb * deep * q.mass / all; q.x += nx * deep * p.mass / all; q[b] += nb * deep * p.mass / all
      const into = (p.vx - q.vx) * nx + (p[v] - q[v]) * nb; if (into <= 0) continue; const k = (1 + Math.min(1, bounce)) * into / all; p.vx -= k * q.mass * nx; p[v] -= k * q.mass * nb; q.vx += k * p.mass * nx; q[v] += k * p.mass * nb; rolling = true; if (into > 0.5) me.onHit?.(p, q, into)
    }
    if (me.balls.some((n) => n.sunk || n.out)) me.balls = me.balls.filter((n) => !n.sunk && !n.out)
  }
  return me
}
ball.spec = SPEC
