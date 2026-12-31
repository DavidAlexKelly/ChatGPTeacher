// What the library's functions share: colours, ways to space things out, and
// where a shape's corners are. The engine draws with that last part too.
export const RAD = Math.PI / 180
export const [WOOD, DARKWOOD, STONE, DARK, WHITE, GLASS, LIGHT, LEAF, IRON, RED, GOLD, STRAW, WATER] = ['#9a6b42', '#6b4226', '#a7a9b4', '#3d405b', '#ffffff', '#9ec5e8', '#ffe8a3', '#3f8f4f', '#5c677d', '#c8453b', '#ffd166', '#e0bb62', '#4aa8dc']
export const SHAPES = ['box', 'ball', 'cone', 'post', 'pyramid', 'roof', 'wedge', 'dome', 'ring']
/** A colour, lighter or darker. */
export function shade(colour, by) {
  const n = parseInt(String(colour).slice(1), 16) || 0
  return `#${[16, 8, 0].map((s) => Math.round(Math.min(255, Math.max(0, ((n >> s) & 255) * by))).toString(16).padStart(2, '0')).join('')}`
}
export const range = (n, f) => Array.from({ length: Math.max(0, Math.min(200, Math.round(n))) }, (_, i) => f(i))
/** Spaces things evenly from one end to the other, about `gap` apart. */
export const spread = (long, gap, f) => { const n = Math.max(1, Math.min(120, Math.round(long / gap))); for (let i = 0; i <= n; i++) f(-long / 2 + (long * i) / n, i, n) }
export const round = (n, f) => range(n, (i) => f(Math.sin((i / n) * Math.PI * 2), Math.cos((i / n) * Math.PI * 2), (i / n) * 360, i))
/** Any colour as stone, or gold, or whatever it's all made of. */
export const made = (of) => (c) => { const n = parseInt(c.slice(1), 16) || 0; return shade(of, 0.72 + (((n >> 16) + ((n >> 8) & 255) + (n & 255)) / 765) * 0.4) }

/** Turns round, left to right, whatever `draw` adds. From the front, x runs to the left: writing needs this to read the right way. */
export const mirrored = (m, draw, middle = 0) => { const from = m.out.length; draw(); for (const q of m.out.slice(from)) { q.x = 2 * middle - q.x; if (q.roll) q.roll = -q.roll; if (q.turn) q.turn = -q.turn } }

/** A direction of its own, once it's tipped and turned. */
export function tipped([x, y, z], { turn = 0, lean = 0, roll = 0 }) {
  let [s, c] = [Math.sin(roll * RAD), Math.cos(roll * RAD)]
  ;[x, z] = [x * c + z * s, -x * s + z * c]
  ;[s, c] = [Math.sin(lean * RAD), Math.cos(lean * RAD)]
  ;[y, z] = [y * c + z * s, -y * s + z * c]
  ;[s, c] = [Math.sin(turn * RAD), Math.cos(turn * RAD)]
  return [x * c + y * s, -x * s + y * c, z]
}
const RIM = range(20, (i) => [Math.sin((i / 20) * Math.PI * 2) / 2, Math.cos((i / 20) * Math.PI * 2) / 2])
const FLAT = [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]]
const belt = (rows) => rows.flatMap(([z, r]) => RIM.map(([x, y]) => [x * r, y * r, z]))
const CORNERS = {
  box: [...FLAT.map((p) => [...p, 0]), ...FLAT.map((p) => [...p, 1])],
  post: belt([[0, 1], [1, 1]]),
  cone: [...belt([[0, 1]]), [0, 0, 1]],
  pyramid: [...FLAT.map((p) => [...p, 0]), [0, 0, 1]],
  roof: [...FLAT.map((p) => [...p, 0]), [0, -0.5, 1], [0, 0.5, 1]],
  wedge: [...FLAT.map((p) => [...p, 0]), [-0.5, 0.5, 1], [0.5, 0.5, 1]],
  ball: [[0, 0, 0], [0, 0, 1], ...belt([0.02, 0.1, 0.21, 0.35, 0.5, 0.65, 0.79, 0.9, 0.98].map((z) => [z, 2 * Math.sqrt(z * (1 - z))]))],
  dome: [[0, 0, 1], ...belt([0, 0.26, 0.5, 0.71, 0.87, 0.97].map((z) => [z, Math.sqrt(1 - z * z)]))],
  // It stands up, so that it can be gone through.
  ring: range(24, (i) => [Math.sin((i / 24) * Math.PI * 2) / 2, 0, 0.5 + Math.cos((i / 24) * Math.PI * 2) / 2]),
}
/** Where a shape's corners are. */
export const corners = (q) => CORNERS[q.s].map(([x, y, z]) => { const [a, b, c] = tipped([x * q.w, y * q.l, z * q.t], q); return [q.x + a, q.y + b, q.z + c] })
// The sides of the ones with flat faces, each going round it anticlockwise.
export const FACES = {
  box: [[3, 2, 1, 0], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]],
  pyramid: [[3, 2, 1, 0], [0, 1, 4], [1, 2, 4], [2, 3, 4], [3, 0, 4]],
  roof: [[3, 2, 1, 0], [0, 1, 4], [2, 3, 5], [1, 2, 5, 4], [3, 0, 4, 5]],
  wedge: [[3, 2, 1, 0], [2, 3, 4, 5], [0, 1, 5, 4], [1, 2, 5], [3, 0, 4]],
}
/** How big all of it is, from its middle. */
export function extent(shapes) {
  let [w, l, t] = [0.1, 0.1, 0.1]
  for (const q of shapes) for (const [x, y, z] of corners(q)) { w = Math.max(w, Math.abs(x) * 2); l = Math.max(l, Math.abs(y) * 2); t = Math.max(t, z) }
  return { wide: w, long: l, tall: t }
}
