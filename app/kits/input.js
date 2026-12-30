// Keys, mouse and touch as one thing: named actions, a stick, swipes and drags.
import { clamp, configure, el, extend, layer, num, typing } from 'kits/core'
const WASD = { left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'], up: ['KeyW', 'ArrowUp'], down: ['KeyS', 'ArrowDown'] }
const SPEC = {
  settings: {
    /** name: { keys, button } or name: [keys]. The button is what's drawn for touch. */
    actions: {}, axes: WASD, stick: true, dead: 0.15, canvas: null, swipe: 30, tiltRange: 30, active: true, show: 'touch',
  },
  presets: {
    walk: {},
    drive: { stick: false, actions: { gas: { keys: ['KeyW', 'ArrowUp'], button: '▲' }, brake: { keys: ['KeyS', 'ArrowDown'], button: '▼' }, left: { keys: ['KeyA', 'ArrowLeft'], button: '◀', side: 'left' }, right: { keys: ['KeyD', 'ArrowRight'], button: '▶', side: 'left' } } },
    platform: { stick: false, actions: { jump: { keys: ['Space', 'KeyW', 'ArrowUp'], button: '⬆' }, left: { keys: ['KeyA', 'ArrowLeft'], button: '◀', side: 'left' }, right: { keys: ['KeyD', 'ArrowRight'], button: '▶', side: 'left' } } },
    shooter: { actions: { fire: { keys: ['Space', 'KeyF'], button: '🎯' } } },
    tap: { stick: false },
  },
  hooks: ['onPress', 'onRelease', 'onTap', 'onSwipe', 'onDrag', 'onDrop'],
}
export function input(options) {
  const me = configure('input', SPEC, options)
  const keys = new Set(), held = new Set(), fresh = new Set()
  const actions = Object.fromEntries(Object.entries(me.actions).map(([k, a]) => [k, Array.isArray(a) ? { keys: a } : a]))
  const stop = new AbortController()
  const on = (what, name, f) => what.addEventListener(name, f, { signal: stop.signal, passive: false })
  const stick = { id: null, x: 0, y: 0 }
  const tilt = { x: 0, y: 0 }
  const press = (n) => { if (!me.active || held.has(n)) return; held.add(n); fresh.add(n); me.onPress?.(n) }
  const release = (n) => { if (held.delete(n)) me.onRelease?.(n) }
  const axis = (a, b) => Number(me.axes[b]?.some((k) => keys.has(k)) || held.has(b)) - Number(me.axes[a]?.some((k) => keys.has(k)) || held.has(a))
  const soft = (v) => (Math.abs(v) < num(me.dead, 0.15, 0, 0.9) ? 0 : v)
  extend(me, {
    pointer: { x: 0, y: 0, down: false },
    /** Is it held right now? */
    pressing: (name) => me.active && held.has(name),
    /** True once for each press. */
    pressed: (name) => me.active && fresh.delete(name),
    /** -1 to 1. y is up, or ahead. */
    get x() { return me.active ? clamp(axis('left', 'right') + soft(stick.x), -1, 1) : 0 },
    get y() { return me.active ? clamp(axis('down', 'up') + soft(stick.y), -1, 1) : 0 },
    tilt, press, release,
    /** Asks to use the tilt of a tablet. Call it from a tap. */
    async useTilt() {
      try { await globalThis.DeviceOrientationEvent?.requestPermission?.() } catch { return false }
      on(window, 'deviceorientation', (e) => { const r = num(me.tiltRange, 30, 1, 90); tilt.x = clamp(num(e.gamma) / r, -1, 1); tilt.y = clamp(-num(e.beta) / r, -1, 1) })
      return true
    },
    clear() { for (const n of [...held]) release(n); keys.clear(); fresh.clear(); stick.x = stick.y = 0 },
    dispose() { stop.abort(); over.remove() },
  })

  on(window, 'keydown', (e) => {
    if (typing(e) || !me.active) return
    const mine = Object.entries(actions).filter(([, a]) => a.keys?.includes(e.code))
    if (mine.length || Object.values(me.axes).some((k) => k.includes(e.code))) e.preventDefault()
    keys.add(e.code)
    if (!e.repeat) for (const [n] of mine) press(n)
  })
  on(window, 'keyup', (e) => { keys.delete(e.code); for (const [n, a] of Object.entries(actions)) if (a.keys?.includes(e.code) && !a.keys.some((k) => keys.has(k))) release(n) })
  on(window, 'blur', () => me.clear())

  // ---- touch ----
  const over = layer(7)
  let shown = false
  const side = { left: 0, right: 0 }
  function showButtons() {
    if (shown) return
    shown = true
    for (const [name, a] of Object.entries(actions)) {
      if (!a.button) continue
      const where = a.side ?? 'right'
      const b = el('button', { type: 'button', text: a.button, 'aria-label': a.label ?? name, to: over, style: `position:absolute;${where}:${16 + side[where]++ * 80}px;bottom:22px;width:68px;height:68px;border-radius:50%;border:2px solid #fff;background:#0007;color:#fff;font-size:26px;pointer-events:auto;touch-action:none` })
      on(b, 'pointerdown', (e) => { e.preventDefault(); try { b.setPointerCapture(e.pointerId) } catch { /* Made up in a test. */ } press(name) })
      for (const n of ['pointerup', 'pointercancel']) on(b, n, () => release(name))
    }
  }
  if (me.show === 'always' || (me.show === 'touch' && matchMedia('(pointer: coarse)').matches)) showButtons()
  const knob = el('div', { to: over, style: 'position:absolute;width:56px;height:56px;margin:-28px;border-radius:50%;background:#fff6;border:2px solid #fff;display:none' })
  const ground = me.canvas ?? window
  if (me.canvas) me.canvas.style.touchAction = 'none'
  const drags = new Map()
  const spot = (e) => { const r = me.canvas?.getBoundingClientRect(); return { x: e.clientX - (r?.left ?? 0), y: e.clientY - (r?.top ?? 0) } }
  on(ground, 'pointerdown', (e) => {
    if (!me.active || e.target?.closest?.('button,input,select,textarea,a')) return
    if (e.pointerType === 'touch' && me.show === 'touch') showButtons()
    const p = spot(e)
    if (e.pointerType === 'touch' && me.stick && stick.id === null && e.clientX < innerWidth / 2) {
      Object.assign(stick, { id: e.pointerId, fromX: e.clientX, fromY: e.clientY })
      Object.assign(knob.style, { display: 'block', left: `${e.clientX}px`, top: `${e.clientY}px` })
      return
    }
    Object.assign(me.pointer, p, { down: true })
    drags.set(e.pointerId, { from: p, last: p, at: performance.now() })
  })
  on(window, 'pointermove', (e) => {
    const p = spot(e)
    if (e.pointerId === stick.id) {
      const [x, y] = [(e.clientX - stick.fromX) / 45, (e.clientY - stick.fromY) / 45]
      const far = Math.max(1, Math.hypot(x, y))
      stick.x = x / far; stick.y = -y / far
      Object.assign(knob.style, { left: `${stick.fromX + stick.x * 45}px`, top: `${stick.fromY - stick.y * 45}px` })
      return
    }
    Object.assign(me.pointer, p)
    const d = drags.get(e.pointerId)
    if (d && me.active) { me.onDrag?.({ ...p, dx: p.x - d.last.x, dy: p.y - d.last.y, from: d.from }); d.last = p }
  })
  const up = (e) => {
    if (e.pointerId === stick.id) { Object.assign(stick, { id: null, x: 0, y: 0 }); knob.style.display = 'none' }
    const d = drags.get(e.pointerId)
    if (!d) return
    drags.delete(e.pointerId)
    me.pointer.down = drags.size > 0
    if (!me.active || e.type === 'pointercancel') return
    const [dx, dy] = [d.last.x - d.from.x, d.last.y - d.from.y]
    me.onDrop?.({ ...d.last, dx, dy, from: d.from })
    if (Math.hypot(dx, dy) < 10) me.onTap?.(d.last)
    else if (Math.hypot(dx, dy) > num(me.swipe, 30, 5, 500) && performance.now() - d.at < 600) me.onSwipe?.(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up')
  }
  on(window, 'pointerup', up)
  on(window, 'pointercancel', up)
  return me
}
input.spec = SPEC
