// Chance that can be repeated: the same seed gives the same game.
import { clamp, num } from 'kits/core'
export function random(seed = Math.floor(Math.random() * 1e9)) {
  let s = 0
  for (const c of String(seed)) s = (Math.imul(s, 31) + c.charCodeAt(0)) | 0
  const next = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
  const salt = Math.floor(next() * 1e9)
  const corner = (x, y) => { let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ salt; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296 }
  const soft = (t) => t * t * (3 - 2 * t)
  const me = {
    seed, next,
    between: (a = 0, b = 1) => a + next() * (b - a),
    /** A whole number, with both ends included. */
    whole: (a, b) => { const [lo, hi] = [Math.ceil(Math.min(a, b)), Math.floor(Math.max(a, b))]; return lo + Math.floor(next() * (hi - lo + 1)) },
    chance: (percent) => next() * 100 < percent,
    pick: (list) => list[Math.floor(next() * list.length)],
    /** { common: 10, rare: 1 }, or a list of [thing, weight]. */
    weighted(table) {
      const all = (Array.isArray(table) ? table : Object.entries(table)).filter(([, w]) => w > 0)
      let at = next() * all.reduce((t, [, w]) => t + w, 0)
      for (const [k, w] of all) if ((at -= w) < 0) return k
      return all.at(-1)?.[0]
    },
    shuffle(list) { const out = [...list]; for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(next() * (i + 1)); [out[i], out[j]] = [out[j], out[i]] } return out },
    /** Gives every one once before any comes again. */
    bag(list) { let left = []; return () => { if (!left.length) left = me.shuffle(list); return left.pop() } },
    /** Dice, such as roll('2d6+1'). */
    roll(dice) { const [, n, sides, more] = /^(\d*)d(\d+)([+-]\d+)?$/.exec(String(dice).replace(/\s/g, '')) ?? [0, 0, 1]; let t = +(more ?? 0); for (let i = 0; i < clamp(+(n || 1), 0, 100); i++) t += me.whole(1, +sides); return t },
    /** Smooth hills and valleys from 0 to 1. More layers give finer detail. */
    noise(x, y = 0, layers = 1) {
      let [out, size, all] = [0, 1, 0]
      for (let i = 0; i < clamp(layers, 1, 8); i++) {
        const [px, py] = [num(x) * 2 ** i, num(y) * 2 ** i]
        const [ix, iy] = [Math.floor(px), Math.floor(py)]
        const [u, v] = [soft(px - ix), soft(py - iy)]
        const top = corner(ix, iy) * (1 - u) + corner(ix + 1, iy) * u
        const low = corner(ix, iy + 1) * (1 - u) + corner(ix + 1, iy + 1) * u
        out += (top * (1 - v) + low * v) * size; all += size; size /= 2
      }
      return out / all
    },
  }
  return me
}
