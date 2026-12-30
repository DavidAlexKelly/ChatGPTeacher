// Lots of things moving together: flocks, shoals, swarms, herds, crowds, queues.
import { TAU, clamp, configure, extend, num, pushOut } from 'kits/core'
const SPEC = {
  settings: { count: 40, speed: 5, slowest: 1.5, turn: 6, together: 1, align: 1, apart: 1.6, space: 1.2, see: 4, follow: 0, fear: 4, fearRange: 6, wander: 0.4, area: { w: 40, d: 26, h: 10 }, edge: 'turn', view: 'top', style: 'flock', target: null, scary: [], walls: [], radius: 0.3, gap: 1.2, /** Which way a queue goes back. */ line: { x: 1, y: 0, z: 0 } },
  presets: { flock: {}, shoal: { together: 1.4, space: 0.8, speed: 4 }, swarm: { follow: 1.4, align: 0.3, wander: 1.6, speed: 7, apart: 1 }, herd: { speed: 2.5, slowest: 0, wander: 0.2, space: 1.8, fear: 6 }, zombies: { speed: 1.6, slowest: 0.4, follow: 1, align: 0, together: 0, apart: 2, space: 1 }, crowd: { speed: 1.8, slowest: 0, align: 0.2, together: 0.1, wander: 1 }, birds: { view: '3d', speed: 8, slowest: 4 }, queue: { style: 'queue', speed: 3 } },
  hooks: ['onReach'],
  parts: { /** Anything else that pulls on one: { x, y, z }. */ urge: () => null },
}
export function crowd(options) {
  const me = configure('crowds', SPEC, options)
  const b = me.view === 'side' ? 'y' : 'z', three = me.view === '3d', rnd = (v) => (Math.random() - 0.5) * v
  extend(me, {
    all: [],
    add(about = {}) { const a = Math.random() * TAU, o = { x: rnd(num(me.area.w) * 0.8), y: three ? num(me.area.h) * Math.random() : 0, z: 0, heading: a, phase: Math.random() * 9, ...about }; if (about[b] === undefined && (b === 'z' || about.y === undefined)) o[b] = rnd(num(me.area.d) * 0.8); o.vx = Math.cos(a) * num(me.speed) * 0.5; o.vy = 0; o.vz = 0; o[`v${b}`] = Math.sin(a) * num(me.speed) * 0.5; me.all.push(o); return o },
    remove(o) { me.all = me.all.filter((p) => p !== o) },
    update(dt) {
      dt = clamp(num(dt), 0, 0.1); const v = `v${b}`, see = num(me.see, 4, 0.1), all = me.all
      if (me.style === 'queue') { all.forEach((o, i) => { const to = me.target ?? { x: 0 }, w = { x: num(to.x) + i * num(me.gap) * num(me.line?.x, 1), [b]: num(to[b]) + i * num(me.gap) * num(me.line?.[b]) }, dx = w.x - o.x, d2 = w[b] - o[b], f = Math.hypot(dx, d2), s = Math.min(num(me.speed) * dt, f); if (f > 1e-4) { o.x += dx / f * s; o[b] += d2 / f * s; if (f > 0.05) o.heading = Math.atan2(-dx, b === 'z' ? -d2 : d2) } o.moving = f > 0.05; if (i === 0 && f < 0.05 && !o.told) { o.told = true; me.onReach?.(o) } }); return }
      // Neighbours are found by squares, so hundreds stay quick.
      const cells = new Map(), key = (o) => `${Math.floor(o.x / see)},${Math.floor(o[b] / see)}`; for (const o of all) { const k = key(o); if (!cells.has(k)) cells.set(k, []); cells.get(k).push(o) }
      for (const o of all) {
        let [n, cx, cy, cz, ax, ay, az, sx, sy, sz] = Array(10).fill(0); const [i, j] = key(o).split(',').map(Number)
        for (let p = -1; p <= 1; p++) for (let q = -1; q <= 1; q++) for (const u of cells.get(`${i + p},${j + q}`) ?? []) { if (u === o) continue; const [dx, dy, dz] = [u.x - o.x, u.y - o.y, u.z - o.z], f = Math.hypot(dx, dy, dz); if (f > see || n > 14) continue; n++; cx += dx; cy += dy; cz += dz; ax += u.vx; ay += u.vy; az += u.vz; if (f < num(me.space) && f > 1e-4) { const k = (num(me.space) - f) / f; sx -= dx * k; sy -= dy * k; sz -= dz * k } }
        let [fx, fy, fz] = [sx * num(me.apart) * 4, sy * num(me.apart) * 4, sz * num(me.apart) * 4]
        if (n) { fx += (cx * num(me.together) * 0.5 + (ax / 1 - o.vx * n) * num(me.align) * 0.6) / n; fy += (cy * num(me.together) * 0.5 + (ay - o.vy * n) * num(me.align) * 0.6) / n; fz += (cz * num(me.together) * 0.5 + (az - o.vz * n) * num(me.align) * 0.6) / n }
        const pull = (t, k) => { const [dx, dy, dz] = [num(t.x) - o.x, three || b === 'y' ? num(t.y) - o.y : 0, num(t.z) - o.z], f = Math.hypot(dx, dy, dz) || 1; fx += dx / f * k; fy += dy / f * k; fz += b === 'z' ? dz / f * k : 0; return f }
        if (me.target && me.follow) { if (pull(me.target, num(me.follow) * 5) < 0.8) me.onReach?.(o) }
        for (const t of me.scary) { const f = Math.hypot(num(t.x) - o.x, num(t[b]) - o[b]); if (f < num(me.fearRange)) pull(t, -num(me.fear) * 6 * (1 - f / num(me.fearRange, 6, 0.01))) }
        o.phase += rnd(6) * dt * 4; const w = num(me.wander) * 4; fx += Math.cos(o.phase) * w; if (b === 'z') fz += Math.sin(o.phase) * w; else fy += Math.sin(o.phase) * w; if (three) fy += Math.sin(o.phase * 1.7) * w * 0.4
        const more = me.parts.urge(o, me); if (more) { fx += num(more.x); fy += num(more.y); fz += num(more.z) }
        const [hw, hd] = [num(me.area.w, 40) / 2, num(me.area.d, 26) / 2]
        if (me.edge === 'turn') { for (const [p, h] of [['x', hw], [b, hd]]) { const over = Math.abs(o[p]) - h * 0.85; if (over > 0) { const k = -Math.sign(o[p]) * over * 6; if (p === 'x') fx += k; else if (b === 'z') fz += k; else fy += k } } if (three) fy += (clamp(o.y, 1, num(me.area.h, 10)) - o.y) * 6 }
        const g = num(me.turn, 6) / 6; o.vx += fx * g * dt; o.vy += fy * g * dt; o.vz += fz * g * dt; if (!three && b === 'z') o.vy = 0
        const s = Math.hypot(o.vx, o.vy, o.vz) || 1e-6, top = num(me.speed, 5, 0), k = clamp(s, Math.min(num(me.slowest), top), top) / s; o.vx *= k; o.vy *= k; o.vz *= k
        o.x += o.vx * dt; o.y += o.vy * dt; o.z += o.vz * dt; if (me.walls.length) pushOut(o, num(me.radius, 0.3, 0.01), me.walls, b)
        if (me.edge === 'wrap') { if (Math.abs(o.x) > hw) o.x = -Math.sign(o.x) * hw; if (Math.abs(o[b]) > hd) o[b] = -Math.sign(o[b]) * hd }
        o.speed = s * k; if (o.speed > 0.05) o.heading = Math.atan2(-o.vx, b === 'z' ? -o.vz : o[v])
      }
    },
  })
  for (let i = 0; i < clamp(Math.round(num(me.count, 40)), 0, 500); i++) me.add()
  return me
}
crowd.spec = SPEC
