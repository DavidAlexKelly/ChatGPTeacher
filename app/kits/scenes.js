// Titles, levels, rooms and endings, and moving between them.
import { BUTTON, clamp, configure, el, extend, layer, num } from 'kits/core'
const SPEC = {
  settings: { start: '', change: 'fade', seconds: 0.4, color: '#101820' },
  presets: { fade: {}, cut: { change: 'cut' }, wipe: { change: 'wipe' }, circle: { change: 'circle', seconds: 0.6 } },
  hooks: ['onChange'],
}
/** Each scene can have enter(data), update(dt), draw(pen), leave(). They're made by you. */
export function scenes(all, options) {
  const me = configure('scenes', SPEC, options)
  const sheet = me.change === 'cut' ? null : el('div', { style: `position:fixed;inset:0;z-index:20;pointer-events:none;background:${me.color};opacity:0`, to: document.body })
  let moving = null
  const show = (t) => {
    if (!sheet) return
    if (me.change === 'wipe') { sheet.style.opacity = '1'; sheet.style.transform = `translateX(${(t - 1) * 100}%)` }
    else if (me.change === 'circle') { sheet.style.opacity = t > 0 ? '1' : '0'; sheet.style.clipPath = ''; sheet.style.background = `radial-gradient(circle, transparent ${(1 - t) * 75}%, ${me.color} ${(1 - t) * 75 + 1}%)` }
    else sheet.style.opacity = String(t)
  }
  const swap = (name, data) => { all[me.now]?.leave?.(); me.before = me.now; me.now = name; me.time = 0; all[name].enter?.(data); me.onChange?.(name) }
  extend(me, {
    now: '', before: '', time: 0,
    go(name, data) {
      if (!all[name]) throw new Error(`There's no scene "${name}". There are: ${Object.keys(all).join(', ')}`)
      if (!sheet || !me.now || num(me.seconds) <= 0) { swap(name, data); return }
      moving = { name, data, t: 0, half: false }
    },
    again(data) { me.go(me.now, data) },
    update(dt) {
      if (moving) {
        moving.t += num(dt) / num(me.seconds, 0.4, 0.05, 5)
        if (!moving.half && moving.t >= 1) { moving.half = true; swap(moving.name, moving.data) }
        show(clamp(moving.half ? 2 - moving.t : moving.t, 0, 1))
        if (moving.t >= 2) { moving = null; show(0) }
        if (!moving?.half && moving) return
      }
      me.time += num(dt)
      all[me.now]?.update?.(dt)
    },
    draw(pen) { all[me.now]?.draw?.(pen) },
  })
  me.go(me.start || Object.keys(all)[0])
  return me
}
scenes.spec = SPEC
/** A card over the game, for a title or an ending. Gives back a function that takes it away. */
export function card({ title = '', text = '', button = 'Play', onPress, picture = '', background = '#101820cc', color = '#fff', more = [] } = {}) {
  const over = layer(15)
  Object.assign(over.style, { pointerEvents: 'auto', display: 'grid', placeContent: 'center', justifyItems: 'center', gap: '14px', textAlign: 'center', padding: '20px', background, color })
  const close = () => over.remove()
  if (picture) el('div', { text: picture, style: 'font-size:72px;line-height:1', to: over })
  el('div', { text: title, style: 'font-size:clamp(28px,8vw,52px);line-height:1.1', to: over })
  if (text) el('div', { text, style: 'font-weight:500;max-width:32ch;white-space:pre-line', to: over })
  for (const [words, f] of [[button, onPress], ...more]) if (words) el('button', { type: 'button', text: words, style: BUTTON, to: over, on: { click: () => { close(); f?.() } } })
  return close
}
