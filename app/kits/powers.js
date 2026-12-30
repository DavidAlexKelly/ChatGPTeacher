// Power-ups that wear off, and abilities that need time to come back.
import { clamp, configure, extend, num } from 'kits/core'
const SPEC = {
  settings: {
    /** name: { seconds, times: { speed: 2 }, plus: { jumps: 1 }, set: { … }, stack: 'longer' | 'more' | 'no', most, onStart, onEnd, onTick }. */
    list: {},
    /** name: { wait, cost, charges, use }. */
    abilities: {}, energy: Infinity, energyMost: null, refill: 5,
  },
  presets: {
    arcade: { list: { fast: { seconds: 5, times: { speed: 1.7 } }, slow: { seconds: 4, times: { speed: 0.5 } }, big: { seconds: 6, times: { size: 1.8 } }, tiny: { seconds: 6, times: { size: 0.5 } }, highJump: { seconds: 6, times: { jumpHeight: 1.8 } }, double: { seconds: 8, plus: { jumps: 1 } }, star: { seconds: 6, set: { star: true } }, magnet: { seconds: 8, set: { magnet: true } }, frozen: { seconds: 2, set: { active: false } } } },
    driving: { list: { turbo: { seconds: 2, times: { topSpeed: 1.6, power: 2.5 } }, oil: { seconds: 1.5, times: { grip: 0.15 } }, shield: { seconds: 6, set: { shield: true } }, tiny: { seconds: 5, times: { topSpeed: 0.6 }, set: { small: true } } } },
    magic: { energy: 100, energyMost: 100, abilities: { fireball: { cost: 20, wait: 0.5 }, heal: { cost: 40, wait: 4 }, dash: { cost: 10, wait: 1 }, shield: { cost: 30, wait: 6 } } },
  },
  hooks: ['onStart', 'onEnd', 'onUse', 'onReady'],
}
/** One for each character. The settings it changes are put back exactly. */
export function powers(thing, options) {
  const me = configure('powers', SPEC, options)
  const base = {}, on = new Map(), cool = new Map(), left = new Map()
  me.energyMost ??= me.energy
  const redo = (keys) => { for (const k of keys) { let v = base[k]; for (const p of on.values()) for (let i = 0; i < p.stacks; i++) { if (p.how.times?.[k] !== undefined) v = num(v) * num(p.how.times[k], 1); if (p.how.plus?.[k] !== undefined) v = num(v) + num(p.how.plus[k]); if (p.how.set?.[k] !== undefined) v = p.how.set[k] } thing[k] = v; if (![...on.values()].some((p) => keysOf(p.how).includes(k))) delete base[k] } }
  const keysOf = (h) => [...Object.keys(h.times ?? {}), ...Object.keys(h.plus ?? {}), ...Object.keys(h.set ?? {})]
  return extend(me, {
    thing,
    /** give('fast'), or give('ghost', { seconds: 3, set: { … } }) for one that isn't listed. */
    give(name, own) { const how = own ?? me.list[name]; if (!how) throw new Error(`There's no power "${name}". There are: ${Object.keys(me.list).join(', ')}`); const had = on.get(name), time = num(how.seconds, 5); if (had) { if (how.stack === 'more') had.stacks = Math.min(num(how.most, 3), had.stacks + 1); had.left = how.stack === 'longer' ? had.left + time : Math.max(had.left, time) } else { for (const k of keysOf(how)) if (!(k in base)) base[k] = thing[k]; on.set(name, { how, left: time, all: time, stacks: 1 }); how.onStart?.(thing); me.onStart?.(name) } redo(keysOf(how)) },
    take(name) { const p = on.get(name); if (!p) return; on.delete(name); redo(keysOf(p.how)); p.how.onEnd?.(thing); me.onEnd?.(name) },
    has: (name) => on.has(name), /** What's on: [{ name, left, part }]. */ get now() { return [...on].map(([name, p]) => ({ name, left: p.left, part: clamp(p.left / Math.max(0.01, p.all), 0, 1) })) },
    clear() { for (const n of [...on.keys()]) me.take(n) },
    /** Is an ability ready? 0 to 1 for how nearly. */
    ready: (name) => { const a = me.abilities[name]; if (!a) return 0; const c = cool.get(name) ?? 0; return c <= 0 || (left.get(name) ?? num(a.charges, 1)) > 0 ? (me.energy >= num(a.cost) ? 1 : 0.99) : 1 - c / num(a.wait, 1, 0.01) },
    use(name) { const a = me.abilities[name]; if (!a) throw new Error(`There's no ability "${name}". There are: ${Object.keys(me.abilities).join(', ')}`); if (me.ready(name) < 1) return false; me.energy -= num(a.cost); left.set(name, (left.get(name) ?? num(a.charges, 1)) - 1); if ((cool.get(name) ?? 0) <= 0) cool.set(name, num(a.wait, 1, 0)); a.use?.(thing); me.onUse?.(name); return true },
    update(dt) {
      dt = clamp(num(dt), 0, 0.1)
      if (me.energy !== Infinity) me.energy = Math.min(num(me.energyMost), num(me.energy) + num(me.refill) * dt)
      for (const [n, p] of [...on]) { p.left -= dt; p.how.onTick?.(thing, dt); if (p.left <= 0) me.take(n) }
      for (const [n, c] of [...cool]) { const now = c - dt, a = me.abilities[n]; if (now > 0) { cool.set(n, now); continue } const l = Math.min(num(a.charges, 1), (left.get(n) ?? 0) + 1); left.set(n, l); if (l < num(a.charges, 1)) cool.set(n, num(a.wait, 1)); else cool.delete(n); me.onReady?.(n) }
    },
  })
}
powers.spec = SPEC
