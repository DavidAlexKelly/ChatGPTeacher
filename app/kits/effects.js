// Bits in the air: explosions, sparks, smoke, trails, confetti, and screen flashes.
import { ahead, clamp, configure, el, extend, num } from 'kits/core'
const SPEC = {
  settings: { count: 24, speed: 5, spread: Math.PI * 2, up: 3, gravity: 9, drag: 0.5, life: 0.8, size: 0.25, grow: -1, colors: ['#ffd166', '#ef476f', '#ffffff'], floor: null, most: 600, flat: false },
  presets: {
    burst: {}, explosion: { count: 50, speed: 9, up: 5, life: 0.9, size: 0.5, colors: ['#fff3b0', '#ff9f1c', '#e63946', '#555555'] }, sparks: { count: 14, speed: 8, size: 0.1, life: 0.4, colors: ['#fff', '#ffe066'] },
    smoke: { count: 8, speed: 0.8, up: 1.5, gravity: -1, life: 1.6, size: 0.4, grow: 1, colors: ['#aaaaaa', '#cccccc', '#888888'] }, dust: { count: 6, speed: 1.5, up: 0.8, gravity: 0, life: 0.5, size: 0.25, grow: 0.6, colors: ['#d8c3a5', '#e8dcc4'] },
    confetti: { count: 70, speed: 7, up: 9, gravity: 6, drag: 1.4, life: 2.6, size: 0.2, grow: 0, colors: ['#ff595e', '#ffca3a', '#8ac926', '#1982c4', '#6a4c93'] }, splash: { count: 26, speed: 3, up: 6, gravity: 16, size: 0.18, colors: ['#8ecae6', '#ffffff', '#219ebc'] },
    magic: { count: 20, speed: 2, up: 2, gravity: -2, life: 1.1, size: 0.18, colors: ['#c77dff', '#80ffdb', '#fff'] }, hearts: { count: 6, speed: 1, up: 2, gravity: -1, life: 1.2, size: 0.4, colors: ['#ff4d6d'] }, paint: { count: 30, speed: 6, size: 0.35, grow: -0.4, colors: ['#3a86ff', '#ff006e', '#ffbe0b'] },
    leaves: { count: 16, speed: 2, up: 2, gravity: 1.5, drag: 2, life: 2.2, size: 0.25, grow: 0, colors: ['#e07b39', '#a7c957', '#bc4749'] },
  },
  /** How one bit moves. */
  parts: { move(b, dt, how) { const k = Math.exp(-num(how.drag) * dt); b.vx *= k; b.vz *= k; b.vy = (b.vy - num(how.gravity) * dt) * k; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt } },
}
export function effects(options) {
  const base = options && typeof options === 'object' ? options : {}
  const me = configure('effects', SPEC, options)
  let cloud = null
  const trails = new Set()
  extend(me, {
    bits: [],
    /** burst(robot, 'explosion') or burst(robot, { preset: 'smoke', count: 3 }). */
    burst(at, how) {
      const h = how ? configure('effects', SPEC, typeof how === 'string' ? { ...base, preset: how } : { ...base, ...how }) : me
      const n = clamp(Math.round(num(h.count)), 0, 300)
      for (let i = 0; i < n; i++) {
        const a = num(at.heading) + (Math.random() - 0.5) * num(h.spread), d = ahead(a), v = num(h.speed) * (0.3 + Math.random() * 0.7)
        // On a flat side view, bits only go left, right, up and down.
        me.bits.push({ x: num(at.x), y: num(at.y), z: num(at.z), vx: d.x * v, vy: num(h.up) * (0.4 + Math.random() * 0.8) + (h.flat ? d.z * v : 0), vz: h.flat ? 0 : d.z * v, life: num(h.life, 0.8, 0.02, 20) * (0.6 + Math.random() * 0.4), all: num(h.life, 0.8, 0.02, 20), size: num(h.size, 0.25, 0), color: h.colors[i % h.colors.length], how: h })
      }
      const over = me.bits.length - num(me.most, 600, 0, 3000)
      if (over > 0) me.bits.splice(0, over)
    },
    /** Bits left behind something that moves. Gives back a function that ends it. */
    trail(thing, how = 'smoke', perSecond = 20) { const t = { thing, how: typeof how === 'string' ? { preset: how, count: 1 } : { count: 1, ...how }, gap: 1 / num(perSecond, 20, 0.1, 200), left: 0 }; trails.add(t); return () => trails.delete(t) },
    /** The whole screen goes a colour for a moment. */
    flash(color = '#ffffff', seconds = 0.15, much = 0.7) { const e = el('div', { style: `position:fixed;inset:0;z-index:12;pointer-events:none;background:${color};opacity:${clamp(num(much), 0, 1)};transition:opacity ${num(seconds)}s`, to: document.body }); requestAnimationFrame(() => requestAnimationFrame(() => (e.style.opacity = '0'))); setTimeout(() => e.remove(), num(seconds) * 1000 + 100) },
    update(dt) {
      dt = clamp(num(dt), 0, 0.1)
      for (const t of trails) { if (t.thing.off) continue; t.left -= dt; while (t.left <= 0) { t.left += t.gap; me.burst(t.thing, t.how) } }
      me.bits = me.bits.filter((b) => { b.life -= dt; b.how.parts.move(b, dt, b.how); if (b.how.floor !== null && b.y < num(b.how.floor)) { b.y = num(b.how.floor); b.vy *= -0.4 } return b.life > 0 })
      if (cloud) {
        const { pos, col, sizes, mesh, c } = cloud
        me.bits.forEach((b, i) => { pos.setXYZ(i, b.x, b.y, b.z); c.set(b.color); col.setXYZ(i, c.r, c.g, c.b); sizes.setX(i, me.sizeOf(b)) })
        mesh.geometry.setDrawRange(0, me.bits.length); pos.needsUpdate = col.needsUpdate = sizes.needsUpdate = true
      }
    },
    sizeOf: (b) => Math.max(0, b.size * (1 + num(b.how.grow) * (1 - b.life / b.all))),
    /** With kits/stage-2d: call it when drawing. */
    draw(stage) { const p = stage.pen; for (const b of me.bits) { p.globalAlpha = clamp(b.life / b.all * 2, 0, 1); stage.circle(b, me.sizeOf(b) / 2, b.color) } p.globalAlpha = 1 },
    /** With kits/stage-3d: call it once, and they draw themselves. */
    use3d({ THREE, scene }) {
      const n = num(me.most, 600, 1, 3000), g = new THREE.BufferGeometry(), at = (k, s) => { const a = new THREE.BufferAttribute(new Float32Array(n * s), s); g.setAttribute(k, a); return a }
      const m = new THREE.PointsMaterial({ size: 1, vertexColors: true })
      m.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('uniform float size;', 'attribute float bits; uniform float size;').replace('gl_PointSize = size;', 'gl_PointSize = size * bits;') }
      const mesh = new THREE.Points(g, m); mesh.frustumCulled = false
      cloud = { pos: at('position', 3), col: at('color', 3), sizes: at('bits', 1), mesh, c: new THREE.Color() }
      g.setDrawRange(0, 0); scene.add(mesh)
      return me
    },
  })
  return me
}
effects.spec = SPEC
