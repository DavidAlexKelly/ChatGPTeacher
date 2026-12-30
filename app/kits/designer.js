// Dressing up and making characters, pets, cakes or cars from parts that fit together.
import { clamp, configure, extend, num } from 'kits/core'
import { history } from 'kits/state'
import { random } from 'kits/random'
const SPEC = {
  settings: {
    /** Drawn in this order. name: { options: { none: null, cap: (pen, color, all) => {} }, color, colors: [...], start, optional }. Emoji options may be words. */ slots: {},
    budget: Infinity, seed: null, /** Rules: [{ if: { hat: 'crown' }, not: { hair: 'tall' } }]. */ rules: [],
  },
  presets: {
    blank: {},
    face: { slots: { head: { color: '#ffd6a5', colors: ['#ffd6a5', '#e0ac69', '#8d5524', '#c1e1a6', '#a2d2ff'], options: { round: (p, c) => blob(p, c, 0, 0, 0.8, 0.85), square: (p, c) => slab(p, c, -0.75, -0.8, 1.5, 1.6, 0.3), egg: (p, c) => blob(p, c, 0, 0.05, 0.68, 0.95) } }, eyes: { color: '#22223b', options: { dots: (p, c) => { for (const x of [-0.3, 0.3]) blob(p, c, x, -0.15, 0.08, 0.1) }, big: (p, c) => { for (const x of [-0.3, 0.3]) { blob(p, '#fff', x, -0.15, 0.2, 0.22); blob(p, c, x, -0.13, 0.1, 0.12) } }, sleepy: (p, c) => { for (const x of [-0.3, 0.3]) arc(p, c, x, -0.15, 0.14, 0, Math.PI) }, one: (p, c) => { blob(p, '#fff', 0, -0.18, 0.3, 0.3); blob(p, c, 0, -0.16, 0.14, 0.14) } } }, mouth: { color: '#9d0208', options: { smile: (p, c) => arc(p, c, 0, 0.2, 0.3, 0.2, Math.PI - 0.2), open: (p, c) => blob(p, c, 0, 0.35, 0.2, 0.16), flat: (p, c) => slab(p, c, -0.2, 0.32, 0.4, 0.06, 0.03), teeth: (p) => slab(p, '#fff', -0.25, 0.25, 0.5, 0.18, 0.05) } }, hair: { color: '#6f4518', colors: ['#6f4518', '#22223b', '#ffca3a', '#e76f51', '#9d4edd', '#118ab2'], optional: true, options: { none: null, short: (p, c) => { p.fillStyle = c; p.beginPath(); p.arc(0, -0.15, 0.85, Math.PI, 0); p.quadraticCurveTo(0, -0.5, -0.85, -0.15); p.fill() }, spiky: (p, c) => { p.fillStyle = c; p.beginPath(); for (let i = 0; i <= 10; i++) { const a = Math.PI + i / 10 * Math.PI, r = i % 2 ? 1.2 : 0.8; p.lineTo(Math.cos(a) * r, Math.sin(a) * r - 0.05) } p.fill() }, curly: (p, c) => { for (let i = 0; i <= 8; i++) { const a = Math.PI * (0.95 + i / 8 * 1.1); blob(p, c, Math.cos(a) * 0.8, Math.sin(a) * 0.8, 0.26, 0.26) } } } }, hat: { color: '#e63946', optional: true, options: { none: null, cap: (p, c) => { p.fillStyle = c; p.beginPath(); p.arc(0, -0.45, 0.72, Math.PI, 0); p.fill(); slab(p, c, 0, -0.52, 1.15, 0.12, 0.06) }, crown: (p) => { p.fillStyle = '#ffd166'; p.beginPath(); for (const [x, y] of [[-0.6, -0.55], [-0.65, -1.2], [-0.3, -0.85], [0, -1.3], [0.3, -0.85], [0.65, -1.2], [0.6, -0.55]]) p.lineTo(x, y); p.fill() }, wizard: (p, c) => { p.fillStyle = c; p.beginPath(); p.moveTo(-0.7, -0.5); p.lineTo(0.1, -1.7); p.lineTo(0.7, -0.5); p.fill(); blob(p, c, 0, -0.5, 0.95, 0.13) } } } } },
  },
  hooks: ['onChange', 'onRefuse'],
}
export const blob = (p, c, x, y, a, b = a) => { p.fillStyle = c; p.beginPath(); p.ellipse(x, y, Math.max(0, a), Math.max(0, b), 0, 0, 7); p.fill() }
export const slab = (p, c, x, y, w, h, r = 0) => { p.fillStyle = c; p.beginPath(); if (p.roundRect) p.roundRect(x, y, w, h, r); else p.rect(x, y, w, h); p.fill() }
export const arc = (p, c, x, y, r, a, b, wide = 0.07) => { p.strokeStyle = c; p.lineWidth = wide; p.lineCap = 'round'; p.beginPath(); p.arc(x, y, Math.max(0, r), a, b); p.stroke() }
export function designer(options) {
  const me = configure('designer', SPEC, options)
  const r = random(me.seed ?? undefined), names = Object.keys(me.slots), opts = (s) => { const k = me.slots[s]; if (!k) throw new Error(`There's no slot "${s}". There are: ${names.join(', ')}`); return Object.keys(k.options) }
  const past = history(Object.fromEntries(names.map((s) => [s, { pick: me.slots[s].start ?? opts(s)[0], color: me.slots[s].color ?? me.slots[s].colors?.[0] ?? '#888888' }])))
  const bad = (look) => me.rules.find((q) => Object.entries(q.if).every(([s, v]) => look[s]?.pick === v) && Object.entries(q.not ?? {}).some(([s, v]) => [v].flat().includes(look[s]?.pick))), cost = (look) => names.reduce((t, s) => t + num(me.slots[s].costs?.[look[s].pick]), 0)
  const put = (look) => { if (bad(look) || cost(look) > me.budget) { me.onRefuse?.(bad(look) ? 'rule' : 'budget'); return false } past.set(look); me.onChange?.(look); return true }
  extend(me, {
    names, get look() { return past.value }, options: opts, get cost() { return cost(past.value) },
    choose(slot, pick) { if (!opts(slot).includes(pick)) throw new Error(`${slot} has no "${pick}". It has: ${opts(slot).join(', ')}`); return put({ ...me.look, [slot]: { ...me.look[slot], pick } }) },
    /** The next option, or the one before with -1. */ next(slot, way = 1) { const o = opts(slot), i = o.indexOf(me.look[slot].pick); return me.choose(slot, o[(i + way + o.length * 10) % o.length]) },
    paint(slot, color) { opts(slot); return put({ ...me.look, [slot]: { ...me.look[slot], color } }) },
    surprise() { for (let i = 0; i < 40; i++) { const l = Object.fromEntries(names.map((s) => [s, { pick: r.pick(opts(s)), color: me.slots[s].colors ? r.pick(me.slots[s].colors) : me.look[s].color }])); if (!bad(l) && cost(l) <= me.budget) return put(l) } return false },
    undo() { past.undo(); me.onChange?.(me.look) }, redo() { past.redo(); me.onChange?.(me.look) }, /** How many different ones there are. */ get ways() { return names.reduce((n, s) => n * opts(s).length * (me.slots[s].colors?.length ?? 1), 1) },
    /** Is it the same as this? For a "make one like this" game. Gives 0 to 1. */ likeness: (other) => { const n = names.length || 1; return names.filter((s) => other[s]?.pick === me.look[s].pick && (!me.slots[s].colors || other[s]?.color === me.look[s].color)).length / n }, save: () => JSON.stringify(me.look), load(t) { put(JSON.parse(t)) },
    /** Draws it with its middle at x, y. Parts are drawn from about -1 to 1. */
    draw(pen, x, y, size = 100, look = me.look) { pen.save(); pen.translate(num(x), num(y)); const k = clamp(num(size, 100), 0.01, 5000); pen.scale(k, k); for (const s of names) { const o = me.slots[s].options[look[s]?.pick]; if (typeof o === 'function') { pen.save(); o(pen, look[s].color, look); pen.restore() } else if (typeof o === 'string') { pen.font = '1px system-ui,sans-serif'; pen.textAlign = 'center'; pen.textBaseline = 'middle'; const [a, b] = me.slots[s].at ?? [0, 0]; pen.save(); pen.translate(a, b); pen.scale(num(me.slots[s].size, 1), num(me.slots[s].size, 1)); pen.fillText(o, 0, 0); pen.restore() } } pen.restore() },
  })
  return me
}
designer.spec = SPEC
