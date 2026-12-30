// Watching a game: following, circling, from above, along a path, shaking, split screen.
import { ahead, angleGap, clamp, clear, configure, ease, extend, lerp, num } from 'kits/core'
const SPEC = {
  settings: {
    /** A Three.js camera, or a stage from kits/stage-2d. */
    camera: null, stage: null, target: null,
    style: 'behind', distance: 7, height: 3, lookUp: 1, lookAhead: 2, smooth: 6, angle: 0, pitch: 0.4, spin: 0, spot: { x: 0, y: 8, z: 14 }, path: [], along: 0, zoom: 1,
    /** 2D: how far the target can move before the picture does, and the edges of the world. */
    slack: 0, limits: null, shakeFade: 5, /** 3D: { x, z, w, d, h } not to look through. It comes in closer instead. */ walls: null,
  },
  presets: {
    chase: {}, close: { distance: 4, height: 1.8 }, shoulder: { style: 'orbit', distance: 3.5, height: 1.6, pitch: 0.15 }, orbit: { style: 'orbit', distance: 8 },
    above: { style: 'above', distance: 20 }, slant: { style: 'slant', distance: 14, height: 14 }, side: { style: 'side', distance: 14, height: 2 }, fixed: { style: 'fixed' }, rail: { style: 'rail' }, eyes: { style: 'eyes', height: 1.6, smooth: 50 }, turntable: { style: 'orbit', spin: 0.4 },
  },
  parts: {
    /** Where the camera wants to be, and what it looks at. */
    want(me, t) {
      const h = num(t.heading), a = ahead(h), d = num(me.distance, 7), up = num(me.height)
      const at = { x: num(t.x), y: num(t.y), z: num(t.z) }
      const look = { x: at.x + a.x * num(me.lookAhead), y: at.y + num(me.lookUp), z: at.z + a.z * num(me.lookAhead) }
      const from = (x, y, z, l = { ...at, y: at.y + num(me.lookUp) }) => ({ x: at.x + x, y: at.y + y, z: at.z + z, look: l })
      switch (me.style) {
        case 'orbit': { const b = ahead(me.angle), c = Math.cos(me.pitch); return from(-b.x * d * c, num(me.lookUp) + Math.sin(me.pitch) * d, -b.z * d * c) }
        case 'above': return from(0, d, 0.01)
        case 'slant': return from(0, up, d)
        case 'side': return from(0, up, d)
        case 'fixed': return { ...me.spot, look: { ...at, y: at.y + num(me.lookUp) } }
        case 'eyes': return { x: at.x, y: at.y + up, z: at.z, look: { x: at.x + a.x * 9, y: at.y + up + Math.sin(num(t.pitch)) * 9, z: at.z + a.z * 9 } }
        case 'rail': { const p = me.path; if (p.length < 2) return from(0, up, d); const s = clamp(num(me.along), 0, 1) * (p.length - 1), i = Math.min(p.length - 2, Math.floor(s)), k = s - i; return { x: lerp(p[i].x, p[i + 1].x, k), y: lerp(p[i].y, p[i + 1].y, k), z: lerp(p[i].z, p[i + 1].z, k), look: at } }
        default: return from(-a.x * d, up, -a.z * d, look)
      }
    },
  },
}
export function follow(options) {
  const me = configure('camera', SPEC, options)
  let first = true, shaking = 0
  const seen = { x: 0, y: 0, z: 0 }
  extend(me, {
    /** Adds a shake: 0.1 is a bump, 1 is an earthquake. */
    shake(much = 0.3) { shaking = clamp(shaking + num(much), 0, 2) },
    /** Turns an orbiting camera, such as by a drag. */
    turn(across, up = 0) { me.angle -= num(across); me.pitch = clamp(me.pitch + num(up), -0.3, 1.5) },
    /** Goes straight there, with no smoothing. */
    cut() { first = true },
    update(dt) {
      const t = me.target ?? { x: 0, y: 0, z: 0 }
      const k = first ? 1 : ease(num(me.smooth, 6), dt)
      first = false
      shaking *= Math.exp(-num(me.shakeFade, 5, 0) * dt); if (shaking < 0.005) shaking = 0
      const wobble = () => (Math.random() * 2 - 1) * shaking * 0.5
      if (me.stage) {
        const s = me.stage, slack = num(me.slack, 0, 0)
        for (const [axis, more] of [['x', num(me.lookAhead) * (me.style === 'behind' ? 0 : 1)], [s.view === 'side' ? 'y' : 'z', 0]]) {
          seen[axis] ??= 0
          const gap = num(t[axis]) + more + (axis === 'y' ? num(me.lookUp) : 0) - seen[axis]
          if (Math.abs(gap) > slack) seen[axis] += (gap - Math.sign(gap) * slack) * k
          if (me.limits) {
            const e = s.edges, half = axis === 'x' ? (e.right - e.left) / 2 : Math.abs(e.top - e.bottom) / 2
            const [lo, hi] = me.limits[axis] ?? [-Infinity, Infinity]
            seen[axis] = hi - lo < half * 2 ? (lo + hi) / 2 : clamp(seen[axis], lo + half, hi - half)
          }
          s[axis] = seen[axis] + wobble()
        }
        s.zoom = lerp(s.zoom, num(me.zoom, 1, 0.01), k)
        return
      }
      const c = me.camera
      if (!c) return
      me.angle += num(me.spin) * dt
      if (me.style === 'orbit' && me.lockOn) me.angle += angleGap(me.angle, Math.atan2(num(t.x) - me.lockOn.x, num(t.z) - me.lockOn.z)) * k
      const w = me.parts.want(me, t)
      if (me.walls?.length && ['behind', 'orbit', 'slant', 'side'].includes(me.style)) {
        const from = { x: num(t.x), y: num(t.y) + num(me.lookUp), z: num(t.z) }
        // Try the whole way out, then closer and closer.
        for (let part = 1; part > 0.1; part -= 0.1) {
          const at = { x: lerp(from.x, w.x, part), y: lerp(from.y, w.y, part), z: lerp(from.z, w.z, part) }
          if (part > 0.2 && !clear(from, at, me.walls.filter((q) => q.h === undefined || q.h > Math.min(from.y, at.y)))) continue
          Object.assign(w, part < 1 ? { x: lerp(from.x, w.x, part - 0.05), y: at.y, z: lerp(from.z, w.z, part - 0.05) } : at); break
        }
      }
      if (me.style === 'above') c.up.set(0, 0, -1); else c.up.set(0, 1, 0)
      c.position.x += (w.x - c.position.x) * k; c.position.y += (w.y - c.position.y) * k; c.position.z += (w.z - c.position.z) * k
      for (const a of ['x', 'y', 'z']) seen[a] += (w.look[a] - seen[a]) * k
      c.lookAt(seen.x + wobble(), seen.y + wobble(), seen.z + wobble())
    },
    lockOn: null,
  })
  return me
}
follow.spec = SPEC
/** Draws a stage from kits/stage-3d once for each camera, side by side: stage.draw = (dt) => split(stage, [a, b], { dt }). */
export function split(stage, cameras, { dt = 0, upDown = innerHeight > innerWidth } = {}) {
  const { renderer: r, scene } = stage, n = cameras.length || 1
  r.setScissorTest(true)
  cameras.forEach((c, i) => {
    const [x, y, w, h] = upDown ? [0, innerHeight * (1 - (i + 1) / n), innerWidth, innerHeight / n] : [innerWidth * i / n, 0, innerWidth / n, innerHeight]
    r.setViewport(x, y, w, h); r.setScissor(x, y, w, h); c.aspect = w / h; c.updateProjectionMatrix(); stage.ready?.(i ? 0 : dt, c); r.render(scene, c)
  })
  r.setScissorTest(false); r.setViewport(0, 0, innerWidth, innerHeight)
}
