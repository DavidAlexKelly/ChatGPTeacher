// A pretend page, so kits that make a canvas or a button can be run in Node.
// It draws nothing: e2e/kits.spec.ts looks at the real thing.
class Page extends EventTarget {}
const pen = (canvas) => new Proxy({ canvas }, {
  get: (t, k) => k in t ? t[k] : k === 'measureText' ? (s) => ({ width: String(s).length * 8 })
    : k === 'getImageData' || k === 'createImageData' ? (...a) => { const [w, h] = a.slice(-2); return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) } }
    : /Gradient$/.test(String(k)) ? () => ({ addColorStop() {} })
    : (...a) => { for (const v of a) if (typeof v === 'number' && !Number.isFinite(v)) throw new Error(`pen.${String(k)}(${a.join(', ')})`) },
  set: (t, k, v) => { if (typeof v === 'number' && !Number.isFinite(v)) throw new Error(`pen.${String(k)} = ${v}`); t[k] = v; return true },
})
class Element extends EventTarget {
  constructor(tag) { super(); this.tagName = tag.toUpperCase(); this.style = {}; this.children = []; this.textContent = '' }
  append(...e) { this.children.push(...e); for (const c of e) if (c && typeof c === 'object') c.parent = this }
  prepend(...e) { this.children.unshift(...e) }
  remove() { if (this.parent) this.parent.children = this.parent.children.filter((c) => c !== this) }
  setAttribute(k, v) { this[k] = v }
  getContext() { return (this.pen ??= pen(this)) }
  getBoundingClientRect() { return { left: 0, top: 0, width: 800, height: 600 } }
  toDataURL() { return 'data:image/png;base64,' }
  closest() { return null }
}
const page = new Page()
export const all = (e = document.body) => e.children.flatMap((c) => (c instanceof Element ? [c, ...all(c)] : []))
export const key = (code, down = true) => { const e = new Event(down ? 'keydown' : 'keyup'); e.code = code; page.dispatchEvent(e) }
Object.assign(globalThis, {
  window: page, innerWidth: 800, innerHeight: 600, devicePixelRatio: 1, matchMedia: () => ({ matches: false }),
  addEventListener: page.addEventListener.bind(page), removeEventListener: page.removeEventListener.bind(page),
  document: { createElement: (t) => new Element(t), body: new Element('body'), documentElement: new Element('html'), hidden: false, addEventListener() {}, removeEventListener() {} },
  requestAnimationFrame: (f) => setTimeout(() => f(performance.now()), 4), cancelAnimationFrame: clearTimeout,
})
