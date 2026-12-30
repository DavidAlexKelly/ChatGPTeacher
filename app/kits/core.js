// What every kit shares, so any of them can be used together. Guides: skills/kits.md.
//
// Where things are: x is right, y is up, z is towards you, in metres. A heading
// of 0 looks away (-z), and grows as it turns left, like rotation.y in Three.js.
// Seen from above on a flat canvas, x and z are simply across and down.
export const TAU = Math.PI * 2
export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v))
/** A number whatever it's given: children try 0, minus numbers and enormous ones. */
export const num = (v, or = 0, lo = -1e6, hi = 1e6) => (v === null || v === '' || !Number.isFinite(+v) ? or : clamp(+v, lo, hi))
export const lerp = (a, b, t) => a + (b - a) * t
/** How far to go towards something in this time, the same at any frame rate. */
export const ease = (rate, dt) => 1 - Math.exp(-Math.max(0, rate) * dt)
export const approach = (from, to, by) => (from < to ? Math.min(to, from + by) : Math.max(to, from - by))
/** The short way round from one angle to another. */
export const angleGap = (from, to) => { const d = (to - from) % TAU; return d > Math.PI ? d - TAU : d < -Math.PI ? d + TAU : d }
export const distance = (a, b) => Math.hypot((a.x ?? 0) - (b.x ?? 0), (a.y ?? 0) - (b.y ?? 0), (a.z ?? 0) - (b.z ?? 0))
/** Only across the ground. */
export const flat = (a, b) => Math.hypot(a.x - b.x, (a.z ?? 0) - (b.z ?? 0))
export const ahead = (heading) => ({ x: -Math.sin(heading), z: -Math.cos(heading) })
export const headingTo = (from, to) => Math.atan2(from.x - to.x, (from.z ?? 0) - (to.z ?? 0))
export const clone = (v) => (Array.isArray(v) ? v.map(clone) : v && Object.getPrototypeOf(v) === Object.prototype ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, clone(x)])) : v)

/** Like Object.assign, but a `get` in `more` stays live and isn't fixed at today's value. */
export const extend = (me, more) => Object.defineProperties(me, Object.getOwnPropertyDescriptors(more))

/** Runs `f` in small even steps, so fast things don't go through walls. */
export function steps(seconds, f, size = 1 / 60) {
  let left = clamp(num(seconds), 0, 0.1)
  while (left > 1e-6) { const dt = Math.min(size, left); f(dt); left -= dt }
}

const closest = (word, all) => {
  const far = (a, b) => { const row = [...Array(b.length + 1).keys()]; for (let i = 1; i <= a.length; i++) { let was = row[0]; row[0] = i; for (let j = 1; j <= b.length; j++) { const t = row[j]; row[j] = Math.min(row[j] + 1, row[j - 1] + 1, was + (a[i - 1] === b[j - 1] ? 0 : 1)); was = t } } return row[b.length] }
  return [...all].sort((a, b) => far(word.toLowerCase(), a.toLowerCase()) - far(word.toLowerCase(), b.toLowerCase()))[0]
}
/**
 * Turns options into one object with every setting in it. A preset fills in
 * settings, the options win over it, `parts` swaps how something works, and
 * hooks are called at set moments. Everything can be changed later.
 * A name it doesn't know is an error, so a typing mistake is found at once.
 */
export function configure(kit, { settings = {}, presets = {}, parts = {}, hooks = [] }, options = {}) {
  const { preset, parts: swapped = {}, data = {}, ...own } = typeof options === 'string' ? { preset: options } : options ?? {}
  if (preset && !presets[preset]) throw new Error(`${kit} has no preset "${preset}". It has: ${Object.keys(presets).join(', ')}`)
  const known = [...Object.keys(settings), ...hooks]
  for (const k of Object.keys(own)) if (!known.includes(k)) throw new Error(`${kit} has no setting "${k}". Did you mean "${closest(k, known)}"? Your own things go in data: { }`)
  for (const k of Object.keys(swapped)) if (!parts[k]) throw new Error(`${kit} has no part "${k}". It has: ${Object.keys(parts).join(', ')}`)
  const me = { ...clone(settings), ...clone(presets[preset] ?? {}), ...Object.fromEntries(Object.entries(own).filter(([, v]) => v !== undefined)), data }
  // Numbers that aren't become the usual ones, so nothing has to start from nowhere.
  const place = /^(v?[xyz]|heading|view)$/
  for (const k of Object.keys(own)) if (typeof settings[k] === 'number' && me[k] !== null && typeof me[k] !== 'function' && typeof me[k] !== 'boolean' && typeof me[k] !== 'object') me[k] = place.test(k) ? num(me[k], settings[k], -1e5, 1e5) : Number.isNaN(+me[k]) ? (typeof me[k] === 'number' ? settings[k] : me[k]) : +me[k]
  // A swapped part is also given the usual one, so it can add to it.
  me.parts = Object.fromEntries(Object.entries(parts).map(([k, usual]) => [k, swapped[k] ? (...a) => swapped[k](...a, usual) : usual]))
  return me
}

/**
 * Keeps something round out of walls. A wall is a box { x, z, w, d, turn } or a
 * circle { x, z, r }. Gives back what it hit and which way it was pushed.
 */
export function pushOut(it, r, walls, b = 'z') {
  let hit = null
  for (const w of walls ?? []) {
    if (w === it || w.off) continue
    if (w.y !== undefined && w.h !== undefined && b === 'z' && ((it.y ?? 0) >= w.y + w.h / 2 || (it.y ?? 0) + (it.tall ?? 1.5) <= w.y - w.h / 2)) continue
    let dx = it.x - w.x, dz = it[b] - w[b]
    let nx, nz, deep
    if (w.r !== undefined) {
      const far = Math.hypot(dx, dz)
      deep = w.r + r - far
      if (deep <= 0) continue
      nx = far > 1e-6 ? dx / far : 1; nz = far > 1e-6 ? dz / far : 0
    } else {
      const [s, c] = [Math.sin(w.turn ?? 0), Math.cos(w.turn ?? 0)]
      const [lx, lz] = [dx * c - dz * s, dx * s + dz * c]
      const [hw, hd] = [(w.w ?? 1) / 2, (w.d ?? w.h ?? 1) / 2]
      const [cx, cz] = [clamp(lx, -hw, hw), clamp(lz, -hd, hd)]
      const far = Math.hypot(lx - cx, lz - cz)
      if (far >= r) continue
      let mx, mz
      if (far > 1e-6) { mx = (lx - cx) / far; mz = (lz - cz) / far; deep = r - far }
      else if (hw - Math.abs(lx) < hd - Math.abs(lz)) { mx = Math.sign(lx || 1); mz = 0; deep = hw - Math.abs(lx) + r }
      else { mx = 0; mz = Math.sign(lz || 1); deep = hd - Math.abs(lz) + r }
      nx = mx * c + mz * s; nz = -mx * s + mz * c
    }
    it.x += nx * deep; it[b] += nz * deep
    hit = { wall: w, x: nx, [b]: nz, deep }
  }
  return hit
}
/** Is there nothing between these two? Walls are as above. */
export function clear(a, b, walls) {
  for (const w of walls ?? []) {
    if (w.off) continue
    const [s, c] = [Math.sin(w.turn ?? 0), Math.cos(w.turn ?? 0)]
    const to = (p) => { const [x, z] = [p.x - w.x, (p.z ?? 0) - w.z]; return [x * c - z * s, x * s + z * c] }
    const [[ax, az], [bx, bz]] = [to(a), to(b)]
    const [dx, dz] = [bx - ax, bz - az]
    if (w.r !== undefined) {
      const t = clamp(-(ax * dx + az * dz) / (dx * dx + dz * dz || 1), 0, 1)
      if (Math.hypot(ax + dx * t, az + dz * t) < w.r) return false
      continue
    }
    let [from, till] = [0, 1]
    for (const [p, d, half] of [[ax, dx, (w.w ?? 1) / 2], [az, dz, (w.d ?? w.h ?? 1) / 2]]) {
      if (Math.abs(d) < 1e-9) { if (Math.abs(p) > half) till = -1; continue }
      const [t1, t2] = [(-half - p) / d, (half - p) / d]
      from = Math.max(from, Math.min(t1, t2)); till = Math.min(till, Math.max(t1, t2))
    }
    if (from <= till) return false
  }
  return true
}
/** The height of the ground, given a number or a function of x and z. */
export const heightAt = (ground, x, z) => (typeof ground === 'function' ? num(ground(x, z)) : num(ground))

// ---- things on the page ----
/** An element. Words are always plain text, never HTML. */
export function el(tag, { style = '', text, on = {}, to, ...rest } = {}, ...inside) {
  const e = document.createElement(tag)
  e.style.cssText = style
  if (text !== undefined) e.textContent = text
  for (const [k, v] of Object.entries(rest)) if (v !== undefined) e.setAttribute(k, v)
  for (const [k, f] of Object.entries(on)) e.addEventListener(k, f)
  e.append(...inside.filter(Boolean))
  to?.append(e)
  return e
}
export const BUTTON = 'min-width:44px;min-height:44px;padding:8px 18px;border:0;border-radius:14px;background:#ffc53d;color:#1b2a2f;font:700 18px system-ui,sans-serif;cursor:pointer;touch-action:manipulation'
/** A see-through layer over the game. */
export const layer = (z = 6) => el('div', { style: `position:fixed;inset:0;z-index:${z};pointer-events:none;font:700 18px system-ui,sans-serif;color:#fff;user-select:none;-webkit-user-select:none`, to: document.body })
/** The page itself, with nothing round the edges. */
export function bare(background = '#000') {
  document.documentElement.style.cssText = document.body.style.cssText = `margin:0;height:100%;overflow:hidden;background:${background}`
}
export const typing = (e) => /^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName ?? '')
