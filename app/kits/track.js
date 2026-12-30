// Paths to follow: circuits, rivers, rollercoasters, rails. Laps and places too.
import { TAU, clamp, configure, extend, num } from 'kits/core'
const ring = (n, f) => Array.from({ length: n }, (_, i) => f(i / n * TAU, i))
const SPEC = {
  settings: { points: null, wide: 8, closed: true, size: 1, laps: 3, checks: 12, off: 'grass', smooth: 24 },
  presets: {
    oval: { points: ring(10, (a) => [Math.cos(a) * 45, Math.sin(a) * 26]) }, twisty: { points: [[-40, 20], [-44, -10], [-28, -30], [-10, -14], [6, -30], [30, -28], [42, -6], [22, 4], [38, 24], [10, 30], [-6, 14], [-22, 32]] }, figure8: { points: ring(16, (a) => [Math.sin(a) * 44, Math.sin(a * 2) * 24]) },
    straight: { closed: false, points: [[0, 40], [0, 0], [0, -60], [0, -120]] }, river: { closed: false, wide: 12, off: 'land', points: [[0, 30], [8, -10], [-10, -50], [6, -90], [-6, -130], [4, -170]] }, hills: { points: ring(12, (a) => [Math.cos(a) * 50, Math.sin(a) * 34, 3 + Math.sin(a * 3) * 3]) },
    coaster: { wide: 1.5, points: [[0, 30, 1], [-20, 20, 2], [-30, 0, 16], [-18, -24, 3], [6, -30, 12], [26, -14, 2], [30, 10, 9], [16, 28, 1.5]] }, mountain: { closed: false, points: [[0, 60, 0], [30, 40, 5], [10, 15, 11], [-26, 0, 17], [0, -20, 24], [28, -40, 32]] },
  },
  hooks: ['onLap', 'onFinish'],
}
/** points are [x, z] or [x, z, y]. Everything along it is measured in metres from the start. */
export function track(options) {
  const me = configure('track', SPEC, options)
  const big = num(me.size, 1, 0.02, 100)
  const raw = (me.points ?? SPEC.presets.oval.points).map(([x, z, y = 0]) => [num(x) * big, num(z) * big, num(y) * big])
  if (raw.length < 2) throw new Error('track needs at least 2 points')
  const n = raw.length, get = (i) => (me.closed ? raw[((i % n) + n) % n] : raw[clamp(i, 0, n - 1)]), line = [], per = clamp(Math.round(num(me.smooth, 24)), 2, 60)
  for (let i = 0; i < (me.closed ? n : n - 1); i++) for (let j = 0; j < per; j++) { const t = j / per, [a, b, c, d] = [get(i - 1), get(i), get(i + 1), get(i + 2)]; line.push([0, 1, 2].map((k) => 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t ** 3))) }
  if (!me.closed) line.push(raw[n - 1])
  const m = line.length, far = [0]
  for (let i = 1; i <= (me.closed ? m : m - 1); i++) { const [a, b] = [line[i - 1], line[i % m]]; far.push(far[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2])) }
  const long = far.at(-1), racers = new Map()
  const wrap = (d) => (me.closed ? ((d % long) + long) % long : clamp(d, 0, long))
  extend(me, {
    long, line: line.map(([x, z, y]) => ({ x, y, z })),
    /** The place so many metres along: { x, y, z, heading, slope }. across is metres to the right of the middle. */
    at(along, across = 0) {
      const d = wrap(num(along)); let [lo, hi] = [0, far.length - 1]
      while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (far[mid] <= d) lo = mid; else hi = mid }
      const [a, b] = [line[lo % m], line[(lo + 1) % m]], l = far[lo + 1] - far[lo] || 1, t = (d - far[lo]) / l, heading = Math.atan2(a[0] - b[0], a[1] - b[1])
      // `slope` is hidden from copying, so { ...road.at(0) } can go straight into a vehicle.
      return Object.defineProperty({ x: a[0] + (b[0] - a[0]) * t + Math.cos(heading) * num(across), y: a[2] + (b[2] - a[2]) * t, z: a[1] + (b[1] - a[1]) * t - Math.sin(heading) * num(across), heading }, 'slope', { value: Math.asin(clamp((b[2] - a[2]) / l, -1, 1)) })
    },
    /** The nearest place on it: { along, across, on, y, heading }. across is to the right. near makes it quicker, and keeps a crossing apart. */
    nearest(p, near) {
      let best = Infinity, at = 0
      const mid = near === undefined ? null : Math.round(wrap(near) / long * m)
      const try_ = (i) => { const q = line[((i % m) + m) % m], d = (q[0] - p.x) ** 2 + (q[1] - num(p.z)) ** 2; if (d < best) { best = d; at = ((i % m) + m) % m } }
      if (mid !== null) { const w = Math.ceil(m / 8); for (let i = -w; i <= w; i++) if (me.closed || (mid + i >= 0 && mid + i < m)) try_(mid + i) } else for (let i = 0; i < m; i++) try_(i)
      const h = me.at(far[at] + 0.01).heading, q = line[at], dx = p.x - q[0], dz = num(p.z) - q[1], along = wrap(far[at] - Math.sin(h) * dx - Math.cos(h) * dz), across = Math.cos(h) * dx - Math.sin(h) * dz
      return { along, across, on: Math.abs(across) <= num(me.wide, 8) / 2, y: me.at(along).y, heading: h }
    },
    /** For a vehicle: parts: { surface: road.surface }. */
    surface: (x, z) => (me.nearest({ x, z }).on ? null : { name: me.off, grip: 0.7, speed: 0.5, drag: 3 }),
    /** For a vehicle's ground, when it goes up and down. */
    ground: (x, z) => me.nearest({ x, z }).y,
    /** Call it in every frame for each racer. Gives { lap, along, across, on, place, finished, wrongWay, progress }. A lap counts only when it's gone all the way round. */
    follow(who) {
      let r = racers.get(who)
      const found = me.nearest(who, r?.along)
      if (!r) racers.set(who, r = { lap: 0, check: 0, along: found.along, progress: 0, finished: false, wrongWay: false, best: Infinity, since: 0 })
      let moved = found.along - r.along; if (me.closed) moved = ((moved + long * 1.5) % long) - long / 2
      const checks = Math.max(2, num(me.checks, 12)), part = Math.floor(found.along / long * checks)
      if (part === (r.check + 1) % checks && moved >= 0) { r.check = part; if (part === 0 && me.closed) { r.lap++; me.onLap?.(who, r.lap) } }
      if (!r.finished && (me.closed ? num(me.laps) > 0 && r.lap >= num(me.laps) : found.along >= long - 1.5)) { r.finished = true; me.onFinish?.(who) }
      if (Math.abs(moved) > 0.001) r.wrongWay = moved < 0
      Object.assign(r, { along: found.along, across: found.across, on: found.on, y: found.y, heading: found.heading })
      const inLap = r.check === 0 && found.along > long * 0.7 ? found.along - long : found.along
      r.progress = r.lap * long + inLap
      r.place = 1 + [...racers.values()].filter((o) => o !== r && (o.finished && !r.finished || (o.finished === r.finished && o.progress > r.progress))).length
      return r
    },
    forget() { racers.clear() },
    /** Places on a starting grid. */
    grid: (count, gap = 5) => Array.from({ length: count }, (_, i) => me.at(long - 4 - Math.floor(i / 2) * gap - (i % 2) * gap / 2, (i % 2 ? 1 : -1) * num(me.wide, 8) / 4)),
    /** Things beside it: walls, trees, crowds. side is 1 for right, -1 for left. */
    beside: (every = 8, out = 2, side = 1) => { const o = []; for (let d = 0; d < long && o.length < 3000; d += Math.max(0.5, num(every, 8), long / 3000)) { const p = me.at(d, side * (num(me.wide, 8) / 2 + num(out))); if (me.nearest(p).on) continue; o.push(p) } return o },
    /** A flat 3D road, with kerbs. */
    mesh(THREE, { color = '#4a4e57', edge = '#f1f1f1', up = 0.03, dashes = true } = {}) {
      const g = new THREE.Group(), strip = (from, to, c, y) => { const p = [], k = [], count = clamp(Math.ceil(long / 1.5), 8, 4000); for (let i = 0; i <= count; i++) { const d = me.closed && i === count ? 0 : i / count * long; for (const a of [from, to]) { const q = me.at(d, a); p.push(q.x, q.y + y, q.z) } if (i < count) { const b = i * 2; k.push(b, b + 1, b + 2, b + 1, b + 3, b + 2) } } const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); geo.setIndex(k); geo.computeVertexNormals(); const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: c, roughness: 0.95, side: THREE.DoubleSide })); mesh.receiveShadow = true; g.add(mesh) }
      const w = num(me.wide, 8) / 2; strip(-w, w, color, up); strip(-w - 0.4, -w, edge, up + 0.01); strip(w, w + 0.4, edge, up + 0.01)
      if (dashes) for (let d = 0; d < long; d += Math.max(6, long / 500)) { const q = me.at(d), b = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.02, 2), new THREE.MeshBasicMaterial({ color: edge })); b.position.set(q.x, q.y + up + 0.02, q.z); b.rotation.set(q.slope, q.heading, 0, 'YXZ'); g.add(b) }
      const s = me.at(0.5); for (let i = 0; i < 16; i++) { const b = new THREE.Mesh(new THREE.BoxGeometry(w / 4, 0.02, 0.6), new THREE.MeshBasicMaterial({ color: (i + (i > 7)) % 2 ? '#111' : '#fff' })); const q = me.at(0.5 + (i > 7 ? 0.6 : 0), -w + w / 8 + (i % 8) * w / 4); b.position.set(q.x, s.y + up + 0.03, q.z); b.rotation.y = s.heading; g.add(b) }
      return g
    },
    draw(stage, color = '#4a4e57', edge = '#f1f1f1') { stage.line(me.line, edge, num(me.wide, 8) + 0.8, me.closed); stage.line(me.line, color, num(me.wide, 8), me.closed); const h = num(me.wide, 8) / 2; stage.line([me.at(0.5, -h), me.at(0.5, h)], '#fff', 0.7) },
  })
  return me
}
track.spec = SPEC
