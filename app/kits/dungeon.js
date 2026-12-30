// Mazes, rooms and caves that can always be finished, made new each time.
import { clamp, configure, extend, num } from 'kits/core'
import { random } from 'kits/random'
const SPEC = {
  settings: { style: 'maze', wide: 21, high: 15, seed: null, loops: 0.05, rooms: 8, smallest: 3, biggest: 6, open: 0.45, locks: 0, treasure: 6, enemies: 4 },
  presets: { maze: {}, hedge: { loops: 0.25 }, rooms: { style: 'rooms', wide: 41, high: 27 }, caves: { style: 'caves', wide: 41, high: 27 }, castle: { style: 'rooms', wide: 45, high: 31, rooms: 12, biggest: 9, locks: 2 }, tiny: { wide: 11, high: 9, treasure: 2, enemies: 1 } },
}
/** `map` is text for kits/tiles: # wall, P start, G goal, o treasure, E enemy, K key, D locked door. */
export function dungeon(options) {
  const me = configure('dungeon', SPEC, options)
  const r = random(me.seed ?? undefined), W = clamp(Math.round(num(me.wide, 21)), 7, 151) | 1, H = clamp(Math.round(num(me.high, 15)), 7, 151) | 1
  const g = Array.from({ length: H }, () => Array(W).fill('#')), rooms = [], D = [[1, 0], [0, 1], [-1, 0], [0, -1]], dig = (x, y) => { if (x > 0 && y > 0 && x < W - 1 && y < H - 1) g[y][x] = '.' }
  if (me.style === 'maze') {
    const trail = [[1, 1]]; dig(1, 1)
    while (trail.length) { const [x, y] = trail.at(-1), next = r.shuffle(D).find(([a, b]) => g[y + b * 2]?.[x + a * 2] === '#' && x + a * 2 > 0 && y + b * 2 > 0 && x + a * 2 < W - 1 && y + b * 2 < H - 1); if (!next) { trail.pop(); continue } dig(x + next[0], y + next[1]); dig(x + next[0] * 2, y + next[1] * 2); trail.push([x + next[0] * 2, y + next[1] * 2]) }
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) if (g[y][x] === '#' && (x + y) % 2 && r.next() < num(me.loops)) dig(x, y)
  } else if (me.style === 'rooms') {
    const [lo, hi] = [clamp(Math.round(num(me.smallest, 3)), 2, 20), clamp(Math.round(num(me.biggest, 6)), 2, 40)]
    for (let i = 0; i < 300 && rooms.length < num(me.rooms, 8, 2, 60); i++) { const w = Math.min(r.whole(lo, hi), W - 3), h = Math.min(r.whole(lo, hi), H - 3), x = r.whole(1, W - w - 1), y = r.whole(1, H - h - 1); if (rooms.some((o) => x < o.x + o.w + 1 && o.x < x + w + 1 && y < o.y + o.h + 1 && o.y < y + h + 1)) continue; rooms.push({ x, y, w, h, cx: x + (w >> 1), cy: y + (h >> 1) }); for (let b = 0; b < h; b++) for (let a = 0; a < w; a++) dig(x + a, y + b) }
    if (rooms.length < 2) { rooms.length = 0; rooms.push({ x: 1, y: 1, w: 2, h: 2, cx: 1, cy: 1 }, { x: W - 3, y: H - 3, w: 2, h: 2, cx: W - 3, cy: H - 3 }); for (const o of rooms) for (let b = 0; b < 2; b++) for (let a = 0; a < 2; a++) dig(o.x + a, o.y + b) }
    rooms.sort((a, b) => a.cx - b.cx); const hall = (a, b) => { let [x, y] = [a.cx, a.cy]; const flip = r.next() < 0.5; const goX = () => { while (x !== b.cx) { x += Math.sign(b.cx - x); dig(x, y) } }, goY = () => { while (y !== b.cy) { y += Math.sign(b.cy - y); dig(x, y) } }; if (flip) { goX(); goY() } else { goY(); goX() } }
    for (let i = 1; i < rooms.length; i++) hall(rooms[i - 1], rooms[i])
    for (let i = 2; i < rooms.length; i++) if (r.next() < num(me.loops) * 3) hall(rooms[i], rooms[r.whole(0, i - 2)])
  } else {
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) if (r.next() > num(me.open, 0.45, 0.2, 0.6)) g[y][x] = '.'
    for (let n = 0; n < 5; n++) { const was = g.map((q) => [...q]); for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { let c = 0; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) if (was[y + b][x + a] === '#') c++; g[y][x] = c >= 5 ? '#' : '.' } }
    dig(W >> 1, H >> 1)
  }
  /** How far every open square is from one. */
  const spread = (x, y, shut = () => false) => { const far = new Map([[`${x},${y}`, 0]]), todo = [[x, y]]; for (let i = 0; i < todo.length; i++) { const [a, b] = todo[i], d = far.get(`${a},${b}`); for (const [p, q] of D) { const k = `${a + p},${b + q}`; if (g[b + q]?.[a + p] === '.' && !far.has(k) && !shut(a + p, b + q)) { far.set(k, d + 1); todo.push([a + p, b + q]) } } } return far }
  if (me.style === 'caves') { // Only the largest cave is kept, so nothing is cut off.
    const left = new Set(); g.forEach((q, y) => q.forEach((c, x) => { if (c === '.') left.add(`${x},${y}`) })); let best = new Map()
    while (left.size) { const f = spread(...[...left][0].split(',').map(Number)); if (f.size > best.size) best = f; for (const k of f.keys()) left.delete(k); left.delete([...left][0] ?? '') }
    g.forEach((q, y) => q.forEach((c, x) => { if (c === '.' && !best.has(`${x},${y}`)) q[x] = '#' }))
  }
  const open = []; g.forEach((q, y) => q.forEach((c, x) => { if (c === '.') open.push([x, y]) }))
  const last = (m) => [...m].sort((a, b) => b[1] - a[1])[0][0].split(',').map(Number), from = last(spread(...open[0])), far = spread(...from), goal = last(far), taken = new Set([from.join(), goal.join()])
  const marks = [], place = (n, letter, ok = () => true) => { for (const [x, y] of r.shuffle(open)) { if (n <= 0) break; if (taken.has(`${x},${y}`) || !ok(x, y)) continue; taken.add(`${x},${y}`); marks.push([x, y, letter]); n-- } }
  // A door goes where there's no way round it, with its key on the near side.
  const way = [goal]; while (way.at(-1).join() !== from.join()) { const [x, y] = way.at(-1), d = far.get(`${x},${y}`); way.push(D.map(([a, b]) => [x + a, y + b]).find(([a, b]) => far.get(`${a},${b}`) === d - 1)) } way.reverse()
  const doors = []; const n = clamp(Math.round(num(me.locks)), 0, 6)
  for (let i = 1; i <= n; i++) { const mid = Math.floor(way.length * i / (n + 1)); const spotAt = way.slice(Math.max(1, mid - 6), mid + 7).find(([x, y]) => { if (taken.has(`${x},${y}`)) return false; const narrow = (g[y][x - 1] === '#' && g[y][x + 1] === '#') || (g[y - 1][x] === '#' && g[y + 1][x] === '#'); return narrow && !spread(...from, (a, b) => a === x && b === y).has(goal.join()) }); if (!spotAt) continue; taken.add(spotAt.join()); doors.push(spotAt); marks.push([...spotAt, 'D']); const sizeNow = marks.length, near = spread(...from, (a, b) => a === spotAt[0] && b === spotAt[1]); place(1, 'K', (x, y) => near.has(`${x},${y}`)); if (marks.length === sizeNow) { marks.pop(); doors.pop() } }
  place(num(me.treasure, 6, 0, 500), 'o'); place(num(me.enemies, 4, 0, 500), 'E', (x, y) => (far.get(`${x},${y}`) ?? 0) > 5)
  for (const [x, y, c] of marks) g[y][x] = c
  g[from[1]][from[0]] = 'P'; g[goal[1]][goal[0]] = 'G'
  return extend(me, { W, H, rooms, start: { i: from[0], j: from[1] }, goal: { i: goal[0], j: goal[1] }, steps: far.get(goal.join()), route: way.map(([i, j]) => ({ i, j })), map: g.map((q) => q.join('')).join('\n') })
}
dungeon.spec = SPEC
