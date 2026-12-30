// Soft things made of points and springs: ropes, cloth, jelly, balloons. y is up.
import { TAU, clamp, configure, extend, num, steps } from 'kits/core'
const SPEC = {
  settings: { gravity: 12, drag: 0.4, stiff: 1, rounds: 6, floor: 0, walls: null, wind: { x: 0, y: 0 }, tear: 0, bounce: 0.2, grip: 0.4 },
  presets: { normal: {}, floppy: { stiff: 0.3, rounds: 3 }, space: { gravity: 0, floor: null }, paper: { gravity: 3, drag: 2 }, bouncy: { bounce: 0.8 } },
  hooks: ['onTear', 'onLand'],
}
export function soft(options) {
  const me = configure('soft', SPEC, options)
  const point = (x, y, held = false) => { const p = { x, y, px: x, py: y, held, r: 0.08 }; me.points.push(p); return p }
  const tie = (a, b, stiff = 1) => { const t = { a, b, long: Math.hypot(a.x - b.x, a.y - b.y), stiff }; me.ties.push(t); return t }
  extend(me, {
    points: [], ties: [], blobs: [], point, tie,
    rope(x, y, long = 4, pieces = 12, { held = true, stiff = 1 } = {}) { const n = clamp(Math.round(num(pieces, 12)), 1, 100), all = [point(x, y, held)]; for (let i = 1; i <= n; i++) { all.push(point(x + i * 0.001, y - i * num(long, 4) / n)); tie(all[i - 1], all[i], stiff) } return { kind: 'rope', points: all, end: all.at(-1) } },
    cloth(x, y, w = 4, h = 3, across = 12, down = 9, { held = 'top' } = {}) { const [n, m] = [clamp(Math.round(across), 1, 40), clamp(Math.round(down), 1, 40)], g = []; for (let j = 0; j <= m; j++) for (let i = 0; i <= n; i++) { const p = point(x + (i / n - 0.5) * w, y - j / m * h, held === 'top' ? j === 0 && i % 3 === 0 : held === 'left' ? i === 0 : held === 'corners' ? j === 0 && (i === 0 || i === n) : false); g.push(p); if (i) tie(g.at(-2), p, 0.9); if (j) tie(g[g.length - 2 - n], p, 0.9) } return { kind: 'cloth', points: g, across: n + 1, down: m + 1 } },
    /** A wobbly round thing. air makes it push outwards: 1 is firm, 3 is a tight balloon. */
    jelly(x, y, r = 1, { air = 1, stiff = 0.4, around = 14, lift = 0, square = false } = {}) { const n = clamp(Math.round(around), 5, 40), ring = Array.from({ length: n }, (_, i) => { const a = i / n * TAU, k = square ? 1 / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))) : 1; return point(x + Math.cos(a) * r * k, y + Math.sin(a) * r * k) }); ring.forEach((p, i) => { tie(p, ring[(i + 1) % n], 0.9); if (i < n / 2) tie(p, ring[(i + Math.floor(n / 2)) % n], stiff * 0.3); tie(p, ring[(i + 2) % n], stiff) }); const b = { kind: 'jelly', points: ring, air: num(air, 1), lift: num(lift), size: 0, get x() { return ring.reduce((s, p) => s + p.x, 0) / n }, get y() { return ring.reduce((s, p) => s + p.y, 0) / n }, push(vx, vy) { for (const p of ring) { p.px -= num(vx) / 60; p.py -= num(vy) / 60 } }, pop() { me.blobs = me.blobs.filter((o) => o !== b); me.ties = me.ties.filter((t) => !ring.includes(t.a)); me.points = me.points.filter((p) => !ring.includes(p)) } }; b.size = area(ring); me.blobs.push(b); return b },
    /** The nearest point to a finger, to drag: grab(p), then set p.x and p.y, then let go. */
    grab(at, reach = 1) { const p = [...me.points].sort((a, b) => Math.hypot(a.x - at.x, a.y - at.y) - Math.hypot(b.x - at.x, b.y - at.y))[0]; if (!p || Math.hypot(p.x - at.x, p.y - at.y) > reach) return null; const was = p.held; p.held = true; return { point: p, moveTo(x, y) { p.x = p.px = num(x); p.y = p.py = num(y) }, let() { p.held = was } } },
    /** Cuts every tie near a place. */
    cut(at, reach = 0.2) { me.ties = me.ties.filter((t) => { const m = { x: (t.a.x + t.b.x) / 2, y: (t.a.y + t.b.y) / 2 }; return Math.hypot(m.x - at.x, m.y - at.y) > reach }) },
    push(x, y) { for (const p of me.points) if (!p.held) { p.px -= num(x) / 60; p.py -= num(y) / 60 } },
    update(seconds) { steps(seconds, step) },
    draw(stage, body, color = '#ff70a6', line = '#d6336c') { if (body.kind === 'jelly') { stage.fill(body.points, color); stage.line(body.points, line, 0.08, true) } else if (body.kind === 'rope') stage.line(body.points, color, 0.12); else for (let j = 0; j + 1 < body.down; j++) for (let i = 0; i + 1 < body.across; i++) { const k = j * body.across + i, q = [k, k + 1, k + 1 + body.across, k + body.across].map((n) => body.points[n]); if (Math.hypot(q[0].x - q[2].x, q[0].y - q[2].y) < 3) stage.fill(q, (i + j) % 2 ? color : line) } },
  })
  const area = (r) => Math.abs(r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]; return s + p.x * q.y - q.x * p.y }, 0) / 2)
  function step(dt) {
    const k = Math.exp(-num(me.drag, 0, 0) * dt), s = clamp(num(me.stiff, 1), 0.01, 1)
    for (const p of me.points) { if (p.held) { p.px = p.x; p.py = p.y; continue } const [vx, vy] = [clamp((p.x - p.px) * k, -1, 1), clamp((p.y - p.py) * k, -1, 1)]; p.px = p.x; p.py = p.y; p.x += vx + num(me.wind.x) * (0.6 + Math.random() * 0.8) * dt * dt; p.y += vy + (num(me.wind.y) - num(me.gravity)) * dt * dt }
    for (const b of me.blobs) { const now = area(b.points), push = clamp((b.size * b.air - now) / Math.max(0.01, b.size), -1, 1) * 0.06, n = b.points.length; b.points.forEach((p, i) => { if (p.held) return; const [a, c] = [b.points[(i + n - 1) % n], b.points[(i + 1) % n]], [nx, ny] = [c.y - a.y, a.x - c.x], l = Math.hypot(nx, ny) || 1; p.x += nx / l * push; p.y += ny / l * push + b.lift * dt * dt }) }
    const torn = new Set()
    for (let r = 0; r < clamp(Math.round(num(me.rounds, 6)), 1, 30); r++) {
      for (const t of me.ties) { const [dx, dy] = [t.b.x - t.a.x, t.b.y - t.a.y], far = Math.hypot(dx, dy) || 1e-6; if (me.tear > 0 && far > t.long * (1 + num(me.tear))) { torn.add(t); continue } const m = (far - t.long) / far * s * t.stiff, [wa, wb] = t.a.held ? [0, t.b.held ? 0 : 1] : t.b.held ? [1, 0] : [0.5, 0.5]; t.a.x += dx * m * wa; t.a.y += dy * m * wa; t.b.x -= dx * m * wb; t.b.y -= dy * m * wb }
      for (const p of me.points) { if (p.held) continue; if (me.floor !== null && p.y < num(me.floor)) { const v = p.y - p.py; p.y = num(me.floor); if (r === 0 && v < -0.08) me.onLand?.(p, -v / dt); p.py = p.y + v * num(me.bounce, 0, 0, 1); p.px += (p.x - p.px) * num(me.grip, 0.4, 0, 1) } if (me.walls !== null && Math.abs(p.x) > num(me.walls)) p.x = Math.sign(p.x) * num(me.walls) }
    }
    if (torn.size) { me.ties = me.ties.filter((t) => !torn.has(t)); me.onTear?.(torn.size) }
  }
  return me
}
soft.spec = SPEC
