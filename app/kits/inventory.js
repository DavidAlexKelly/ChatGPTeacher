// Bags, chests, what's worn, and making new things out of old ones.
import { clamp, configure, extend, num } from 'kits/core'
const SPEC = {
  settings: { slots: 20, stack: 99, weight: Infinity, /** name: { stack, weight, wear: 'hat', gives: { speed: 1 }, use, icon, price }. */ items: {}, /** name: { needs: { wood: 2 }, makes: 1, near: 'bench' }. */ recipes: {}, strict: false },
  presets: { backpack: {}, pockets: { slots: 6, stack: 10 }, hotbar: { slots: 9 }, chest: { slots: 40 }, belt: { slots: 3, stack: 1 }, heavy: { weight: 50 } },
  hooks: ['onAdd', 'onRemove', 'onFull', 'onUse', 'onWear', 'onMake'],
}
export function inventory(options) {
  const me = configure('inventory', SPEC, options)
  const N = clamp(Math.round(num(me.slots, 20)), 1, 500), about = (n) => { const i = me.items[n]; if (!i && me.strict) throw new Error(`There's no item "${n}". There are: ${Object.keys(me.items).join(', ')}`); return i ?? {} }
  extend(me, {
    all: Array(N).fill(null), worn: {}, chosen: 0,
    count: (n) => me.all.reduce((s, x) => s + (x?.name === n ? x.count : 0), 0), has: (n, c = 1) => me.count(n) >= c, get empty() { return me.all.every((s) => !s) }, get held() { return me.all[me.chosen] },
    get carrying() { return me.all.reduce((s, x) => s + (x ? num(about(x.name).weight) * x.count : 0), 0) },
    /** Gives back how many didn't fit. */
    add(n, c = 1) { let left = Math.max(0, Math.floor(num(c, 1))); const a = about(n), most = Math.max(1, Math.floor(num(a.stack, num(me.stack, 99)))), w = num(a.weight); if (w > 0 && me.weight !== Infinity) left = Math.min(left, Math.max(0, Math.floor((num(me.weight) - me.carrying) / w))); const over = Math.max(0, Math.floor(num(c, 1))) - left, had = left; for (const pass of [0, 1]) for (let i = 0; i < N && left > 0; i++) { const s = me.all[i]; if (pass === 0 ? s?.name === n && s.count < most : !s) { const k = Math.min(left, most - (s?.count ?? 0)); me.all[i] = { name: n, count: (s?.count ?? 0) + k }; left -= k } } if (had - left > 0) me.onAdd?.(n, had - left); if (left + over > 0) me.onFull?.(n, left + over); return left + over },
    /** True only if there were enough. */
    remove(n, c = 1) { if (!me.has(n, c)) return false; let left = num(c, 1); for (let i = N - 1; i >= 0 && left > 0; i--) { const s = me.all[i]; if (s?.name !== n) continue; const k = Math.min(left, s.count); s.count -= k; left -= k; if (!s.count) me.all[i] = null } me.onRemove?.(n, c); return true },
    swap(a, b) { if (a === b || !(a in me.all) || !(b in me.all)) return; const [p, q] = [me.all[a], me.all[b]], most = p && num(about(p.name).stack, num(me.stack, 99)); if (p && q && p.name === q.name && q.count < most) { const k = Math.min(p.count, most - q.count); q.count += k; p.count -= k; if (!p.count) me.all[a] = null } else [me.all[a], me.all[b]] = [q, p] },
    /** Into another inventory. Gives how many went. */
    moveTo(to, n, c = me.count(n)) { const k = Math.min(num(c), me.count(n)); if (k <= 0) return 0; const left = to.add(n, k); me.remove(n, k - left); return k - left },
    use(n = me.held?.name) { if (!n || !me.has(n)) return false; const a = about(n); if (a.wear) return me.wear(n); const keep = a.use?.(me); if (keep !== 'keep') me.remove(n); me.onUse?.(n); return true },
    wear(n) { const at = about(n).wear; if (!at || !me.remove(n)) return false; const was = me.worn[at]; me.worn[at] = n; if (was) me.add(was); me.onWear?.(n, at); return true }, takeOff(at) { const n = me.worn[at]; if (n && me.add(n) === 0) delete me.worn[at] },
    /** What's worn adds up to: bonus('speed'). */
    bonus: (k) => Object.values(me.worn).reduce((s, n) => s + num(about(n).gives?.[k]), 0),
    canMake: (n, near) => { const r = me.recipes[n]; return !!r && (!r.near || r.near === near) && Object.entries(r.needs).every(([k, c]) => me.has(k, c)) },
    make(n, near) { if (!me.canMake(n, near)) return false; const r = me.recipes[n]; for (const [k, c] of Object.entries(r.needs)) me.remove(k, c); const left = me.add(n, num(r.makes, 1)); if (left) { me.remove(n, num(r.makes, 1) - left); for (const [k, c] of Object.entries(r.needs)) me.add(k, c); return false } me.onMake?.(n); return true },
    get list() { const o = {}; for (const s of me.all) if (s) o[s.name] = (o[s.name] ?? 0) + s.count; return o },
    sort() { const l = me.list; me.all = Array(N).fill(null); const tell = me.onAdd; me.onAdd = null; for (const n of Object.keys(l).sort()) me.add(n, l[n]); me.onAdd = tell }, clear() { me.all.fill(null) }, save: () => JSON.stringify([me.all, me.worn]), load(t) { const [a, w] = JSON.parse(t); me.all = Array.from({ length: N }, (_, i) => a[i] ?? null); me.worn = w ?? {} },
  })
  return me
}
inventory.spec = SPEC
