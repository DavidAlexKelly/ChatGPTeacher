// The lay of the land in a Maker game: hills, water, solid pieces and scenery.
// It's made from the plain data in crates/core/src/level.rs, and nothing in it
// ever does anything by itself. Every view uses the same shapes.
import { FACES, corners, shade } from 'kits/maker-shapes'
import { random } from 'kits/random'

// Most games have no level, and the library is big, so it's only fetched once
// there's something in a level to build with it.
let LIBRARY = {}, build = null
export async function library(level) {
  if (!build && (level?.objects?.length || level?.scenery?.length)) ({ LIBRARY, build } = await import('kits/maker-assets'))
}
const RAD = Math.PI / 180
const clamp = (n, a, b) => Math.min(b, Math.max(a, n))
const num = (v) => (Number.isFinite(+v) ? +v : 0)
const list = (v) => (Array.isArray(v) ? v : [])
const turned = (x, y, deg) => { const [s, c] = [Math.sin(deg * RAD), Math.cos(deg * RAD)]; return [x * c + y * s, -x * s + y * c] }
const FADE = 200 // How far past everything the land goes.

/** Groups that would look odd facing any way at all. The rest are turned by chance. */
const NEAT = new Set(['Homes and buildings', 'Castles and ruins', 'Paths, walls and bridges', 'Streets', 'Vehicles, parked', 'Parks, sports and fairs', 'Rooms and furniture'])

/** Works a level out. `things` are where the child's own start, so that
 * scenery keeps off them: { x, y, room, covers }. */
export function plan(level, view, things = []) {
  const side = view === 'side'
  const land = side || view === '3d' ? list(level?.land) : []
  const noise = random(5).noise
  function height(x, y = 0) {
    let h = 0
    for (const l of land) {
      const [w, d] = [Math.max(0.1, num(l.wide)) / 2, side || !num(l.long) ? Infinity : num(l.long) / 2]
      const [a, b] = [Math.abs(x - num(l.x)), d === Infinity ? 0 : Math.abs(y - num(l.y))]
      if (a >= w || b >= d) continue
      if (l.shape === 'plateau') h += num(l.height) * Math.min(1, Math.min(w - a, d - b) / Math.max(0.05, num(l.edge)))
      else if (l.shape === 'rough') h += num(l.height) * noise(x / 9 + 40, y / 9 + 40, 3) * Math.min(1, Math.min(w - a, d - b) / Math.min(6, w))
      else { const q = (a / w) ** 2 + (b / d) ** 2; if (q < 1) h += num(l.height) * (1 - q) ** 2 }
    }
    return h
  }
  const solids = []
  const solid = (shape, at, w, l, t, direction) => {
    // It looks enough like a thing for the engine to bump into.
    const s = { level: true, shape, gone: false, me: { x: at.x, y: side ? at.z : at.y, height: side ? 0 : at.z, direction, size: 1, visible: true }, kind: { about: { solid: true, size: { wide: w, long: l, tall: t } }, code: {} } }
    s.reach = Math.hypot(w, l) / 2
    solids.push(s)
  }
  const pieces = list(level?.pieces).flatMap((p) => Array.from({ length: clamp(Math.round(num(p.repeat?.times)), 1, 300) }, (_, i) => {
    const [x, y] = [num(p.x) + i * num(p.repeat?.x), num(p.y) + i * num(p.repeat?.y)]
    const up = num(p.height) + i * num(p.repeat?.height)
    // `z` is how high its bottom is, in every view.
    const z = side ? y + up : view === 'top' ? 0 : height(x, y) + up
    const one = { ...p, x, y, z, wide: Math.max(0.1, num(p.wide)), long: p.shape === 'round' ? Math.max(0.1, num(p.wide)) : Math.max(0.1, num(p.long)), tall: Math.max(0.05, num(p.tall)), direction: num(p.direction) }
    solid(p.shape, one, one.wide, one.long, one.tall, side ? (Math.sin(one.direction * RAD) < 0 ? 270 : 90) : one.direction)
    return one
  }))
  const custom = list(level?.custom)
  /** Which way it's really turned. From the side, long things run along the screen and the rest face you. */
  const facing = (made, direction) => (!side ? direction : made.along ? (Math.sin(direction * RAD) < 0 ? 270 : 90) : 180)
  /** Makes what's solid about a thing from the library solid. */
  const firm = (it) => {
    // Ramps come first, as they're the way up onto the rest.
    for (const q of [...it.made.solids].sort((a, b) => (b.shape === 'ramp') - (a.shape === 'ramp'))) {
      // From the side there's no going round it, and from above no going over.
      if (q.when === (side ? 2 : 3) && view !== '3d') continue
      if (view === 'top' && q.z * it.size > 1.5) continue
      const [x, y] = turned(q.x * it.size, q.y * it.size, it.turn), turn = it.turn + q.turn
      const [w, l, t] = [q.w * it.size, q.l * it.size, q.t * it.size], [s, c] = [Math.sin(turn * RAD), Math.cos(turn * RAD)]
      const at = { x: it.x + x, y: it.y + y, z: it.z + q.z * it.size }
      if (!side) solid(q.shape, at, w, l, t, turn)
      else solid(q.shape === 'ramp' && Math.abs(s) < 0.5 ? 'block' : q.shape, at, Math.abs(w * c) + Math.abs(l * s), 1, t, s < 0 ? 270 : 90)
    }
  }
  const objects = list(build && level?.objects).flatMap((o) => Array.from({ length: clamp(Math.round(num(o.repeat?.times)), 1, 200) }, (_, i) => {
    const [x, y] = [num(o.x) + i * num(o.repeat?.x), num(o.y) + i * num(o.repeat?.y)], up = num(o.height) + i * num(o.repeat?.height)
    const [size, spec] = [clamp(num(o.size) || 1, 0.1, 10), LIBRARY[o.kind]]
    // One that builds itself to size gets more windows, not bigger ones.
    const grow = spec?.fits ? size : 1, dim = (k) => (num(o[k]) || (grow === 1 ? 0 : spec[k])) * grow
    const made = build(o.kind, { wide: dim('wide'), long: dim('long'), tall: dim('tall'), colour: o.colour, trim: o.trim, style: o.style, seed: `${x}:${y}` }, custom)
    const it = { kind: o.kind, made, x, y, size: size / grow, turn: facing(made, num(o.direction)), firm: !!o.solid }
    const [a, b] = turned(0, (made.long * it.size) / 2, it.turn)
    // A bridge rests on the land at its ends, however deep it is between them.
    const land = made.over ? Math.max(height(x + a, y + b), height(x - a, y - b)) : height(x, y)
    it.z = side ? Math.max(made.sky ? y : height(x), y) + up : view === 'top' ? 0 : land + up
    if (it.firm) firm(it)
    return it
  }))
  const near = ([x, y], a, b) => { const [dx, dy] = [b.x - a.x, b.y - a.y]; const t = clamp(((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1), 0, 1); return Math.hypot(x - a.x - t * dx, y - a.y - t * dy) }
  const free = (x, y, r) => {
    if (side) return true
    if (list(level.surfaces).some((s) => { const p = list(s.points), w = num(s.wide) / 2; return p.length > 1 ? p.some((a, i) => i && near([x, y], p[i - 1], a) < w + r) : p[0] && s.paint !== 'speckled' && ((x - p[0].x) / (w + r)) ** 2 + ((y - p[0].y) / (num(s.long) / 2 + r)) ** 2 < 1 })) return false
    if (list(level.water).some((w) => (view === 'top' || height(x, y) < num(w.height)) && Math.abs(x - num(w.x)) < num(w.wide) / 2 + r && Math.abs(y - num(w.y)) < num(w.long) / 2 + r)) return false
    if (pieces.some((p) => { const [a, b] = turned(x - p.x, y - p.y, -p.direction); return Math.abs(a) < p.wide / 2 + r && Math.abs(b) < p.long / 2 + r })) return false
    if (objects.some((o) => { if (o.made.away) return false; const [a, b] = turned(x - o.x, y - o.y, -o.turn); return Math.abs(a) < (o.made.wide * o.size) / 2 + r && Math.abs(b) < (o.made.long * o.size) / 2 + r })) return false
    return !things.some((t) => (t.covers ? t.covers(x, y) : Math.hypot(x - t.x, y - t.y) < t.room + r + 0.5))
  }
  const big = [] // Houses and such, which mustn't stand inside each other.
  const scenery = list(build && level?.scenery).flatMap((g, n) => {
    const out = [], one = !num(g.wide) && !num(g.long)
    for (let i = 0; i < clamp(Math.round(num(g.many)), 1, 200); i++) {
      // Each has chances of its own, so moving one thing doesn't move them all.
      const r = random(`${n}:${i}:${g.kind}`), size = clamp(num(g.size) || 1, 0.1, 10) * (one ? 1 : r.between(0.8, 1.25))
      const made = build(g.kind, { colour: g.colour, seed: i % 5 }, custom)
      const turn = facing(made, one || NEAT.has(LIBRARY[g.kind]?.group) ? 180 : r.between(0, 360)), room = (Math.max(made.wide, made.long) * made.trunk * size) / 2
      for (let t = 0; t < 12; t++) {
        const x = num(g.x) + r.between(-0.5, 0.5) * num(g.wide), y = num(g.y) + (side && !made.sky ? 0 : r.between(-0.5, 0.5) * num(g.long))
        if (!one && !made.away && (!free(x, y, room) || (!side && big.some((b) => b.room + room > 2 && Math.hypot(b.x - x, b.y - y) < b.room + room)))) continue
        const z = side ? (made.sky ? y : Math.max(height(x), y)) : view === 'top' ? 0 : height(x, y) + (made.sky ? 14 + r.between(0, 6) : 0)
        const it = { kind: g.kind, made, x, y, z, size, turn }
        if (g.solid && !side && !made.sky) firm(it)
        if (room > 0.8 && !made.away) big.push({ x, y, room })
        out.push(it)
        break
      }
    }
    return out
  })
  // How far it all reaches, so there's fine detail only where it's needed.
  const box = [Infinity, Infinity, -Infinity, -Infinity]
  const take = (x, y, w = 0, l = w) => { box[0] = Math.min(box[0], x - w); box[1] = Math.min(box[1], y - l); box[2] = Math.max(box[2], x + w); box[3] = Math.max(box[3], y + l) }
  for (const l of [...land, ...list(level?.water)]) take(num(l.x), num(l.y), num(l.wide) / 2, num(l.long) / 2)
  for (const s of list(level?.surfaces)) for (const p of list(s.points)) take(num(p.x), num(p.y), num(s.wide) / 2, Math.max(num(s.wide), num(s.long)) / 2)
  const painted = [...box]
  for (const p of pieces) { const [s, c] = [Math.abs(Math.sin(p.direction * RAD)), Math.abs(Math.cos(p.direction * RAD))]; take(p.x, p.y, (p.wide * c + p.long * s) / 2, (p.wide * s + p.long * c) / 2) }
  for (const t of things) take(t.x, t.y, t.room)
  for (const s of [...objects, ...scenery]) if (!s.made.away) take(s.x, s.y, Math.max(1, (Math.max(s.made.wide, s.made.long) * s.size) / 2 - 1))
  return { level, view, land, height, solids, pieces, objects, scenery, painted, box: box[0] <= box[2] ? box : [-10, -10, 10, 10] }
}

// ---- drawing on a canvas ----

/** One face of a piece, or a bit of ground: w by h dots, with `s` dots to a step. */
function pattern(pen, kind, colour, x, y, w, h, s) {
  pen.fillStyle = colour
  pen.fillRect(x, y, w, h)
  const [dark, light] = [shade(colour, 0.8), shade(colour, 1.14)]
  pen.save()
  pen.beginPath()
  pen.rect(x, y, w, h)
  pen.clip()
  const rows = (tall, f) => { for (let i = 0; i * tall < h; i++) f(i, y + h - (i + 1) * tall) }
  if (kind === 'bricks' || kind === 'stone') {
    const [b, t] = kind === 'bricks' ? [s, s * 0.5] : [s * 1.6, s * 0.8]
    pen.fillStyle = dark
    const line = Math.max(1, s * 0.05)
    rows(t, (i, at) => { pen.fillRect(x, at, w, line); for (let c = i % 2 ? b / 2 : 0; c < w; c += b) pen.fillRect(x + c, at, line, t) })
  } else if (kind === 'planks') {
    pen.fillStyle = dark
    rows(s * 0.6, (i, at) => { pen.fillRect(x, at, w, Math.max(1, s * 0.05)); pen.fillRect(x + ((i * 1.7 * s) % Math.max(w, 1)), at, Math.max(1, s * 0.05), s * 0.6) })
  } else if (kind === 'windows') {
    for (let r = 0; (r + 1) * s * 1.6 <= h; r++) for (let c = 0; (c + 1) * s * 1.3 <= w; c++) { pen.fillStyle = (r * 7 + c * 3) % 5 < 2 ? '#ffe8a3' : '#9ec5e8'; pen.fillRect(x + (w % (s * 1.3)) / 2 + c * s * 1.3 + s * 0.3, y + h - (r + 1) * s * 1.6 + s * 0.35, s * 0.7, s * 0.9) }
  } else if (kind === 'stripes') {
    pen.fillStyle = light
    for (let c = -h; c < w; c += s) { pen.beginPath(); pen.moveTo(x + c, y + h); pen.lineTo(x + c + s / 2, y + h); pen.lineTo(x + c + s / 2 + h, y); pen.lineTo(x + c + h, y); pen.fill() }
  } else if (kind === 'tiles') {
    pen.fillStyle = dark
    for (let r = 0; r * s < h; r++) for (let c = 0; c * s < w; c++) if ((r + c) % 2) pen.fillRect(x + c * s, y + r * s, s, s)
  } else if (kind === 'speckled') {
    const r = random(3)
    for (let i = 0; i < Math.min(3000, (w * h) / (s * s) * 2.5); i++) { pen.fillStyle = i % 2 ? dark : light; pen.fillRect(x + r.next() * w, y + r.next() * h, s * 0.14, s * 0.1) }
  }
  pen.restore()
}
/** The paths and patches, seen from above. X and Y turn steps into dots. */
function paintGround(pen, level, X, Y, s) {
  for (const p of list(level.surfaces)) {
    const at = list(p.points)
    if (!at.length) continue
    pen.save()
    pen.lineCap = pen.lineJoin = 'round'
    if (at.length === 1) {
      const [w, l] = [num(p.wide), num(p.long) || num(p.wide)]
      pen.beginPath()
      pen.ellipse(X(at[0].x), Y(at[0].y), w / 2 * s, l / 2 * s, 0, 0, 7)
      pen.clip()
      pattern(pen, p.paint, p.colour, X(at[0].x) - w / 2 * s, Y(at[0].y) - l / 2 * s, w * s, l * s, s)
    } else {
      const line = (colour, wide, dash = []) => { pen.strokeStyle = colour; pen.lineWidth = wide * s; pen.setLineDash(dash); pen.beginPath(); at.forEach((q, i) => pen[i ? 'lineTo' : 'moveTo'](X(q.x), Y(q.y))); pen.stroke() }
      const w = num(p.wide)
      line(shade(p.colour, 0.85), w)
      line(p.colour, Math.max(w * 0.6, w - 0.4))
      pen.lineCap = 'butt'
      if (p.paint === 'road') line('#ffffff', Math.min(0.3, w * 0.06), [s * 1.5, s * 1.5])
      else if (p.paint === 'planks') line(shade(p.colour, 0.7), w * 0.94, [s * 0.08, s * 0.7])
      else if (p.paint === 'tiles') line(shade(p.colour, 0.85), w * 0.8, [s, s])
      else if (p.paint === 'speckled') at.slice(1).forEach((q, i) => {
        const a = at[i], r = random(i + 7), far = Math.hypot(q.x - a.x, q.y - a.y)
        for (let k = 0; k < Math.min(1500, far * w * 1.6); k++) {
          const [t, off] = [r.next(), r.between(-0.42, 0.42) * w]
          pen.fillStyle = shade(p.colour, k % 2 ? 0.87 : 1.1)
          pen.fillRect(X(a.x + (q.x - a.x) * t - ((q.y - a.y) / (far || 1)) * off), Y(a.y + (q.y - a.y) * t + ((q.x - a.x) / (far || 1)) * off), s * 0.16, s * 0.12)
        }
      })
    }
    pen.restore()
  }
}
/** The outside of some dots, going round anticlockwise. */
function hull(dots) {
  const p = [...dots].sort((a, b) => a[0] - b[0] || a[1] - b[1]), half = (all) => { const out = []; for (const d of all) { while (out.length > 1 && (out.at(-1)[0] - out.at(-2)[0]) * (d[1] - out.at(-2)[1]) - (out.at(-1)[1] - out.at(-2)[1]) * (d[0] - out.at(-2)[0]) <= 0) out.pop(); out.push(d) } out.pop(); return out }
  return [...half(p), ...half(p.reverse())]
}
const flats = new WeakMap()
/** How near something on a round shape has to be to show in front of it. */
const NEAR = { cone: 0.5, pyramid: 0.5, dome: 0.7, ball: 0.75, post: 0.9 }
/** What a thing from the library looks like from the side or from above, in
 * steps from where it stands: { all: [{ colour, dots, ... }], box }. */
function flatten(made, side, turn) {
  if (!flats.has(made)) flats.set(made, new Map())
  const key = `${side}${turn}`, had = flats.get(made).get(key)
  if (had) return had
  const box = [0, 0, 0, 0], all = made.shapes.map((q) => {
    const at = corners(q).map(([x, y, z]) => [...turned(x, y, turn), z]), on = at.map(([x, y, z]) => [x, side ? z : y])
    for (const [x, y] of on) { box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], y); box[2] = Math.max(box[2], x); box[3] = Math.max(box[3], y) }
    const middle = at.reduce((n, p) => n + p[1], 0) / at.length, one = { near: side ? (middle - Math.min(...at.map((p) => p[1]))) * (NEAR[q.s] ?? 1) - middle + (q.over ?? 0) : Math.max(...at.map((p) => p[2])) + (q.over ?? 0), glass: q.glass, colour: q.c }
    if (q.s === 'ring') return { ...one, thick: q.l, line: on.map(([x, y], i) => { const [cx, cy] = [(on[0][0] + on[12][0]) / 2, (on[0][1] + on[12][1]) / 2], k = 1 - q.l / Math.max(q.w, 0.01); return [cx + (x - cx) * k, cy + (y - cy) * k] }) }
    if (!FACES[q.s]) return { ...one, faces: [{ dots: hull(on), colour: q.c }], round: true }
    return { ...one, faces: FACES[q.s].flatMap((f) => {
      const dots = f.map((i) => on[i])
      if (dots.reduce((n, d, i) => { const e = dots[(i + 1) % dots.length]; return n + d[0] * e[1] - d[1] * e[0] }, 0) < 1e-6) return []
      const [a, b, c] = f.map((i) => at[i]), [u, v] = [b.map((n, i) => n - a[i]), c.map((n, i) => n - a[i])]
      const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], far = Math.hypot(...n) || 1
      return [{ dots, colour: shade(q.c, side ? 1 + (n[2] / far) * 0.14 - (n[0] / far) * 0.1 : 0.82 + (n[2] / far) * 0.18 - (n[0] / far) * 0.12) }]
    }) }
  }).sort((a, b) => a.near - b.near)
  const out = { all, box }
  flats.get(made).set(key, out)
  return out
}
const trace = (pen, dots, s) => { dots.forEach(([x, y], i) => pen[i ? 'lineTo' : 'moveTo'](x * s, -y * s)); pen.closePath() }
function drawShapes(pen, { all }, s, side) {
  if (!side) {
    pen.save()
    pen.translate(s * 0.14, s * 0.2)
    pen.fillStyle = '#0003'
    pen.beginPath()
    for (const q of all) if (q.faces) trace(pen, hull(q.faces.flatMap((f) => f.dots)), s)
    pen.fill()
    pen.restore()
  }
  pen.lineJoin = 'round'
  for (const q of all) {
    pen.globalAlpha = q.glass ? 0.6 : 1
    if (q.line) { pen.strokeStyle = q.colour; pen.lineWidth = q.thick * s; pen.beginPath(); trace(pen, q.line, s); pen.stroke(); continue }
    for (const f of q.faces) {
      // A thin line in its own colour hides the joins.
      pen.fillStyle = pen.strokeStyle = f.colour
      pen.lineWidth = 0.6
      pen.beginPath()
      trace(pen, f.dots, s)
      pen.fill()
      if (!q.glass && !q.round) pen.stroke()
    }
  }
  pen.globalAlpha = 1
}
// Pictures of them, so that hundreds can be drawn every frame.
let prints = new Map()
/** Draws one. `x`, `y` are the dots where it stands. */
function drawOne(pen, it, x, y, s, side, sharp) {
  // From above, turning a picture in 24 steps is near enough.
  const turn = side ? it.turn : Math.round(it.turn / 15) * 15, flat = flatten(it.made, side, turn), [x0, y0, x1, y1] = flat.box
  const k = s * it.size, fine = Math.pow(1.3, Math.ceil(Math.log(Math.max(0.5, k * sharp)) / Math.log(1.3)))
  const [w, h] = [Math.ceil((x1 - x0) * fine) + 4 + Math.ceil(fine * 0.3), Math.ceil((y1 - y0) * fine) + 4 + Math.ceil(fine * 0.3)]
  if (w * h > 1.5e6) { pen.save(); pen.translate(x, y); drawShapes(pen, flat, k, side); pen.restore(); return }
  let print = prints.get(flat)
  if (print?.fine !== fine) {
    // Browsers only let a page have so many dots of canvas.
    if (prints.size > 300) prints = new Map()
    print = { fine, canvas: canvasOf(w, h) }
    const q = print.canvas.getContext('2d')
    q.translate(2 - x0 * fine, 2 + y1 * fine)
    drawShapes(q, flat, fine, side)
    prints.set(flat, print)
  }
  const z = k / fine
  pen.drawImage(print.canvas, x - (2 - x0 * fine) * z, y - (2 + y1 * fine) * z, w * z, h * z)
}

/** Everything in the level that's flat: from the side, or from above. */
export function drawFlat(pen, p, { X, Y, scale: s, w, h }) {
  const { level } = p, side = p.view === 'side', sharp = pen.getTransform?.()?.a ?? 1
  if (!level) return
  const wide = (q) => Math.max(q.made.wide, q.made.long) * q.size + 2
  const seen = (x, r) => X(x) > -r * s && X(x) < w + r * s
  if (!side) {
    paintGround(pen, level, X, Y, s)
    for (const q of list(level.water)) {
      pen.fillStyle = q.colour
      pen.beginPath()
      pen.roundRect?.(X(num(q.x) - num(q.wide) / 2), Y(num(q.y) + num(q.long) / 2), num(q.wide) * s, num(q.long) * s, Math.min(num(q.wide), num(q.long)) * 0.3 * s)
      if (!pen.roundRect) pen.rect(X(num(q.x) - num(q.wide) / 2), Y(num(q.y) + num(q.long) / 2), num(q.wide) * s, num(q.long) * s)
      pen.fill()
      pen.strokeStyle = shade(q.colour, 1.25)
      pen.lineWidth = s * 0.12
      pen.stroke()
    }
    for (const q of p.pieces) {
      if (!seen(q.x, Math.max(q.wide, q.long))) continue
      pen.save()
      pen.translate(X(q.x), Y(q.y))
      pen.rotate(q.direction * RAD)
      const [a, b] = [q.wide * s, q.long * s]
      pen.fillStyle = '#0003'
      pen.beginPath()
      if (q.shape === 'round') pen.arc(s * 0.12, s * 0.18, a / 2, 0, 7)
      else pen.rect(-a / 2 + s * 0.12, -b / 2 + s * 0.18, a, b)
      pen.fill()
      if (q.shape === 'round') { pen.beginPath(); pen.arc(0, 0, a / 2, 0, 7); pen.clip() }
      pattern(pen, q.pattern === 'grassy' || q.pattern === 'windows' ? 'plain' : q.pattern, q.colour, -a / 2, -b / 2, a, b, s)
      pen.strokeStyle = shade(q.colour, 0.7)
      pen.lineWidth = s * 0.1
      if (q.shape === 'round') { pen.beginPath(); pen.arc(0, 0, a / 2, 0, 7); pen.stroke() } else pen.strokeRect(-a / 2, -b / 2, a, b)
      pen.restore()
    }
    for (const q of [...p.objects, ...p.scenery]) if (seen(q.x, wide(q)) && Y(q.y) > -wide(q) * s && Y(q.y) < h + wide(q) * s) drawOne(pen, q, X(q.x), Y(q.y), s, false, sharp)
    return
  }
  // From the side. Far things first, then the land, then what's solid.
  const line = (from, to, close) => { pen.beginPath(); for (let x = from; ; x = Math.min(to, x + 6)) { pen[x === from ? 'moveTo' : 'lineTo'](x, Y(p.height(X.back(x)))); if (x >= to) break } if (close !== undefined) { pen.lineTo(to, close); pen.lineTo(from, close); pen.closePath() } }
  const [behind, far] = [[...p.objects.filter((o) => !o.firm), ...p.scenery], (q) => q.made.away]
  for (const q of behind) if (far(q) && seen(q.x, wide(q))) { pen.globalAlpha = q.made.sky ? 0.9 : 0.55; drawOne(pen, q, X(q.x), Y(q.z), s, true, sharp) }
  // Land far off, or the mountains would float above a pit.
  if (Y(0) < h) { pen.globalAlpha = 0.45; pen.fillStyle = shade(level.ground, 0.9); pen.fillRect(0, Y(0), w, h - Y(0)) }
  pen.globalAlpha = 1
  for (const q of list(level.water)) {
    const [a, b] = [Math.max(0, X(num(q.x) - num(q.wide) / 2)), Math.min(w, X(num(q.x) + num(q.wide) / 2))]
    if (b <= a) continue
    pen.fillStyle = q.colour
    pen.globalAlpha = 0.85
    pen.fillRect(a, Y(num(q.height)), b - a, Math.max(0, h - Y(num(q.height))))
    pen.globalAlpha = 1
    pen.fillStyle = shade(q.colour, 1.3)
    pen.fillRect(a, Y(num(q.height)), b - a, s * 0.1)
  }
  for (const q of behind) if (!far(q) && seen(q.x, wide(q))) drawOne(pen, q, X(q.x), Y(q.z) + 2, s, true, sharp)
  line(0, w, h + 5)
  pen.fillStyle = shade(level.ground, 0.72)
  pen.fill()
  pen.lineWidth = s * 0.5
  pen.lineJoin = 'round'
  pen.save()
  pen.translate(0, s * 0.24)
  line(0, w)
  pen.strokeStyle = level.ground
  pen.stroke()
  for (const q of list(level.surfaces)) {
    const at = list(q.points).map((c) => num(c.x)), wide = q.points.length > 1 ? 0 : num(q.wide) / 2
    const [a, b] = [Math.max(0, X(Math.min(...at) - wide)), Math.min(w, X(Math.max(...at) + wide))]
    if (b <= a) continue
    line(a, b)
    pen.strokeStyle = q.colour
    pen.stroke()
  }
  pen.restore()
  for (const q of p.pieces) {
    if (!seen(q.x, q.wide)) continue
    const [a, t] = [q.wide * s, q.tall * s], [x, y] = [X(q.x) - a / 2, Y(q.z) - t]
    pen.save()
    if (q.shape === 'ramp') { const left = Math.sin(q.direction * RAD) < 0; pen.beginPath(); pen.moveTo(x, y + t); pen.lineTo(x + a, y + t); pen.lineTo(left ? x : x + a, y); pen.closePath(); pen.clip() }
    else if (q.shape === 'round') { pen.beginPath(); const r = Math.min(a, t, s) * 0.3; pen.roundRect ? pen.roundRect(x, y, a, t, r) : pen.rect(x, y, a, t); pen.clip() }
    if (q.pattern === 'grassy') { pattern(pen, 'speckled', '#8a5a3b', x, y, a, t, s); pen.fillStyle = q.colour; pen.fillRect(x, y, a, Math.min(t, s * 0.35)) } else {
      pattern(pen, q.pattern, q.colour, x, y, a, t, s)
      pen.fillStyle = '#fff4'
      pen.fillRect(x, y, a, Math.max(2, s * 0.08))
    }
    pen.restore()
  }
  for (const q of p.objects) if (q.firm && seen(q.x, wide(q))) drawOne(pen, q, X(q.x), Y(q.z), s, true, sharp)
}

// ---- in 3D ----

/** Joins shapes that share a colour into one, which is far quicker to draw. */
function joined(THREE, all) {
  const out = new THREE.BufferGeometry()
  for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2]]) {
    const total = all.reduce((n, g) => n + g.attributes[name].array.length, 0), array = new Float32Array(total)
    let at = 0
    for (const g of all) { array.set(g.attributes[name].array, at); at += g.attributes[name].array.length }
    out.setAttribute(name, new THREE.BufferAttribute(array, size))
  }
  for (const g of all) g.dispose()
  return out
}
function wedge(THREE, w, l, t) {
  const [x, z] = [w / 2, l / 2], s = Math.hypot(l, t)
  const [A, B, C, D, E, F] = [[-x, 0, z], [x, 0, z], [x, 0, -z], [-x, 0, -z], [-x, t, -z], [x, t, -z]]
  const faces = [[A, B, F, [0, 0], [w, 0], [w, s]], [A, F, E, [0, 0], [w, s], [0, s]], [C, D, E, [0, 0], [w, 0], [w, t]], [C, E, F, [0, 0], [w, t], [0, t]], [B, C, F, [0, 0], [l, 0], [l, t]], [D, A, E, [0, 0], [l, 0], [0, t]]]
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(faces.flatMap((f) => f.slice(0, 3).flat()), 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(faces.flatMap((f) => f.slice(3).flat()), 2))
  g.computeVertexNormals()
  return g
}
function free(o) { o.traverse((m) => { m.geometry?.dispose(); for (const x of [m.material].flat()) { x?.map?.dispose(); x?.dispose?.() } if (m.isInstancedMesh) m.dispose() }) }
const canvasOf = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h })

/** The ground, as one sheet. It's fine where there's something to see. */
export function ground3d(THREE, p, colour) {
  const { painted, land, height, level } = p
  const flat = !land.length, bare = painted[0] > painted[2]
  const [x0, y0, x1, y1] = bare ? [-10, -10, 10, 10] : [painted[0] - 1, painted[1] - 1, painted[2] + 1, painted[3] + 1]
  const lines = (a, b, k, long) => {
    const cell = flat ? b - a : Math.max(0.4, (b - a) / 150)
    const at = new Set([a - FADE, a, b, b + FADE])
    for (let v = a; v < b; v += cell) at.add(v)
    // A line on each edge of a cliff keeps it sharp.
    for (const l of land) if (l.shape === 'plateau' && num(l[long])) for (const s of [-1, 1]) for (const e of [0, Math.max(0.05, num(l.edge))]) at.add(num(l[k]) + s * Math.max(0, num(l[long]) / 2 - e))
    return [...at].sort((m, n) => m - n)
  }
  const [xs, ys] = [lines(x0, x1, 'x', 'wide'), lines(y0, y1, 'y', 'long')]
  const spot = new Float32Array(xs.length * ys.length * 3), uv = new Float32Array(xs.length * ys.length * 2), index = []
  ys.forEach((y, j) => xs.forEach((x, i) => {
    const n = j * xs.length + i
    spot.set([x, height(x, y), -y], n * 3)
    uv.set([(x - x0) / (x1 - x0), (y - y0) / (y1 - y0)], n * 2)
    if (i && j) index.push(n - xs.length - 1, n - xs.length, n, n - xs.length - 1, n, n - 1)
  }))
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(spot, 3))
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  g.setIndex(index)
  g.computeVertexNormals()
  // Steep sides show some earth.
  const tints = new Float32Array(spot.length), up = g.attributes.normal
  for (let i = 0; i < up.count; i++) { const k = clamp((0.86 - up.getY(i)) * 3, 0, 1); tints.set([1 - k * 0.3, 1 - k * 0.42, 1 - k * 0.5], i * 3) }
  g.setAttribute('color', new THREE.BufferAttribute(tints, 3))
  let map = null
  if (list(level.surfaces).length) {
    const s = Math.min(40, 2048 / Math.max(x1 - x0, y1 - y0)), c = canvasOf(Math.ceil((x1 - x0) * s), Math.ceil((y1 - y0) * s)), pen = c.getContext('2d')
    pen.fillStyle = colour
    pen.fillRect(0, 0, c.width, c.height)
    paintGround(pen, level, (x) => (x - x0) * s, (y) => (y1 - y) * s, s)
    map = new THREE.CanvasTexture(c)
    map.colorSpace = THREE.SRGBColorSpace
    map.anisotropy = 4
  }
  const mesh = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ map, color: map ? '#ffffff' : colour, vertexColors: true }))
  mesh.receiveShadow = true
  const all = new THREE.Group()
  all.add(mesh)
  for (const w of list(level.water)) {
    const sheet = new THREE.Mesh(new THREE.PlaneGeometry(num(w.wide), num(w.long) || num(w.wide)).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: w.colour, transparent: true, opacity: 0.82, roughness: 0.15 }))
    sheet.position.set(num(w.x), num(w.height), -num(w.y))
    all.add(sheet)
  }
  // Pieces, joined up by how they look.
  const looks = new Map()
  const put = (pat, tone, g) => { const k = `${pat}|${tone}`; looks.set(k, [...(looks.get(k) ?? []), g.index ? g.toNonIndexed() : g]) }
  for (const q of p.pieces) {
    const place = (g, up = 0) => g.applyMatrix4(new THREE.Matrix4().makeRotationY(-q.direction * RAD).setPosition(q.x, q.z + up, -q.y))
    const make = (pat, tone, t, up, more = 0) => {
      let g
      if (q.shape === 'ramp') g = wedge(THREE, q.wide, q.long, q.tall)
      else if (q.shape === 'round') { g = new THREE.CylinderGeometry(q.wide / 2 + more, q.wide / 2 + more, t, 28).translate(0, t / 2, 0); const u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * Math.round(q.wide * 3.14), u.getY(i) * t) } else {
        g = new THREE.BoxGeometry(q.wide + more, t, q.long + more).translate(0, t / 2, 0)
        const [u, n] = [g.attributes.uv, g.attributes.normal]
        for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * (Math.abs(n.getX(i)) > 0.5 ? q.long : q.wide), u.getY(i) * (Math.abs(n.getY(i)) > 0.5 ? q.long : t))
      }
      put(pat, tone, place(g, up))
    }
    if (q.pattern === 'grassy' && q.shape !== 'ramp') { make('speckled', '#8a5a3b', q.tall, 0); const t = Math.min(0.3, q.tall * 0.5); make('plain', q.colour, t, q.tall - t + 0.01, 0.06) } else make(q.pattern === 'grassy' ? 'plain' : q.pattern, q.colour, q.tall, 0)
  }
  for (const [k, gs] of looks) {
    const [pat, tone] = k.split('|')
    let map = null
    if (pat !== 'plain') {
      // Tiles of 4 by 4 steps repeat without a join. Windows need their own.
      const [a, b] = pat === 'windows' ? [5.2, 4.8] : pat === 'stone' ? [4.8, 4.8] : pat === 'planks' ? [6, 6] : [4, 4], c = canvasOf(256, 256), pen = c.getContext('2d')
      pen.scale(256 / (a * 32), 256 / (b * 32))
      pattern(pen, pat, tone, 0, 0, a * 32, b * 32, 32)
      map = new THREE.CanvasTexture(c)
      map.wrapS = map.wrapT = THREE.RepeatWrapping
      map.repeat.set(1 / a, 1 / b)
      map.colorSpace = THREE.SRGBColorSpace
      map.anisotropy = 4
    }
    const mesh = new THREE.Mesh(joined(THREE, gs), new THREE.MeshStandardMaterial({ map, color: map ? '#ffffff' : tone, roughness: 0.85 }))
    mesh.castShadow = mesh.receiveShadow = true
    all.add(mesh)
  }
  return { object: all, mesh, free: () => free(all) }
}

/** A unit shape, standing on its bottom. Small ones need less detail. */
function unit(THREE, s, fine, thick) {
  if (s === 'ball') return new THREE.SphereGeometry(0.5, [6, 10, 18][fine], [4, 7, 12][fine]).translate(0, 0.5, 0)
  if (s === 'dome') return new THREE.SphereGeometry(1, [8, 12, 20][fine], [3, 5, 8][fine], 0, Math.PI * 2, 0, Math.PI / 2).scale(0.5, 1, 0.5)
  if (s === 'cone') return new THREE.ConeGeometry(0.5, 1, [6, 12, 20][fine]).translate(0, 0.5, 0)
  if (s === 'post') return new THREE.CylinderGeometry(0.5, 0.5, 1, [6, 12, 24][fine]).translate(0, 0.5, 0)
  if (s === 'pyramid') return new THREE.ConeGeometry(Math.SQRT1_2, 1, 4).rotateY(Math.PI / 4).translate(0, 0.5, 0)
  if (s === 'ring') return new THREE.TorusGeometry(0.5 - thick / 2, thick / 2, 8, [16, 24, 40][fine]).translate(0, 0.5, 0)
  if (s === 'wedge') return wedge(THREE, 1, 1, 1)
  if (s === 'roof') { const g = new THREE.CylinderGeometry(1, 1, 1, 3).rotateX(-Math.PI / 2); g.computeBoundingBox(); const { min, max } = g.boundingBox; return g.translate(0, -min.y, 0).scale(1 / (max.x - min.x), 1 / (max.y - min.y), 1) }
  return new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0)
}
/** Everything from the library: one mesh for each shape, however many there are. */
export function scenery3d(THREE, p) {
  const all = new THREE.Group(), groups = new Map(), items = [...p.objects, ...p.scenery]
  // Very many at once are drawn more plainly.
  const crowded = items.reduce((n, it) => n + it.made.shapes.length, 0) > 3000
  for (const it of items) for (const q of it.made.shapes) {
    const big = Math.max(q.w, q.l) * it.size, fine = ['box', 'wedge', 'roof', 'pyramid'].includes(q.s) ? 1 : Math.max(0, (big < 0.45 ? 0 : big < 2.2 ? 1 : 2) - (crowded ? 1 : 0)), thick = q.s === 'ring' ? +clamp(q.l / q.w, 0.02, 0.45).toFixed(2) : 0
    const k = [q.s, fine, thick, it.made.flat, q.glow ? q.c : '', !!q.glass, it.made.away, it.kind === 'cloud'].join('|')
    if (!groups.has(k)) groups.set(k, { q, it, fine, thick, some: [] })
    groups.get(k).some.push([it, q])
  }
  const at = new THREE.Object3D(), part = new THREE.Object3D(), both = new THREE.Matrix4(), tone = new THREE.Color()
  part.rotation.order = 'YXZ'
  for (const { q, it, fine, thick, some } of groups.values()) {
    const m = new THREE.InstancedMesh(unit(THREE, q.s, fine, thick), new THREE.MeshStandardMaterial({ roughness: 0.9, side: q.s === 'dome' ? THREE.DoubleSide : THREE.FrontSide, flatShading: it.made.flat || q.s === 'pyramid' || q.s === 'roof', ...(q.glow && { emissive: q.c, emissiveIntensity: 0.6 }), ...(q.glass && { transparent: true, opacity: 0.5, depthWrite: false }) }), some.length)
    some.forEach(([o, s], i) => {
      at.position.set(o.x, o.z, -o.y)
      at.rotation.y = -o.turn * RAD
      at.scale.setScalar(o.size)
      at.updateMatrix()
      part.position.set(s.x, s.z, -s.y)
      part.rotation.set(-(s.lean ?? 0) * RAD, -(s.turn ?? 0) * RAD, -(s.roll ?? 0) * RAD)
      part.scale.set(s.w, s.t, s.s === 'ring' ? s.w : s.l)
      part.updateMatrix()
      m.setMatrixAt(i, both.multiplyMatrices(at.matrix, part.matrix))
      m.setColorAt(i, tone.set(s.c))
    })
    m.name = it.kind === 'cloud' ? 'cloud' : it.made.sky ? 'sky' : 'scenery'
    m.castShadow = !it.made.away && !q.glass && fine > 0
    m.receiveShadow = !it.made.away
    m.frustumCulled = false
    all.add(m)
  }
  return { object: all, free: () => free(all) }
}
