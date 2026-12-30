// Finding the way: round walls, through mazes, for one or for a whole crowd.
import { clamp, clear, configure, extend, flat, num } from 'kits/core'
const SPEC = {
  settings: { cell: 1, x: 0, z: 0, wide: 30, deep: 30, walls: [], margin: 0.3, corners: true, most: 20000 },
  presets: { grid: { corners: false, margin: 0 }, open: {}, wideBody: { margin: 0.9 } },
  parts: { /** How hard a square is to cross: 1 is normal, Infinity can't be. */ cost: () => 1 },
}
export function paths(options) {
  const me = configure('paths', SPEC, options)
  const c = num(me.cell, 1, 0.1), W = clamp(Math.ceil(num(me.wide, 30) / c), 1, 400), H = clamp(Math.ceil(num(me.deep, 30) / c), 1, 400)
  let cost = new Float32Array(W * H)
  const mid = (i) => ({ x: num(me.x) + (i % W + 0.5) * c, z: num(me.z) + (Math.floor(i / W) + 0.5) * c })
  const cellOf = (p) => clamp(Math.floor((num(p.z) - num(me.z)) / c), 0, H - 1) * W + clamp(Math.floor((num(p.x) - num(me.x)) / c), 0, W - 1)
  const DIRS = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414]]
  const around = (i, f) => { const [x, y] = [i % W, Math.floor(i / W)]; for (const [a, b, d] of me.corners ? DIRS : DIRS.slice(0, 4)) { const [p, q] = [x + a, y + b]; if (p < 0 || q < 0 || p >= W || q >= H) continue; const j = q * W + p; if (cost[j] === Infinity) continue; if (a && b && (cost[y * W + p] === Infinity || cost[q * W + x] === Infinity)) continue; f(j, d) } }
  // A small heap, so big maps stay quick.
  const heap = () => { const a = []; return { get size() { return a.length }, add(k, v) { a.push([k, v]); let i = a.length - 1; while (i && a[(i - 1) >> 1][0] > a[i][0]) { const p = (i - 1) >> 1; [a[p], a[i]] = [a[i], a[p]]; i = p } }, take() { const top = a[0], last = a.pop(); if (a.length) { a[0] = last; let i = 0; for (;;) { const l = i * 2 + 1, r = l + 1; let s = i; if (l < a.length && a[l][0] < a[s][0]) s = l; if (r < a.length && a[r][0] < a[s][0]) s = r; if (s === i) break; [a[s], a[i]] = [a[i], a[s]]; i = s } } return top[1] } } }
  const openNear = (i) => { if (cost[i] !== Infinity) return i; const p = mid(i); let best = -1, d = Infinity; for (let j = 0; j < cost.length; j++) if (cost[j] !== Infinity) { const f = flat(mid(j), p); if (f < d) { d = f; best = j } } return best }
  extend(me, {
    W, H,
    /** Call it after walls change. */
    rebuild() { const m = num(me.margin, 0, 0); for (let i = 0; i < cost.length; i++) { const p = mid(i); cost[i] = me.walls.some((w) => !w.off && (w.r !== undefined ? flat(p, w) < w.r + m : (() => { const s = Math.sin(w.turn ?? 0), k = Math.cos(w.turn ?? 0), [dx, dz] = [p.x - w.x, p.z - num(w.z)]; return Math.abs(dx * k - dz * s) < w.w / 2 + m && Math.abs(dx * s + dz * k) < (w.d ?? w.h ?? 1) / 2 + m })())) ? Infinity : Math.max(0.05, me.parts.cost(p.x, p.z) ?? 1) } },
    free: (p) => cost[cellOf(p)] !== Infinity,
    /** A list of places from one to the other, or null when there's no way. */
    find(from, to, { straighten = me.corners } = {}) {
      const [a, b] = [openNear(cellOf(from)), openNear(cellOf(to))]; if (a < 0 || b < 0) return null
      const g = new Map([[a, 0]]), came = new Map(), todo = heap(), goal = mid(b); todo.add(0, a); let n = 0; const shut = new Set()
      while (todo.size && n++ < num(me.most, 20000)) { const i = todo.take(); if (i === b) { const out = [mid(b)]; let j = b; while (came.has(j)) { j = came.get(j); out.push(mid(j)) } out.reverse(); if (cellOf(to) === b) out[out.length - 1] = { x: num(to.x), z: num(to.z) }; return straighten ? pull(out) : out } if (shut.has(i)) continue; shut.add(i); around(i, (j, d) => { const t = g.get(i) + d * c * cost[j]; if (t < (g.get(j) ?? Infinity)) { g.set(j, t); came.set(j, i); todo.add(t + flat(mid(j), goal) * 0.999, j) } }) }
      return null
    },
    /** One map of the way for any number of followers. Gives a function: next(p) is the place to go to, or null. far(p) is how far it is. */
    field(to) { const d = new Float32Array(cost.length).fill(Infinity), todo = heap(); for (const t of [to].flat()) { const i = openNear(cellOf(t)); if (i >= 0) { d[i] = 0; todo.add(0, i) } } while (todo.size) { const i = todo.take(); around(i, (j, w) => { const t = d[i] + w * c * cost[j]; if (t < d[j] - 1e-6) { d[j] = t; todo.add(t, j) } }) } const next = (p) => { const i = cellOf(p); let best = i; around(i, (j) => { if (d[j] < d[best]) best = j }); return best === i ? (d[i] === Infinity ? null : [to].flat()[0]) : mid(best) }; next.far = (p) => d[cellOf(p)]; return next },
    /** Moves something along a way. Gives { done, update(dt) }. */
    walk(who, way, speed = 3, onDone) { let i = 0; const w = { done: !way?.length, way, update(dt) { let left = num(speed) * clamp(num(dt), 0, 0.1); while (left > 0 && !w.done) { const p = way[i], f = flat(who, p); if (f > 1e-3) who.heading = Math.atan2(who.x - p.x, num(who.z) - p.z); if (f <= left) { who.x = p.x; who.z = p.z; left -= f; if (++i >= way.length) { w.done = true; onDone?.() } } else { who.x += (p.x - who.x) / f * left; who.z += (p.z - who.z) / f * left; left = 0 } } } }; return w },
  })
  const fat = () => me.walls.map((w) => (w.r !== undefined ? { ...w, r: w.r + num(me.margin) * 0.9 } : { ...w, w: w.w + num(me.margin) * 1.8, d: (w.d ?? w.h ?? 1) + num(me.margin) * 1.8 }))
  const pull = (list) => { const walls = fat(), out = [list[0]]; let i = 0; while (i < list.length - 1) { let j = Math.min(list.length - 1, i + 40); while (j > i + 1 && !clear(list[i], list[j], walls)) j--; out.push(list[j]); i = j } return out }
  me.rebuild()
  return me
}
paths.spec = SPEC
