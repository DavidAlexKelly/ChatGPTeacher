// Drawing and painting: brushes, stamps, filling, pixels, mirrors, undo.
import { clamp, configure, extend, num } from 'kits/core'
const SPEC = {
  settings: { wide: 800, high: 600, color: '#1b2a2f', size: 8, tool: 'pen', paper: '#ffffff', stamp: '⭐', mirror: 0, pixels: 0, undos: 30, clear: 1, rainbow: false },
  presets: { paper: {}, pixels: { pixels: 16, wide: 480, high: 480, size: 1 }, chalk: { paper: '#2f4f43', color: '#ffffff', tool: 'chalk' }, mandala: { mirror: 8, wide: 600, high: 600, paper: '#101820', color: '#ffd166' }, stamps: { tool: 'stamp', size: 60 }, glass: { paper: '' } },
  hooks: ['onStroke', 'onChange'],
  parts: { /** Your own brush. It's given the pen, where from and where to. Give back true if it drew. */ brush: () => false },
}
/** tools: pen, marker, chalk, spray, rubber, stamp, fill, line, box, circle, pick. */
export function drawing(options) {
  const me = configure('drawing', SPEC, options)
  const W = clamp(Math.round(num(me.wide, 800)), 8, 3000), H = clamp(Math.round(num(me.high, 600)), 8, 3000), canvas = Object.assign(document.createElement('canvas'), { width: W, height: H }), pen = canvas.getContext('2d', { willReadFrequently: true }), past = [], next = []
  const N = clamp(Math.round(num(me.pixels)), 0, 256), sq = N ? W / N : 0; let last = null, first = null, before = null, hue = 0
  const keep = () => pen.getImageData(0, 0, W, H), wipe = () => { pen.globalCompositeOperation = 'source-over'; pen.clearRect(0, 0, W, H); if (me.paper) { pen.fillStyle = me.paper; pen.fillRect(0, 0, W, H) } }
  const color = () => (me.rainbow ? `hsl(${(hue = (hue + 7) % 360)} 90% 60%)` : me.color)
  const dab = (a, b) => {
    const s = Math.max(1, num(me.size, 8, 0.5, 500)), out = me.tool === 'rubber', c = color(); pen.save(); pen.globalAlpha = clamp(num(me.clear, 1), 0, 1); if (out && !me.paper) pen.globalCompositeOperation = 'destination-out'
    pen.strokeStyle = pen.fillStyle = out ? me.paper || '#000' : c; pen.lineWidth = s; pen.lineCap = pen.lineJoin = 'round'
    if (N) { const n = Math.max(1, Math.round(s)), far = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / sq * 2)); for (let i = 0; i <= far; i++) { const x = Math.floor((a.x + (b.x - a.x) * i / far) / sq) - (n >> 1), y = Math.floor((a.y + (b.y - a.y) * i / far) / sq) - (n >> 1); pen.fillRect(x * sq, y * sq, n * sq, n * sq) } }
    else if (!me.parts.brush(pen, a, b, me)) switch (me.tool) {
      case 'marker': pen.globalAlpha *= 0.35; pen.lineCap = 'butt'; pen.lineWidth = s * 1.6; stroke(a, b); break
      case 'chalk': for (let i = 0; i < s * 3; i++) { const t = Math.random(), q = Math.random() * 7, d = Math.sqrt(Math.random()) * s / 2; pen.globalAlpha = Math.random() * 0.7; pen.fillRect(a.x + (b.x - a.x) * t + Math.cos(q) * d, a.y + (b.y - a.y) * t + Math.sin(q) * d, 1.5, 1.5) } break
      case 'spray': for (let i = 0; i < 24; i++) { const q = Math.random() * 7, d = Math.sqrt(Math.random()) * s * 1.6; pen.fillRect(b.x + Math.cos(q) * d, b.y + Math.sin(q) * d, 1.6, 1.6) } break
      case 'stamp': if (a !== b && Math.hypot(b.x - a.x, b.y - a.y) < s * 0.8) { pen.restore(); return false } pen.font = `${s}px system-ui,sans-serif`; pen.textAlign = 'center'; pen.textBaseline = 'middle'; pen.fillText(me.stamp, b.x, b.y); break
      default: stroke(a, b)
    }
    pen.restore(); return true
  }
  const stroke = (a, b) => { pen.beginPath(); pen.moveTo(a.x, a.y); pen.lineTo(b.x + (a.x === b.x && a.y === b.y ? 0.01 : 0), b.y); pen.stroke() }
  const each = (f) => { const m = clamp(Math.round(num(me.mirror)), 0, 24); if (m < 2) return m === 1 ? (f((p) => p), f((p) => ({ x: W - p.x, y: p.y }))) : f((p) => p); for (let i = 0; i < m; i++) { const q = i / m * Math.PI * 2, [s, c] = [Math.sin(q), Math.cos(q)]; for (const k of [1, -1]) f((p) => { const [x, y] = [(p.x - W / 2) * k, p.y - H / 2]; return { x: W / 2 + x * c - y * s, y: H / 2 + x * s + y * c } }) } }
  const shape = (a, b) => { pen.save(); pen.strokeStyle = me.color; pen.lineWidth = num(me.size, 8, 1); pen.lineCap = pen.lineJoin = 'round'; pen.beginPath(); if (me.tool === 'line') { pen.moveTo(a.x, a.y); pen.lineTo(b.x, b.y) } else if (me.tool === 'box') pen.rect(a.x, a.y, b.x - a.x, b.y - a.y); else pen.ellipse((a.x + b.x) / 2, (a.y + b.y) / 2, Math.abs(b.x - a.x) / 2, Math.abs(b.y - a.y) / 2, 0, 0, 7); pen.stroke(); pen.restore() }, SHAPED = ['line', 'box', 'circle']
  const hex = (d, i) => `#${[0, 1, 2].map((k) => d[i + k].toString(16).padStart(2, '0')).join('')}`
  function flood(x, y) { const im = keep(), d = im.data; pen.save(); pen.fillStyle = me.color; pen.fillRect(0, 0, 1, 1); const to = pen.getImageData(0, 0, 1, 1).data; pen.restore(); const s = (y * W + x) * 4, from = [d[s], d[s + 1], d[s + 2], d[s + 3]], same = (i) => Math.abs(d[i] - from[0]) + Math.abs(d[i + 1] - from[1]) + Math.abs(d[i + 2] - from[2]) + Math.abs(d[i + 3] - from[3]) < 60, seen = new Uint8Array(W * H), todo = [y * W + x]; while (todo.length) { const p = todo.pop(); if (seen[p]) continue; let l = p; while (l % W && !seen[l - 1] && same((l - 1) * 4)) l--; for (let q = l; q < l + W - (l % W) && !seen[q] && same(q * 4); q++) { seen[q] = 1; d[q * 4] = to[0]; d[q * 4 + 1] = to[1]; d[q * 4 + 2] = to[2]; d[q * 4 + 3] = 255; if (q >= W && !seen[q - W] && same((q - W) * 4)) todo.push(q - W); if (q + W < W * H && !seen[q + W] && same((q + W) * 4)) todo.push(q + W) } } pen.putImageData(im, 0, 0) }
  extend(me, {
    canvas, pen, W, H, busy: false,
    /** x and y are in the picture's own dots. `attach` does these for you. */
    down(x, y) { const p = { x: num(x), y: num(y) }, was = keep(); if (me.tool === 'pick') { const i = (clamp(Math.floor(p.y), 0, H - 1) * W + clamp(Math.floor(p.x), 0, W - 1)) * 4; me.color = hex(was.data, i); me.tool = 'pen'; return } past.push(was); if (past.length > num(me.undos, 30, 1, 100)) past.shift(); next.length = 0; if (me.tool === 'fill') { flood(clamp(Math.floor(p.x), 0, W - 1), clamp(Math.floor(p.y), 0, H - 1)); me.onChange?.(); return } me.busy = true; first = last = p; before = was; if (!SHAPED.includes(me.tool)) each((f) => { const q = f(p); dab(q, q) }) },
    move(x, y) { if (!me.busy) return; const p = { x: num(x), y: num(y) }; if (SHAPED.includes(me.tool)) { pen.putImageData(before, 0, 0); each((f) => shape(f(first), f(p))); last = p; return } let drew = true; each((f) => { drew = dab(f(last), f(p)) }); if (drew) last = p }, up() { if (!me.busy) return; me.busy = false; me.onStroke?.(); me.onChange?.() },
    undo() { const p = past.pop(); if (p) { next.push(keep()); pen.putImageData(p, 0, 0); me.onChange?.() } }, redo() { const p = next.pop(); if (p) { past.push(keep()); pen.putImageData(p, 0, 0); me.onChange?.() } }, get canUndo() { return past.length > 0 },
    wipe() { past.push(keep()); wipe(); me.onChange?.() }, get picture() { return canvas.toDataURL() },
    /** Puts it on the page, fitted into `box`, and lets fingers draw on it. */
    attach(box = document.body) { canvas.style.cssText = `display:block;max-width:100%;max-height:100%;margin:auto;touch-action:none;border-radius:12px;box-shadow:0 2px 14px #0003;${N ? 'image-rendering:pixelated;' : ''}`; box.append(canvas); const at = (e) => { const r = canvas.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * W, (e.clientY - r.top) / r.height * H] }; let id = null; canvas.addEventListener('pointerdown', (e) => { if (id !== null) return; e.preventDefault(); id = e.pointerId; try { canvas.setPointerCapture(id) } catch { /* Made up in a test. */ } me.down(...at(e)) }); canvas.addEventListener('pointermove', (e) => { if (e.pointerId === id) for (const q of e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e]) me.move(...at(q)) }); for (const n of ['pointerup', 'pointercancel']) canvas.addEventListener(n, (e) => { if (e.pointerId === id) { id = null; me.up() } }); return me },
  })
  wipe()
  return me
}
drawing.spec = SPEC
