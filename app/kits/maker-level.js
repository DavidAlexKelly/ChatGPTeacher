// The lay of the land in a Maker game: hills, water, solid pieces and scenery.
// It's made from the plain data in crates/core/src/level.rs, and nothing in it
// ever does anything by itself. Every view uses the same shapes.
import { random } from 'kits/random'
const RAD = Math.PI / 180
const clamp = (n, a, b) => Math.min(b, Math.max(a, n))
const num = (v) => (Number.isFinite(+v) ? +v : 0)
const list = (v) => (Array.isArray(v) ? v : [])
const turned = (x, y, deg) => { const [s, c] = [Math.sin(deg * RAD), Math.cos(deg * RAD)]; return [x * c + y * s, -x * s + y * c] }
const FADE = 200 // How far past everything the land goes.

/** A colour, lighter or darker. */
function shade(colour, by) {
  const n = parseInt(String(colour).slice(1), 16) || 0
  return `#${[16, 8, 0].map((s) => Math.round(clamp(((n >> s) & 255) * by, 0, 255)).toString(16).padStart(2, '0')).join('')}`
}

// Each kind is a few simple shapes: [shape, across, up to its bottom, wide,
// tall, colour]. A colour is one of its own, or how light its main one is.
const [WOOD, DARK, WHITE] = ['#7a4e2d', '#3d405b', '#ffffff']
export const SCENERY = {
  tree: { wide: 0.6, tall: 3.2, of: [['post', 0, 0, 0.4, 1.5, WOOD], ['ball', -0.45, 1.1, 1.5, 1.4, 0.85], ['ball', 0.5, 1.2, 1.4, 1.3, 0.92], ['ball', 0, 1.6, 1.7, 1.6, 1]] },
  pine: { wide: 0.6, tall: 3.8, of: [['post', 0, 0, 0.35, 0.8, WOOD], ['cone', 0, 0.6, 2, 1.7, 0.8], ['cone', 0, 1.5, 1.6, 1.4, 0.9], ['cone', 0, 2.3, 1.1, 1.3, 1]] },
  palm: { wide: 0.4, tall: 3.6, of: [['post', 0, 0, 0.3, 3, '#a97142'], ['ball', -0.7, 2.8, 1.5, 0.4, 0.85], ['ball', 0.7, 2.8, 1.5, 0.4, 0.92], ['ball', 0, 3, 1.1, 0.5, 1], ['ball', 0.15, 2.65, 0.3, 0.3, '#6b4226']] },
  bush: { wide: 1, tall: 0.8, of: [['ball', -0.35, 0, 0.8, 0.65, 0.85], ['ball', 0.35, 0, 0.8, 0.6, 0.92], ['ball', 0, 0.05, 0.9, 0.85, 1]] },
  rock: { wide: 1.1, tall: 0.8, of: [['ball', 0, -0.2, 1.2, 1, 1], ['ball', 0.45, -0.15, 0.7, 0.6, 0.85]] },
  flower: { wide: 0.3, tall: 0.6, of: [['post', 0, 0, 0.06, 0.45, '#4c956c'], ['ball', 0, 0.36, 0.36, 0.26, 1], ['ball', 0, 0.5, 0.15, 0.13, '#ffd166']] },
  grass: { wide: 0.4, tall: 0.5, of: [['cone', -0.14, 0, 0.12, 0.38, 0.85], ['cone', 0, 0, 0.13, 0.52, 1], ['cone', 0.15, 0, 0.12, 0.34, 0.92]] },
  mushroom: { wide: 0.6, tall: 1.1, of: [['post', 0, 0, 0.32, 0.65, '#f6ead7'], ['ball', 0, 0.5, 1.1, 0.62, 1], ['ball', -0.2, 0.92, 0.22, 0.16, WHITE], ['ball', 0.24, 0.86, 0.2, 0.16, WHITE]] },
  cactus: { wide: 0.6, tall: 2, of: [['post', 0, 0, 0.5, 1.7, 1], ['ball', 0, 1.45, 0.5, 0.5, 1], ['post', -0.45, 0.7, 0.28, 0.7, 0.9], ['post', 0.45, 0.95, 0.28, 0.6, 0.9], ['box', 0, 0.78, 0.9, 0.24, 0.9]] },
  crystal: { wide: 0.8, tall: 1.8, of: [['cone', 0, 0, 0.6, 1.8, 1], ['cone', -0.35, 0, 0.42, 1.1, 0.85], ['cone', 0.36, 0, 0.4, 0.9, 1.15]] },
  lamp: { wide: 0.3, tall: 3.2, of: [['post', 0, 0, 0.36, 0.2, DARK], ['post', 0, 0, 0.13, 2.8, DARK], ['ball', 0, 2.65, 0.55, 0.55, 1]] },
  house: { wide: 3, tall: 4, of: [['box', 0, 0, 3, 2.3, 1], ['cone', 0, 2.3, 4.4, 1.7, '#a4433b'], ['box', 0, 0, 0.7, 1.3, WOOD, 1.36], ['box', -0.95, 1, 0.6, 0.6, '#ffe8a3', 1.33], ['box', 0.95, 1, 0.6, 0.6, '#ffe8a3', 1.33]] },
  tower: { wide: 2, tall: 7, of: [['post', 0, 0, 2, 5.2, 1], ['post', 0, 5, 2.4, 0.5, 0.85], ['cone', 0, 5.5, 2.6, 1.9, '#3a6ea5'], ['box', 0, 3.4, 0.5, 0.8, DARK, 0.85]] },
  fence: { wide: 2, tall: 1, of: [['box', -0.8, 0, 0.16, 1, 1], ['box', 0, 0, 0.16, 1, 1], ['box', 0.8, 0, 0.16, 1, 1], ['box', 0, 0.3, 2, 0.14, 0.9], ['box', 0, 0.68, 2, 0.14, 0.9]] },
  crate: { wide: 1.1, tall: 1.1, of: [['box', 0, 0, 1.1, 1.1, 1], ['box', 0, 0, 1.16, 0.14, 0.75], ['box', 0, 0.96, 1.16, 0.14, 0.75]] },
  barrel: { wide: 0.9, tall: 1.2, of: [['post', 0, 0, 0.9, 1.2, 1], ['post', 0, 0.2, 0.96, 0.12, DARK], ['post', 0, 0.88, 0.96, 0.12, DARK]] },
  candy: { wide: 0.5, tall: 2.4, of: [['post', 0, 0, 0.14, 1.6, WHITE], ['ball', 0, 1.3, 1.1, 1.1, 1], ['ball', 0, 1.55, 0.6, 0.6, 1.25, 0.3]] },
  coral: { wide: 0.9, tall: 1.4, of: [['post', 0, 0, 0.24, 1.2, 1], ['post', -0.35, 0, 0.18, 0.8, 0.85], ['post', 0.36, 0, 0.18, 0.95, 0.92], ['ball', 0, 1.05, 0.36, 0.36, 1.1], ['ball', -0.35, 0.68, 0.3, 0.3, 1], ['ball', 0.36, 0.82, 0.3, 0.3, 1]] },
  planet: { wide: 3, tall: 3, of: [['ball', 0, 0, 3, 3, 1], ['ball', 0, 1.35, 4.8, 0.26, 1.25]] },
  star: { wide: 0.5, tall: 0.5, of: [['ball', 0, 0, 0.5, 0.5, 1]] },
  cloud: { wide: 4, tall: 1.5, of: [['ball', -1.1, 0, 2, 1.1, 0.96], ['ball', 1.1, 0, 2, 1, 0.96], ['ball', 0, 0.1, 2.4, 1.6, 1]] },
  mountain: { wide: 14, tall: 11, of: [['cone', 0, -0.5, 16, 11, 1], ['cone', -6, -0.5, 11, 7, 0.88], ['cone', 0, 7.1, 5, 3.42, WHITE]] },
}
/** Kinds that hang in the air, and don't rest on the land. */
const SKY = new Set(['cloud', 'planet', 'star'])
/** Kinds that belong behind everything, or that nobody would trip over. */
const AWAY = new Set([...SKY, 'mountain'])
const tint = (c, main) => (typeof c === 'number' ? shade(main, c) : c)
const shapes = (kind) => SCENERY[kind] ?? SCENERY.bush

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
  const near = ([x, y], a, b) => { const [dx, dy] = [b.x - a.x, b.y - a.y]; const t = clamp(((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1), 0, 1); return Math.hypot(x - a.x - t * dx, y - a.y - t * dy) }
  const free = (x, y, r) => {
    if (side) return true
    if (list(level.surfaces).some((s) => { const p = list(s.points), w = num(s.wide) / 2; return p.length > 1 ? p.some((a, i) => i && near([x, y], p[i - 1], a) < w + r) : p[0] && s.paint !== 'speckled' && ((x - p[0].x) / (w + r)) ** 2 + ((y - p[0].y) / (num(s.long) / 2 + r)) ** 2 < 1 })) return false
    if (list(level.water).some((w) => (view === 'top' || height(x, y) < num(w.height)) && Math.abs(x - num(w.x)) < num(w.wide) / 2 + r && Math.abs(y - num(w.y)) < num(w.long) / 2 + r)) return false
    if (pieces.some((p) => { const [a, b] = turned(x - p.x, y - p.y, -p.direction); return Math.abs(a) < p.wide / 2 + r && Math.abs(b) < p.long / 2 + r })) return false
    return !things.some((t) => (t.covers ? t.covers(x, y) : Math.hypot(x - t.x, y - t.y) < t.room + r + 0.5))
  }
  const scenery = list(level?.scenery).flatMap((g, n) => {
    const kind = shapes(g.kind), out = [], one = !num(g.wide) && !num(g.long)
    for (let i = 0; i < clamp(Math.round(num(g.many)), 1, 200); i++) {
      // Each has chances of its own, so moving one thing doesn't move them all.
      const r = random(`${n}:${i}:${g.kind}`), size = clamp(num(g.size) || 1, 0.1, 10) * (one ? 1 : r.between(0.8, 1.25))
      const wide = kind.wide * size, turn = one ? 0 : r.between(0, 360)
      for (let t = 0; t < 12; t++) {
        const x = num(g.x) + r.between(-0.5, 0.5) * num(g.wide), y = num(g.y) + (side && !SKY.has(g.kind) ? 0 : r.between(-0.5, 0.5) * num(g.long))
        if (!one && !AWAY.has(g.kind) && !free(x, y, wide / 2)) continue
        const z = side ? (SKY.has(g.kind) ? y : Math.max(height(x), y)) : view === 'top' ? 0 : height(x, y) + (SKY.has(g.kind) ? 14 + r.between(0, 6) : 0)
        const it = { kind: g.kind, x, y, z, size, turn: g.kind === 'fence' || g.kind === 'house' ? 0 : turn, colour: g.colour }
        if (g.solid && !side && !SKY.has(g.kind)) solid(['house', 'fence', 'crate'].includes(g.kind) ? 'block' : 'round', it, wide, g.kind === 'fence' ? 0.2 * size : g.kind === 'house' ? 2.6 * size : wide, kind.tall * size, 0)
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
  for (const s of scenery) if (!AWAY.has(s.kind)) take(s.x, s.y, 1)
  return { level, view, land, height, solids, pieces, scenery, painted, box: box[0] <= box[2] ? box : [-10, -10, 10, 10] }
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
/** One bit of scenery. `x`, `y` are the dots where its feet are. */
function drawBit(pen, it, x, y, s) {
  s *= it.size
  for (const [shape, a, up, w, t, colour] of shapes(it.kind).of) {
    pen.fillStyle = tint(colour, it.colour)
    const [cx, low, wide, tall] = [x + a * s, y - up * s, w * s, t * s]
    pen.beginPath()
    if (shape === 'ball') pen.ellipse(cx, low - tall / 2, wide / 2, tall / 2, 0, 0, 7)
    else if (shape === 'cone') { pen.moveTo(cx - wide / 2, low); pen.lineTo(cx, low - tall); pen.lineTo(cx + wide / 2, low) } else pen.rect(cx - wide / 2, low - tall, wide, tall)
    pen.fill()
  }
}
/** The same from above: only its outlines, from the bottom up. */
function drawAbove(pen, it, x, y, s) {
  s *= it.size
  pen.save()
  pen.translate(x, y)
  pen.rotate(it.turn * RAD)
  for (const [shape, a, , w, , colour] of [...shapes(it.kind).of].sort((a, b) => a[2] + a[4] - b[2] - b[4])) {
    pen.fillStyle = tint(colour, it.colour)
    pen.beginPath()
    if (shape === 'box') pen.rect((a - w / 2) * s, -(it.kind === 'fence' ? 0.1 : w / 2) * s, w * s, (it.kind === 'fence' ? 0.2 : w) * s)
    else pen.ellipse(a * s, 0, (w / 2) * s, (w / 2) * s, 0, 0, 7)
    pen.fill()
  }
  pen.restore()
}

/** Everything in the level that's flat: from the side, or from above. */
export function drawFlat(pen, p, { X, Y, scale: s, w, h }) {
  const { level } = p, side = p.view === 'side'
  if (!level) return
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
    for (const q of p.scenery) if (seen(q.x, 8 * q.size)) drawAbove(pen, q, X(q.x), Y(q.y), s)
    return
  }
  // From the side. Far things first, then the land, then what's solid.
  const line = (from, to, close) => { pen.beginPath(); for (let x = from; ; x = Math.min(to, x + 6)) { pen[x === from ? 'moveTo' : 'lineTo'](x, Y(p.height(X.back(x)))); if (x >= to) break } if (close !== undefined) { pen.lineTo(to, close); pen.lineTo(from, close); pen.closePath() } }
  for (const q of p.scenery) if (AWAY.has(q.kind) && seen(q.x, 9 * q.size)) { pen.globalAlpha = q.kind === 'mountain' ? 0.55 : 0.9; drawBit(pen, q, X(q.x), Y(q.z), s) }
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
  for (const q of p.scenery) if (!AWAY.has(q.kind) && seen(q.x, 5 * q.size)) drawBit(pen, q, X(q.x), Y(q.z) + 2, s)
  line(0, w, h + 5)
  pen.fillStyle = shade(level.ground, 0.72)
  pen.fill()
  pen.lineWidth = s * 0.5
  pen.lineJoin = 'round'
  line(0, w)
  pen.save()
  pen.translate(0, s * 0.24)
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

/** The scenery: one mesh for each shape of each kind, however many there are. */
export function scenery3d(THREE, p) {
  const all = new THREE.Group(), groups = new Map()
  for (const s of p.scenery) { const k = `${s.kind}|${s.colour}`; groups.set(k, [...(groups.get(k) ?? []), s]) }
  const at = new THREE.Object3D(), part = new THREE.Object3D(), both = new THREE.Matrix4()
  for (const [k, some] of groups) {
    const [kind, colour] = k.split('|')
    for (const [shape, a, up, w, t, c, front] of shapes(kind).of) {
      const flatBox = shape === 'box' && front
      const g = shape === 'ball' ? new THREE.SphereGeometry(0.5, 12, 9) : shape === 'cone' ? new THREE.ConeGeometry(0.5, 1, kind === 'house' ? 4 : 12) : shape === 'post' ? new THREE.CylinderGeometry(0.5, 0.5, 1, 12) : new THREE.BoxGeometry(1, 1, 1)
      if (kind === 'house' && shape === 'cone') g.rotateY(Math.PI / 4)
      const glows = kind === 'lamp' && c === 1 || kind === 'star' || (kind === 'house' && c === '#ffe8a3')
      const m = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ color: tint(c, colour), roughness: 0.9, flatShading: kind === 'rock' || kind === 'crystal' || kind === 'mountain', ...(glows && { emissive: tint(c, colour), emissiveIntensity: 0.6 }) }), some.length)
      const deep = flatBox ? 0.12 : kind === 'fence' ? (w > 1 ? 0.08 : 0.16) : kind === 'house' && shape === 'box' ? 2.6 : kind === 'cactus' && shape === 'box' ? 0.24 : w
      part.position.set(a, up + t / 2, front ? front : 0)
      part.scale.set(w, t, deep)
      part.updateMatrix()
      some.forEach((s, i) => {
        at.position.set(s.x, s.z, -s.y)
        at.rotation.y = -s.turn * RAD
        at.scale.setScalar(s.size)
        at.updateMatrix()
        m.setMatrixAt(i, both.multiplyMatrices(at.matrix, part.matrix))
      })
      m.name = kind
      m.castShadow = !AWAY.has(kind)
      m.receiveShadow = !AWAY.has(kind)
      m.frustumCulled = false
      all.add(m)
    }
  }
  return { object: all, free: () => free(all) }
}
