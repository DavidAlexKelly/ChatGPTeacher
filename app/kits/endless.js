// A world that never ends: pieces appear ahead and are taken away behind.
import { clamp, configure, extend, num } from 'kits/core'
import { random } from 'kits/random'
const SPEC = {
  settings: { size: 20, ahead: 4, behind: 1, seed: 1, /** 'line' goes along one axis, 'plane' goes every way. */ shape: 'line', axis: 'z', way: -1, start: 0 },
  presets: { forwards: {}, sideways: { axis: 'x', way: 1 }, upwards: { axis: 'y', way: 1, size: 10 }, everywhere: { shape: 'plane', ahead: 2 } },
  hooks: ['onMake', 'onRemove'],
}
/** `make(piece)` gives back whatever should be kept with it. A piece has i, j, x, y, z (where it begins or its middle), size, and its own random. */
export function endless(make, options) {
  const me = configure('endless', SPEC, options)
  const S = num(me.size, 20, 0.5)
  extend(me, {
    pieces: new Map(), furthest: 0,
    /** Everything the pieces hold, in one list. */
    get all() { return [...me.pieces.values()].flatMap((p) => p.made ?? []) },
    update(at) {
      const want = new Set(), a = clamp(Math.round(num(me.ahead, 4)), 0, 40), b = clamp(Math.round(num(me.behind, 1)), 0, 40)
      if (me.shape === 'plane') { const [ci, cj] = [Math.floor(num(at.x) / S + 0.5), Math.floor(num(at.z) / S + 0.5)]; for (let i = -a; i <= a; i++) for (let j = -a; j <= a; j++) want.add(`${ci + i},${cj + j}`) }
      else { const c = Math.floor((num(at[me.axis]) - num(me.start)) * num(me.way, 1) / S); me.furthest = Math.max(me.furthest, c); for (let i = Math.max(0, c - b); i <= c + a; i++) want.add(`${i},0`) }
      for (const [k, p] of me.pieces) if (!want.has(k)) { me.pieces.delete(k); me.onRemove?.(p.made, p) }
      for (const k of want) if (!me.pieces.has(k)) { const [i, j] = k.split(',').map(Number), p = { i, j, size: S, x: 0, y: 0, z: 0, random: random(`${me.seed}/${k}`) }; if (me.shape === 'plane') { p.x = i * S; p.z = j * S } else p[me.axis] = num(me.start) + i * S * num(me.way, 1); p.made = [make(p)].flat().filter(Boolean); me.pieces.set(k, p); me.onMake?.(p.made, p) }
    },
    clear() { for (const p of me.pieces.values()) me.onRemove?.(p.made, p); me.pieces.clear(); me.furthest = 0 },
  })
  return me
}
endless.spec = SPEC
