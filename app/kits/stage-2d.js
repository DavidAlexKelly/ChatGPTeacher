// A flat place to draw in, measured in metres, that fits any window.
import { bare, clamp, configure, extend, num } from 'kits/core'
import { loop } from 'kits/loop'
const SPEC = {
  settings: {
    /** side: y is up. top: seen from above, using x and z. iso: from above at a slant. */
    view: 'side', tall: 12, wide: 0, x: 0, y: 0, z: 0, zoom: 1, sky: ['#7cc8ff', '#dff4ff'], pixel: false,
    /** Drawn behind: { move: 0.3, draw(pen, stage) }. move 0 stays still, 1 moves with the world. */
    layers: [],
  },
  presets: { side: {}, top: { view: 'top', sky: ['#78c46b'] }, iso: { view: 'iso', sky: ['#cfe8ff'] }, night: { sky: ['#0b1236', '#3a3f7a'] }, space: { view: 'top', sky: ['#050616'] }, board: { view: 'top', sky: ['#f3ead7'] } },
  hooks: ['onResize'],
}
export function stage2d(options) {
  const me = configure('stage-2d', SPEC, options)
  bare([me.sky].flat()[0])
  const canvas = document.createElement('canvas')
  canvas.style.cssText = 'display:block;width:100vw;height:100vh;touch-action:none'
  document.body.prepend(canvas)
  const pen = canvas.getContext('2d')
  const size = { w: 1, h: 1, sharp: 1 }
  const scale = () => { const t = size.h / num(me.tall, 12, 0.1); const w = me.wide ? size.w / num(me.wide, 1, 0.1) : Infinity; return Math.min(t, w) * num(me.zoom, 1, 0.01, 100) }
  const place = (at) => {
    const s = scale()
    const [dx, dy, dz] = [num(at.x) - me.x, num(at.y) - me.y, num(at.z) - me.z]
    if (me.view === 'side') return [size.w / 2 + dx * s, size.h / 2 - dy * s]
    if (me.view === 'iso') return [size.w / 2 + (dx - dz) * s * 0.7, size.h / 2 + (dx + dz) * s * 0.36 - num(at.y) * s * 0.8]
    return [size.w / 2 + dx * s, size.h / 2 + dz * s - num(at.y) * s * 0.5]
  }
  extend(me, {
    canvas, pen, size,
    get scale() { return scale() },
    resize() {
      size.sharp = me.pixel ? 1 : Math.min(devicePixelRatio, 2); size.w = innerWidth; size.h = innerHeight
      canvas.width = size.w * size.sharp; canvas.height = size.h * size.sharp; me.onResize?.(size.w, size.h)
    },
    toScreen: (at) => { const [x, y] = place(at); return { x, y } },
    toWorld(px, py) {
      const s = scale(), [a, b] = [(px - size.w / 2) / s, (py - size.h / 2) / s]
      if (me.view === 'side') return { x: me.x + a, y: me.y - b, z: 0 }
      if (me.view === 'iso') { const [p, q] = [a / 0.7, b / 0.36]; return { x: me.x + (p + q) / 2, y: 0, z: me.z + (q - p) / 2 } }
      return { x: me.x + a, y: 0, z: me.z + b }
    },
    /** What can be seen: left, right, and top and bottom in y or z. */
    get edges() { const s = scale(); return { left: me.x - size.w / 2 / s, right: me.x + size.w / 2 / s, top: me.view === 'side' ? me.y + size.h / 2 / s : me.z - size.h / 2 / s, bottom: me.view === 'side' ? me.y - size.h / 2 / s : me.z + size.h / 2 / s } },
    /** Clears the picture and draws the sky and layers. `run` does it for you. */
    begin() {
      pen.setTransform(size.sharp, 0, 0, size.sharp, 0, 0); pen.imageSmoothingEnabled = !me.pixel
      const c = [me.sky].flat(); const g = pen.createLinearGradient(0, 0, 0, size.h)
      c.forEach((k, i) => g.addColorStop(c.length > 1 ? i / (c.length - 1) : 0, k)); pen.fillStyle = g; pen.fillRect(0, 0, size.w, size.h)
      for (const l of me.layers) { const was = [me.x, me.y, me.z]; me.x *= num(l.move); me.y *= num(l.move); me.z *= num(l.move); pen.save(); try { l.draw(pen, me) } finally { pen.restore(); [me.x, me.y, me.z] = was } }
    },
    /** Draws at a thing, in metres, with y going down. turn follows its heading. */
    at(thing, draw, { turn = false, flip = false, scale: more = 1 } = {}) {
      const [x, y] = place(thing), s = scale() * num(more, 1)
      pen.save(); pen.translate(x, y); pen.scale(flip ? -s : s, s)
      if (turn) pen.rotate(me.view === 'side' ? -num(thing.angle ?? thing.heading) : -num(thing.heading))
      try { draw(pen, thing) } finally { pen.restore() }
    },
    /** x, y is the middle. */
    box(thing, color, { round = 0, ...how } = {}) { const [w, h] = [Math.max(0, num(thing.w, 1)), Math.max(0, num(me.view === 'side' ? thing.h : thing.d ?? thing.h, 1))]; me.at(thing, (p) => { p.fillStyle = color; p.beginPath(); p.roundRect ? p.roundRect(-w / 2, -h / 2, w, h, Math.max(0, round)) : p.rect(-w / 2, -h / 2, w, h); p.fill() }, how) },
    circle(thing, r, color, line) { me.at(thing, (p) => { p.beginPath(); p.arc(0, 0, Math.max(0, num(r)), 0, 7); p.fillStyle = color; p.fill(); if (line) { p.strokeStyle = line; p.lineWidth = 0.08; p.stroke() } }) },
    /** Emoji or words, `tall` metres high, standing on the thing's feet, or around its middle when seen from above. */
    text(words, thing, tall = 1, { color = '#fff', middle = me.view === 'top', line, font = 'system-ui,sans-serif', ...how } = {}) {
      me.at(thing, (p) => { const k = num(tall, 1, 0.01) / 100; p.scale(k, k); p.font = `700 100px ${font}`; p.textAlign = 'center'; p.textBaseline = 'middle'; const y = middle ? 0 : -50; if (line) { p.strokeStyle = line; p.lineWidth = 14; p.lineJoin = 'round'; p.strokeText(words, 0, y) } p.fillStyle = color; p.fillText(words, 0, y) }, how)
    },
    /** A line through a list of places. */
    line(points, color = '#fff', wide = 0.1, closed = false) { pen.save(); pen.beginPath(); for (const p of points) pen.lineTo(...place(p)); if (closed) pen.closePath(); pen.strokeStyle = color; pen.lineWidth = Math.max(0, num(wide)) * scale(); pen.lineCap = pen.lineJoin = 'round'; pen.stroke(); pen.restore() },
    fill(points, color) { pen.beginPath(); for (const p of points) pen.lineTo(...place(p)); pen.closePath(); pen.fillStyle = color; pen.fill() },
    /** Runs `update(dt)`, then clears and runs `draw(pen)`, for every frame. */
    run: (update, draw, options) => loop(update, { ...options, draw: (dt) => { me.begin(); draw?.(pen, dt) } }),
    /** Is this place inside that thing? For taps. */
    inside: (p, t) => (t.r !== undefined ? Math.hypot(p.x - t.x, me.view === 'side' ? p.y - t.y : p.z - t.z) <= t.r : Math.abs(p.x - t.x) <= t.w / 2 && Math.abs(me.view === 'side' ? p.y - t.y : p.z - t.z) <= clamp(num(t.d ?? t.h), 0, 1e6) / 2),
  })
  addEventListener('resize', me.resize); me.resize()
  return me
}
stage2d.spec = SPEC
