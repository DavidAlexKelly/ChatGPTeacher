// What's shown over a game: scores, bars, timers, messages, maps, menus.
import { BUTTON, clamp, configure, el, extend, layer, num } from 'kits/core'
const SPEC = {
  settings: { color: '#ffffff', back: '#10182088', accent: '#ffc53d', size: 18, round: 14, font: 'system-ui,sans-serif' },
  presets: { clean: {}, bold: { size: 24, back: '#101820' }, arcade: { font: 'ui-monospace,monospace', back: '#000', color: '#7dff9b', accent: '#ff5ac8', round: 0 }, paper: { back: '#fff8e7ee', color: '#3b2f2f', accent: '#e76f51' }, bare: { back: 'transparent' } },
}
const CORNERS = { 'top-left': 'top:10px;left:10px;align-items:flex-start', top: 'top:10px;left:50%;transform:translateX(-50%);align-items:center', 'top-right': 'top:10px;right:10px;align-items:flex-end', 'bottom-left': 'bottom:10px;left:10px;align-items:flex-start', bottom: 'bottom:10px;left:50%;transform:translateX(-50%);align-items:center', 'bottom-right': 'bottom:10px;right:10px;align-items:flex-end', middle: 'top:38%;left:50%;transform:translateX(-50%);align-items:center' }
export const clockWords = (s) => { const t = Math.max(0, num(s)); return `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}` }
export function hud(options) {
  const me = configure('hud', SPEC, options)
  const over = layer(8)
  Object.assign(over.style, { fontFamily: me.font, fontSize: `${num(me.size, 18, 8, 80)}px`, color: me.color })
  const spots = {}
  const spot = (c = 'top-left') => (spots[c] ??= el('div', { style: `position:absolute;display:flex;flex-direction:column;gap:6px;${CORNERS[c] ?? CORNERS['top-left']}`, to: over }))
  const pill = `padding:5px 12px;border-radius:${num(me.round)}px;background:${me.back};white-space:pre-line`
  const shown = new Map()
  let news = null
  const drop = (n) => { shown.get(n)?.e.remove(); shown.delete(n) }
  extend(me, {
    /** Words in a corner. Call it again with the same name to change them. */
    text(name, words, corner) { let s = shown.get(name); if (!s) shown.set(name, s = { e: el('div', { style: pill, to: spot(corner) }) }); const w = String(words); if (s.w !== w) s.e.textContent = s.w = w },
    /** A bar from 0 to `most`. */
    bar(name, value, most = 100, { corner, color = me.accent, wide = 140, label = '' } = {}) {
      let s = shown.get(name)
      if (!s) { const fill = el('div', { style: `height:100%;border-radius:6px;background:${color};transition:width .15s` }); const words = el('div', { text: label }); s = { fill, words, e: el('div', { role: 'meter', 'aria-label': label || name, style: pill, to: spot(corner) }, label && words, el('div', { style: `width:${wide}px;height:12px;border-radius:6px;background:#0006;overflow:hidden` }, fill)) }; shown.set(name, s) }
      s.fill.style.width = `${clamp(num(value) / Math.max(1e-6, num(most, 100)), 0, 1) * 100}%`; s.fill.style.background = color
    },
    /** One picture for each, such as hearts. */
    icons(name, count, icon = '❤️', corner, most = 0, empty = '🖤') { const n = clamp(Math.round(num(count)), 0, 20); me.text(name, icon.repeat(n) + empty.repeat(clamp(most - n, 0, 20)), corner) },
    time(name, seconds, corner = 'top') { me.text(name, clockWords(seconds), corner) },
    /** Big words for a moment. */
    message(words, seconds = 2) { news?.remove(); clearTimeout(me.newsTimer); news = el('div', { text: words, style: `${pill};font-size:1.6em;text-align:center`, to: spot('middle') }); const e = news; me.newsTimer = setTimeout(() => e.remove(), clamp(num(seconds, 2), 0, 60) * 1000) },
    remove: drop,
    clear() { for (const n of [...shown.keys()]) drop(n); news?.remove() },
    button(name, words, onPress, corner = 'bottom') { drop(name); const e = el('button', { type: 'button', text: words, style: `${BUTTON};background:${me.accent};pointer-events:auto`, to: spot(corner), on: { click: onPress } }); shown.set(name, { e }); return e },
    /** A list to choose from. Options are words, or { text, off }. */
    menu(title, options, onPick) {
      const e = el('div', { style: `position:absolute;inset:0;display:grid;place-content:center;gap:10px;background:#0009;pointer-events:auto;text-align:center;overflow:auto;padding:16px`, to: over })
      el('div', { text: title, style: 'font-size:1.6em', to: e })
      options.forEach((o, i) => { const b = el('button', { type: 'button', text: o.text ?? o, style: `${BUTTON};background:${me.accent}`, to: e, on: { click: () => { e.remove(); onPick(i, o) } } }); b.disabled = !!o.off; if (o.off) b.style.opacity = '0.45' })
      return () => e.remove()
    },
    /** A small map. things: [{ x, z, color, big }]. Call it in every frame. */
    map(name, things, { around = { x: 0, z: 0 }, range = 40, size = 110, corner = 'top-right' } = {}) {
      let s = shown.get(name)
      if (!s) { const c = el('canvas', { width: size * 2, height: size * 2, style: `width:${size}px;height:${size}px;border-radius:50%;background:${me.back};border:2px solid ${me.color}`, to: spot(corner) }); shown.set(name, s = { e: c, pen: c.getContext('2d') }) }
      const p = s.pen; p.clearRect(0, 0, size * 2, size * 2)
      for (const t of things) { const [x, y] = [size + (t.x - around.x) / range * size, size + ((t.z ?? -t.y) - (around.z ?? -around.y)) / range * size]; if (Math.hypot(x - size, y - size) > size) continue; p.fillStyle = t.color ?? '#fff'; p.beginPath(); p.arc(x, y, num(t.big, 1) * 7, 0, 7); p.fill() }
    },
    /** Words that float over a place on the screen, from stage.onScreen or stage.toScreen. */
    label(name, words, at) { let s = shown.get(name); if (!at) return drop(name); if (!s) shown.set(name, s = { e: el('div', { style: `${pill};position:absolute;transform:translate(-50%,-120%);white-space:nowrap`, to: over }) }); s.e.textContent = words; s.e.style.left = `${at.x}px`; s.e.style.top = `${at.y}px` },
    dispose() { over.remove() },
  })
  return me
}
hud.spec = SPEC
