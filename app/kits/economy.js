// Money: shops, upgrades that cost more each time, and things that earn by themselves.
import { clamp, configure, extend, num } from 'kits/core'
const SPEC = {
  settings: { money: 0, perTap: 1, grow: 1.15, /** name: { cost, earns (each second), grow, most, tap (adds to each tap), times: { all: 2, cow: 2 }, needs: { cow: 5 }, icon }. */ things: {}, away: 0.5, awayMost: 8 * 3600, sell: 0.5, critical: 0 },
  presets: { shop: {}, clicker: { things: { helper: { cost: 15, earns: 0.2 }, machine: { cost: 100, earns: 1.5 }, factory: { cost: 1100, earns: 12 }, stronger: { cost: 50, tap: 1, grow: 1.8 }, double: { cost: 500, times: { all: 2 }, most: 3, grow: 6 } } }, tycoon: { money: 500, grow: 1.25 }, gentle: { grow: 1.07 } },
  hooks: ['onEarn', 'onBuy', 'onPoor', 'onUnlock'],
}
/** 1234567 is '1.23 million'. */
export const big = (n) => { const v = num(n, 0, -1e300, 1e300); if (Math.abs(v) < 1e6) return Math.abs(v) < 100 && v % 1 ? v.toFixed(1) : Math.floor(v).toLocaleString('en-GB'); const w = ['million', 'billion', 'trillion', 'quadrillion', 'quintillion', 'sextillion'], i = Math.min(w.length - 1, Math.floor(Math.log10(Math.abs(v)) / 3) - 2), s = v / 1e6 / 1000 ** i; return s < 1000 ? `${s.toFixed(2)} ${w[i]}` : v.toExponential(2) }
export function economy(options) {
  const me = configure('economy', SPEC, options), HUGE = 1e300, n = (v, or = 0) => num(v, or, -HUGE, HUGE)
  const thing = (k) => { const t = me.things[k]; if (!t) throw new Error(`There's nothing called "${k}". There are: ${Object.keys(me.things).join(', ')}`); return t }, seen = new Set()
  return extend(me, {
    owned: Object.fromEntries(Object.keys(me.things).map((k) => [k, num(me.things[k].start)])), earned: 0, big,
    count: (k) => me.owned[k] ?? 0,
    /** The price now, for one or for several. */
    price(k, many = 1) { const t = thing(k), g = num(t.grow, num(me.grow, 1.15), 1, 100); let s = 0; for (let i = 0; i < clamp(Math.round(num(many, 1)), 0, 1000); i++) s += n(t.cost) * g ** (me.count(k) + i); return Math.ceil(Math.min(HUGE, s)) },
    times: (k) => Object.entries(me.things).reduce((m, [o, t]) => m * num(t.times?.[k], 1) ** me.count(o) * (k === 'all' ? 1 : num(t.times?.all, 1) ** me.count(o)), 1),
    get perSecond() { return Object.entries(me.things).reduce((s, [k, t]) => s + n(t.earns) * me.count(k) * me.times(k), 0) }, get tapWorth() { return (n(me.perTap, 1) + Object.entries(me.things).reduce((s, [k, t]) => s + n(t.tap) * me.count(k), 0)) * me.times('tap') },
    unlocked: (k) => { const t = thing(k); return Object.entries(t.needs ?? {}).every(([o, c]) => me.count(o) >= c) }, maxed: (k) => thing(k).most !== undefined && me.count(k) >= num(thing(k).most), canBuy: (k, many = 1) => me.unlocked(k) && !me.maxed(k) && n(me.money) >= me.price(k, many),
    earn(much) { const v = Math.max(0, n(much)); me.money = Math.min(HUGE, n(me.money) + v); me.earned = Math.min(HUGE, me.earned + v); if (v) me.onEarn?.(v); return v }, spend(much) { if (n(me.money) < n(much)) { me.onPoor?.(much); return false } me.money -= n(much); return true },
    tap() { const lucky = Math.random() * 100 < num(me.critical); return me.earn(me.tapWorth * (lucky ? 10 : 1)) },
    buy(k, many = 1) { const c = Math.max(1, Math.round(num(many, 1))); if (!me.unlocked(k) || me.maxed(k)) return false; if (!me.spend(me.price(k, c))) return false; me.owned[k] = me.count(k) + c; thing(k).onBuy?.(me); me.onBuy?.(k, me.owned[k]); for (const o of Object.keys(me.things)) if (!seen.has(o) && me.things[o].needs && me.unlocked(o)) { seen.add(o); me.onUnlock?.(o) } return true },
    sellOne(k) { if (me.count(k) < 1) return false; me.owned[k]--; me.money = n(me.money) + me.price(k) * num(me.sell); return true },
    update(dt) { const v = me.perSecond * clamp(num(dt), 0, 0.1); me.money = Math.min(HUGE, n(me.money) + v); me.earned = Math.min(HUGE, me.earned + v) },
    /** What it made while nobody was there. */
    whileAway(seconds) { return me.earn(me.perSecond * clamp(num(seconds), 0, num(me.awayMost, 0, 0, 1e9)) * num(me.away)) },
    /** For drawing a shop: [{ name, price, owned, can, locked, maxed }]. */
    get shop() { return Object.entries(me.things).map(([k, t]) => ({ ...t, name: k, price: me.price(k), owned: me.count(k), can: me.canBuy(k), locked: !me.unlocked(k), maxed: me.maxed(k) })) },
    /** Starts again with a bonus for how far they got. */
    startAgain(bonus = Math.floor(Math.sqrt(me.earned / 1e6))) { me.owned = Object.fromEntries(Object.keys(me.things).map((k) => [k, 0])); me.money = me.earned = 0; me.perTap = n(me.perTap, 1) + n(bonus); return bonus },
    save: () => JSON.stringify({ money: me.money, owned: me.owned, earned: me.earned }), load(t) { Object.assign(me, JSON.parse(t)) },
  })
}
economy.spec = SPEC
