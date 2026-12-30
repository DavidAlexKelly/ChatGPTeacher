// A world of blocks to place and break.
import { clamp, configure, extend, num } from 'kits/core'
import { random } from 'kits/random'
const SPEC = {
  settings: { size: 32, high: 24, seed: 3, style: 'hills', chunk: 16, blocks: { grass: '#6ab04c', dirt: '#8d6e4a', stone: '#8395a7', sand: '#f6e58d', wood: '#a0693d', leaf: '#3c9d4e', brick: '#c0563f', glass: '#c7ecee', gold: '#f9ca24', snow: '#ffffff', water: '#4a90d9' } },
  presets: { hills: {}, flat: { style: 'flat' }, islands: { style: 'islands' }, caves: { style: 'caves' }, empty: { style: 'empty' }, tower: { style: 'flat', size: 12, high: 48 } },
  hooks: ['onChange'],
  parts: {
    /** What's at a place to begin with: a block's name, or nothing. */
    make(me, x, y, z, r) {
      if (me.style === 'empty') return null
      if (me.style === 'flat') return y === 0 ? 'stone' : y === 1 ? 'dirt' : y === 2 ? 'grass' : null
      const h = me.style === 'islands' ? Math.floor(r.noise(x / 12, z / 12, 3) * 14 - 2) : Math.floor(4 + r.noise(x / 18, z / 18, 3) * 9)
      if (y > h) return y <= 3 && me.style === 'islands' ? 'water' : null
      if (me.style === 'caves' && y > 0 && y < h && Math.abs(r.noise(x / 6 + y / 5, z / 6 - y / 7, 2) - 0.5) < 0.05) return null
      return y === h ? (h < 5 && me.style === 'islands' ? 'sand' : 'grass') : y > h - 3 ? 'dirt' : r.noise(x * 0.9, y * 0.9 + z * 0.7) > 0.86 ? 'gold' : 'stone'
    },
  },
}
/** The blocks go from 0 to size across, with y up. Block 3, 0, 5 fills from 3, 0, 5 to 4, 1, 6. */
export function voxels(options) {
  const me = configure('voxels', SPEC, options)
  me.blocks = { ...SPEC.settings.blocks, ...me.blocks }
  const S = clamp(Math.round(num(me.size, 32)), 2, 96), H = clamp(Math.round(num(me.high, 24)), 2, 96), C = clamp(Math.round(num(me.chunk, 16)), 4, 32), names = ['', ...Object.keys(me.blocks)]
  const data = new Uint8Array(S * S * H), r = random(me.seed), at = (x, y, z) => (y * S + z) * S + x, inside = (x, y, z) => x >= 0 && y >= 0 && z >= 0 && x < S && y < H && z < S
  for (let y = 0; y < H; y++) for (let z = 0; z < S; z++) for (let x = 0; x < S; x++) data[at(x, y, z)] = Math.max(0, names.indexOf(me.parts.make(me, x, y, z, r) ?? ''))
  const dirty = new Set(), meshes = new Map()
  let holder = null, T = null
  const SIDES = [[1, 0, 0, [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]], 0.8], [-1, 0, 0, [[0, 0, 1], [0, 1, 1], [0, 1, 0], [0, 0, 0]], 0.8], [0, 1, 0, [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]], 1], [0, -1, 0, [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]], 0.5], [0, 0, 1, [[1, 0, 1], [1, 1, 1], [0, 1, 1], [0, 0, 1]], 0.9], [0, 0, -1, [[0, 0, 0], [0, 1, 0], [1, 1, 0], [1, 0, 0]], 0.7]]
  const clear = (k) => k === 0 || names[k] === 'glass' || names[k] === 'water'
  function build(key) {
    const [cx, cz] = key.split(',').map(Number), p = [], c = [], k = [], color = new T.Color()
    for (let y = 0; y < H; y++) for (let z = cz * C; z < Math.min(S, (cz + 1) * C); z++) for (let x = cx * C; x < Math.min(S, (cx + 1) * C); x++) { const b = data[at(x, y, z)]; if (!b) continue; for (const [dx, dy, dz, corners, light] of SIDES) { const o = inside(x + dx, y + dy, z + dz) ? data[at(x + dx, y + dy, z + dz)] : 0; if (!clear(o) || o === b) continue; const n = p.length / 3; color.set(me.blocks[names[b]]).multiplyScalar(light * (0.94 + r.noise(x * 3.7, z * 3.7 + y) * 0.12)); for (const [a, e, f] of corners) { p.push(x + a, y + e, z + f); c.push(color.r, color.g, color.b) } k.push(n, n + 1, n + 2, n, n + 2, n + 3) } }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setAttribute('color', new T.Float32BufferAttribute(c, 3)); g.setIndex(k); g.computeVertexNormals()
    const old = meshes.get(key); if (old) { old.geometry.dispose(); old.geometry = g } else { const m = new T.Mesh(g, new T.MeshLambertMaterial({ vertexColors: true })); m.castShadow = m.receiveShadow = true; meshes.set(key, m); holder.add(m) }
  }
  extend(me, {
    S, H, names: names.slice(1),
    get: (x, y, z) => { const [a, b, c] = [Math.floor(x), Math.floor(y), Math.floor(z)]; return inside(a, b, c) ? names[data[at(a, b, c)]] || null : null },
    /** A block's name, or null to break it. */
    set(x, y, z, name) { const [a, b, c] = [Math.floor(x), Math.floor(y), Math.floor(z)]; if (!inside(a, b, c)) return false; const k = name ? names.indexOf(name) : 0; if (k < 0) throw new Error(`There's no block "${name}". There are: ${names.slice(1).join(', ')}`); data[at(a, b, c)] = k; for (const [i, j] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) { const [u, v] = [Math.floor((a + i) / C), Math.floor((c + j) / C)]; if (a + i >= 0 && c + j >= 0 && a + i < S && c + j < S) dirty.add(`${u},${v}`) } me.onChange?.(a, b, c, name ?? null); return true },
    fill(x, y, z, w, h, d, name) { for (let k = 0; k < h; k++) for (let j = 0; j < d; j++) for (let i = 0; i < w; i++) me.set(x + i, y + k, z + j, name) },
    solid: (x, y, z) => { const b = me.get(x, y, z); return !!b && b !== 'water' },
    /** The top of the ground, for a start or another kit's `ground`. */
    ground(x, z) { for (let y = H - 1; y >= 0; y--) if (me.solid(x, y, z)) return y + 1; return 0 },
    /** The block that's looked at: { x, y, z, next: { x, y, z } }. Break x, y, z, and place at next. */
    look(from, way, reach = 6) { const l = Math.hypot(way.x, way.y, way.z) || 1; let last = null; for (let t = 0; t < clamp(num(reach, 6), 0, 200); t += 0.05) { const p = { x: Math.floor(from.x + way.x / l * t), y: Math.floor(from.y + way.y / l * t), z: Math.floor(from.z + way.z / l * t) }; if (me.get(p.x, p.y, p.z)) return { ...p, next: last, name: me.get(p.x, p.y, p.z) }; last = p } return null },
    /** Moves somebody { x, y, z (feet), vx, vy, vz } without going through blocks. Sets onGround. */
    move(who, dt, { r: half = 0.3, tall = 1.7 } = {}) {
      const hits = () => { for (let y = who.y + 0.001; y < who.y + tall; y += 0.5) for (const a of [-half, half]) for (const b of [-half, half]) if (me.solid(who.x + a, Math.min(y, who.y + tall - 0.01), who.z + b) || me.solid(who.x + a, who.y + tall - 0.01, who.z + b)) return true; return false }
      who.onGround = false; const time = clamp(num(dt), 0, 0.1), n = Math.max(1, Math.ceil(Math.max(Math.abs(who.vx), Math.abs(who.vy), Math.abs(who.vz)) * time / 0.3))
      for (let i = 0; i < Math.min(n, 60); i++) for (const [p, v] of [['x', 'vx'], ['z', 'vz'], ['y', 'vy']]) { const was = who[p]; who[p] += clamp(num(who[v]), -200, 200) * time / n; if (hits()) { who[p] = p === 'y' && who.vy < 0 ? Math.max(Math.floor(was + 0.001), Math.floor(who[p]) + (me.solid(who.x, who[p], who.z) ? 1 : 0)) : was; if (p === 'y') { if (hits()) who[p] = was; if (who.vy < 0) who.onGround = true } who[v] = 0 } }
    },
    /** The picture. Call update after changing blocks. */
    mesh(THREE) { T = THREE; holder = new THREE.Group(); for (let z = 0; z < S / C; z++) for (let x = 0; x < S / C; x++) build(`${x},${z}`); dirty.clear(); return holder },
    update() { if (holder) for (const k of dirty) build(k); dirty.clear() },
    save: () => { let out = '', run = 1; for (let i = 1; i <= data.length; i++) if (i < data.length && data[i] === data[i - 1]) run++; else { out += `${run}:${data[i - 1]},`; run = 1 } return out },
    load(text) { let i = 0; for (const p of text.split(',')) { const [n, k] = p.split(':').map(Number); if (n > 0) data.fill(k < names.length ? k : 0, i, i += n) } if (holder) for (const k of meshes.keys()) build(k) },
  })
  return me
}
voxels.spec = SPEC
