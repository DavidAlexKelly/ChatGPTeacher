// Levels written as text: each letter is a square. For side views and from above.
import { configure, extend, num } from 'kits/core'
const SPEC = {
  settings: {
    map: '', cell: 1, view: 'side',
    /** What each letter is: { solid, oneWay, slope, hazard, ladder, ice, bouncy, conveyor, water, color, emoji, thing }. */
    legend: {}, x: 0, y: 0, z: 0,
  },
  presets: { side: {}, top: { view: 'top' } },
}
export const LEGEND = {
  '#': { solid: true, color: '#8d6e63', name: 'wall' }, '=': { oneWay: true, color: '#bc8a5f', name: 'platform' }, '/': { slope: 1, color: '#8d6e63', name: 'slope' }, '\\': { slope: -1, color: '#8d6e63', name: 'slope' }, '^': { hazard: true, color: '#adb5bd', name: 'spikes' }, 'H': { ladder: true, color: '#d4a373', name: 'ladder' },
  '~': { water: true, color: '#3a86ff99', name: 'water' }, 'i': { solid: true, ice: true, color: '#caf0f8', name: 'ice' }, 'b': { solid: true, bouncy: 6, color: '#ff70a6', name: 'bouncy' }, '>': { solid: true, conveyor: 3, color: '#777', name: 'conveyor' }, '<': { solid: true, conveyor: -3, color: '#777', name: 'conveyor' },
  'P': { thing: 'player' }, 'o': { thing: 'coin' }, 'E': { thing: 'enemy' }, 'G': { thing: 'goal' }, 'K': { thing: 'key' }, 'D': { solid: true, name: 'door', color: '#6d4c41' }, '.': {}, ' ': {},
}
export function tiles(options) {
  const me = configure('tiles', SPEC, typeof options === 'string' && options.includes('\n') ? { map: options } : options)
  const c = num(me.cell, 1, 0.05, 100), side = me.view === 'side'
  const legend = { ...LEGEND, ...Object.fromEntries(Object.entries(me.legend).map(([k, v]) => [k, typeof v === 'string' ? { thing: v } : v])) }
  let rows = [], solids = null
  const lines = (Array.isArray(me.map) ? me.map : String(me.map).split('\n')).map((r) => [...r])
  while (lines.length && !lines[0].join('').trim()) lines.shift()
  while (lines.length && !lines.at(-1).join('').trim()) lines.pop()
  const wide = Math.max(1, ...lines.map((r) => r.length)), high = Math.max(1, lines.length)
  rows = lines.map((r) => [...r, ...Array(wide - r.length).fill(' ')]); if (!rows.length) rows = [[' ']]
  const things = []
  rows.forEach((r, j) => r.forEach((k, i) => { if (!legend[k]) throw new Error(`The map uses "${k}", which isn't in the legend. Add it: legend: { '${k}': { … } }`); if (legend[k].thing) { things.push({ kind: legend[k].thing, ...legend[k], letter: k, i, j }); r[i] = ' ' } }))
  /** The middle of a square. Column 0, row 0 is the top left. */
  const spot = (i, j) => (side ? { x: num(me.x) + (i + 0.5) * c, y: num(me.y) + (high - j - 0.5) * c } : { x: num(me.x) + (i + 0.5) * c, z: num(me.z) + (j + 0.5) * c })
  const square = (p) => [Math.floor((p.x - num(me.x)) / c), side ? high - 1 - Math.floor((p.y - num(me.y)) / c) : Math.floor((num(p.z) - num(me.z)) / c)]
  // Touching squares of one kind become one box, so feet don't catch on the joins.
  const boxes = (want) => {
    const used = rows.map((r) => r.map(() => false)), out = []
    rows.forEach((r, j) => r.forEach((k, i) => {
      const t = legend[k]; if (used[j][i] || !want(t)) return
      let w = 1, h = 1; const same = (a, b) => rows[b]?.[a] === k && !used[b][a]
      if (!t.slope) { while (same(i + w, j)) w++; if (!t.oneWay) while (j + h < high && Array.from({ length: w }, (_, n) => same(i + n, j + h)).every(Boolean)) h++ }
      for (let b = 0; b < h; b++) for (let a = 0; a < w; a++) used[j + b][i + a] = true
      const [p, q] = [spot(i, j), spot(i + w - 1, j + h - 1)]
      out.push({ ...t, letter: k, x: (p.x + q.x) / 2, w: w * c, ...(side ? { y: (p.y + q.y) / 2, h: h * c } : { z: (p.z + q.z) / 2, d: h * c }) })
    })); return out
  }
  extend(me, {
    wide, high, cellSize: c,
    /** For a kit's `solids` (side) or `walls` (top). Made again after `set`. */
    get solids() { return (solids ??= boxes((t) => t.solid || t.oneWay || t.slope)) }, get walls() { return me.solids },
    get ladders() { return boxes((t) => t.ladder) }, get hazards() { return boxes((t) => t.hazard).map((b) => (side ? { ...b, y: b.y - b.h * 0.2, h: b.h * 0.6, w: b.w - 0.2 } : b)) }, get water() { return boxes((t) => t.water) },
    /** Everything the map puts somewhere: { kind, x, y or z }. From the side, y is the feet. */
    things: things.map((t) => { const p = spot(t.i, t.j); return { ...t, ...p, ...(side ? { y: p.y - c / 2 } : {}) } }),
    find: (kind) => me.things.filter((t) => t.kind === kind), first: (kind) => me.things.find((t) => t.kind === kind) ?? { ...spot(0, 0), kind },
    spot, square,
    /** The letter somewhere, by place. */
    at: (p) => { const [i, j] = square(p); return rows[j]?.[i] ?? null },
    is: (p, what) => { const t = legend[me.at(p)]; return !!t && (!!t[what] || t.name === what) },
    set(p, letter) { const [i, j] = square(p); if (!rows[j] || rows[j][i] === undefined) return; if (!legend[letter]) throw new Error(`"${letter}" isn't in the legend`); rows[j][i] = letter; solids = null },
    /** Changes every one of a letter, such as opening all the doors. */
    swap(from, to) { rows = rows.map((r) => r.map((k) => (k === from ? to : k))); solids = null },
    /** For a camera's limits. */
    limits: side ? { x: [num(me.x), num(me.x) + wide * c], y: [num(me.y), num(me.y) + high * c] } : { x: [num(me.x), num(me.x) + wide * c], z: [num(me.z), num(me.z) + high * c] },
    get text() { return rows.map((r) => r.join('')).join('\n') },
    draw(stage) {
      const e = stage.edges
      rows.forEach((r, j) => r.forEach((k, i) => {
        const t = legend[k]; if (!t.color && !t.emoji) return
        const p = spot(i, j); if (p.x < e.left - c || p.x > e.right + c) return
        if (t.emoji) return stage.text(t.emoji, p, c * 0.9, { middle: true })
        const s = c / 2
        if (t.slope) return stage.fill(side ? [{ x: p.x - s, y: p.y - s }, { x: p.x + s, y: p.y - s }, { x: p.x + s * t.slope, y: p.y + s }] : [], t.color)
        if (t.hazard && side) { for (const a of [-0.25, 0.25]) stage.fill([{ x: p.x + (a - 0.25) * c, y: p.y - s }, { x: p.x + (a + 0.25) * c, y: p.y - s }, { x: p.x + a * c, y: p.y + s * 0.5 }], t.color); return }
        if (t.ladder) { for (const a of [-0.3, 0.3]) stage.box({ x: p.x + a * c, y: p.y, z: p.z, w: 0.1 * c, h: c, d: c }, t.color); stage.box({ ...p, w: 0.6 * c, h: 0.12 * c, d: 0.12 * c }, t.color); return }
        stage.box({ ...p, w: c * 1.01, h: t.oneWay && side ? c * 0.3 : c * 1.01, d: c * 1.01, ...(t.oneWay && side ? { y: p.y + c * 0.35 } : {}) }, t.color)
        if (side && t.solid && !t.conveyor && legend[rows[j - 1]?.[i] ?? ' '].solid !== true) stage.box({ x: p.x, y: p.y + c * 0.4, w: c * 1.01, h: c * 0.2 }, t.top ?? '#7cb518')
      }))
    },
    /** 3D blocks for a map seen from above. */
    mesh(THREE, { tall = 2 } = {}) { const g = new THREE.Group(); for (const b of boxes((t) => t.solid || t.water)) { const h = b.water ? 0.05 : num(b.tall, tall), m = new THREE.Mesh(new THREE.BoxGeometry(b.w, h, b.d ?? c), new THREE.MeshStandardMaterial({ color: b.color?.slice(0, 7) ?? '#888', roughness: 0.9 })); m.position.set(b.x, h / 2 + (side ? b.y : 0), b.z ?? 0); m.castShadow = m.receiveShadow = true; m.userData = b; g.add(m) } return g },
  })
  return me
}
tiles.spec = SPEC
