// Land that goes on: hills, islands, mountains, canyons, moons, and little planets.
import { clamp, configure, extend, num } from 'kits/core'
import { random } from 'kits/random'
const SPEC = {
  settings: { seed: 7, size: 160, high: 12, wide: 40, rough: 4, style: 'hills', water: null, flat: 8, detail: 96, colors: [[0, '#e9d8a6'], [0.12, '#80b918'], [0.55, '#55a630'], [0.75, '#8d99ae'], [0.9, '#ffffff']] },
  presets: {
    hills: {}, island: { style: 'island', water: 1.2, high: 14 }, mountains: { style: 'peaks', high: 34, wide: 60 }, canyon: { style: 'canyon', high: 18, colors: [[0, '#bc6c25'], [0.4, '#dda15e'], [0.8, '#e76f51']] }, desert: { style: 'dunes', high: 5, wide: 30, rough: 2, colors: [[0, '#e6b566'], [0.7, '#f4d58d']] },
    moon: { style: 'craters', high: 5, wide: 50, colors: [[0, '#6c757d'], [0.5, '#adb5bd'], [1, '#dee2e6']] }, snow: { high: 16, colors: [[0, '#dbeafe'], [0.5, '#ffffff']] }, seabed: { high: 6, colors: [[0, '#d8c48a'], [0.6, '#b8a46a']] }, plain: { high: 0.8, wide: 60 },
  },
  parts: {
    /** 0 to 1 for how high it is somewhere. */
    shape(me, x, z, r) {
      const [u, v, k] = [x / num(me.wide, 40, 0.5), z / num(me.wide, 40, 0.5), clamp(Math.round(num(me.rough, 4)), 1, 8)], n = r.noise(u + 50, v + 50, k)
      switch (me.style) {
        case 'island': return clamp(n * 1.3 - Math.hypot(x, z) / num(me.size, 160, 1) * 1.7 + 0.25, 0, 1)
        case 'peaks': return (1 - Math.abs(n * 2 - 1)) ** 2.5
        case 'canyon': { const d = Math.abs(r.noise(u * 0.7 + 9, v * 0.7, 2) - 0.5) * 9; return clamp(d, 0, 1) * (0.75 + n * 0.25) }
        case 'dunes': return Math.abs(Math.sin(u * 5 + n * 4)) * 0.7 + n * 0.3
        case 'craters': { let h = 0.55 + n * 0.25; const [i, j] = [Math.floor(u * 2), Math.floor(v * 2)]; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const q = r.noise((i + a) * 7.3 + 0.5, (j + b) * 5.1 + 0.5), d = Math.hypot(u * 2 - i - a - 0.5, v * 2 - j - b - 0.5) / (0.25 + q * 0.4); if (d < 1.3) h += d < 1 ? (d * d - 1) * 0.35 + 0.1 : (1.3 - d) * 0.33 } return clamp(h, 0, 1) }
        default: return n
      }
    },
  },
}
export function terrain(options) {
  const me = configure('terrain', SPEC, options)
  const r = random(me.seed), dug = []
  extend(me, {
    /** For any kit's `ground`. The middle is kept flat, for a start. */
    ground(x, z) { const far = Math.hypot(x, z), f = num(me.flat, 8, 0), k = f > 0 ? clamp((far - f) / (f * 1.5), 0, 1) : 1, mid = me.style === 'island' ? 0.45 : 0.3; let h = (mid + (me.parts.shape(me, x, z, r) - mid) * k * k * (3 - 2 * k)) * num(me.high, 12); for (const d of dug) { const q = Math.hypot(x - d.x, z - d.z) / d.r; if (q < 1) h += (d.level !== undefined ? d.level - h : d.up) * (1 - q * q) ** 2 } return h },
    /** Digs a hole (up is below 0), builds a hill, or flattens to a level. Make the mesh after. */
    shapeAt(x, z, radius, how = {}) { dug.push({ x, z, r: Math.max(0.1, num(radius, 5)), up: num(how.up), level: how.level }) },
    steepness: (x, z) => Math.hypot(me.ground(x + 0.5, z) - me.ground(x - 0.5, z), me.ground(x, z + 0.5) - me.ground(x, z - 0.5)),
    wet: (x, z) => me.water !== null && me.ground(x, z) < num(me.water),
    /** Good places for trees and rocks: dry, not steep, and apart. */
    scatter(count = 60, { apart = 3, steep = 0.7, inner = 6, outer = num(me.size, 160) / 2 - 2 } = {}) { const out = [], rr = random(`${me.seed}s${count}`); for (let i = 0; i < count * 12 && out.length < count; i++) { const x = rr.between(-outer, outer), z = rr.between(-outer, outer); if (Math.hypot(x, z) < inner || me.wet(x, z) || me.steepness(x, z) > steep || out.some((o) => Math.hypot(o.x - x, o.z - z) < apart)) continue; out.push({ x, y: me.ground(x, z), z, heading: rr.between(0, 6.28), size: rr.between(0.7, 1.4), r: 0.5 }) } return out },
    colorAt(h) { const t = clamp(h / Math.max(0.01, num(me.high, 12)), 0, 1); return [...me.colors].reverse().find(([at]) => t >= at)?.[1] ?? me.colors[0][1] },
    /** With water, if it has any. Make the stage with floor: ''. */
    mesh(THREE, { waterColor = '#2a9dcc' } = {}) {
      const s = num(me.size, 160, 1, 5000), d = clamp(Math.round(num(me.detail, 96)), 4, 256), g = new THREE.PlaneGeometry(s, s, d, d); g.rotateX(-Math.PI / 2)
      const p = g.attributes.position, col = new Float32Array(p.count * 3), c = new THREE.Color()
      for (let i = 0; i < p.count; i++) { const h = me.ground(p.getX(i), p.getZ(i)); p.setY(i, h); c.set(me.colorAt(h)).offsetHSL(0, 0, (r.noise(p.getX(i), p.getZ(i)) - 0.5) * 0.05); col.set([c.r, c.g, c.b], i * 3) }
      g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.computeVertexNormals()
      const land = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: d < 60 })); land.receiveShadow = true
      const all = new THREE.Group(); all.add(land)
      if (me.water !== null) { const w = new THREE.Mesh(new THREE.PlaneGeometry(s * 3, s * 3), new THREE.MeshStandardMaterial({ color: waterColor, transparent: true, opacity: 0.8, roughness: 0.2 })); w.rotation.x = -Math.PI / 2; w.position.y = num(me.water); all.add(w) }
      return all
    },
    /** A little round world to look at or fly past. */
    planet(THREE, radius = 10, bumps = 0.15) { const g = new THREE.IcosahedronGeometry(radius, 24), p = g.attributes.position, col = new Float32Array(p.count * 3), v = new THREE.Vector3(), c = new THREE.Color(); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).normalize(); const n = (r.noise(v.x * 2 + 9, v.y * 2 + 9, 4) + r.noise(v.z * 2 + 30, v.y * 2 + 5, 4)) / 2, h = Math.max(me.water !== null ? 0.45 : 0, n); v.multiplyScalar(radius * (1 + (h - 0.5) * bumps * 2)); p.setXYZ(i, v.x, v.y, v.z); c.set(me.water !== null && n < 0.45 ? '#2a9dcc' : me.colorAt(clamp((h - 0.3) * 2, 0, 1) * num(me.high, 12))); col.set([c.r, c.g, c.b], i * 3) } g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.computeVertexNormals(); return new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 })) },
    /** The line of the land from the side, for kits/ride or a 2D background. */
    line: (from, to, every = 0.5) => { const o = []; for (let x = from; x <= to && o.length < 5000; x += Math.max(0.05, every)) o.push({ x, y: me.ground(x, 0) }); return o },
  })
  return me
}
terrain.spec = SPEC
