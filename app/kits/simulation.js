// Things that live and grow by themselves: pets, crops, customers, little towns.
import { clamp, configure, extend, num } from 'kits/core'
const SPEC = {
  settings: { /** Seconds in a day. */ day: 60, speed: 1, /** For a pet: name: { falls (each minute), start, low }. */ needs: {}, /** name: { stages, seconds, water, pays }. */ crops: {}, /** For customers: name: { seconds, pays }. */ menu: {}, patience: 25, every: 8, queue: 4, dry: 40, neverDies: true },
  presets: {
    pet: { needs: { food: { falls: 12 }, fun: { falls: 9 }, sleep: { falls: 6 }, clean: { falls: 5 } } }, farm: { crops: { carrot: { stages: 4, seconds: 20, pays: 5 }, wheat: { stages: 4, seconds: 12, pays: 3 }, pumpkin: { stages: 5, seconds: 45, pays: 15 } } },
    restaurant: { menu: { burger: { seconds: 4, pays: 8 }, juice: { seconds: 1.5, pays: 3 }, cake: { seconds: 6, pays: 12 } } }, aquarium: { needs: { food: { falls: 8 }, water: { falls: 4 } } }, village: { needs: { food: { falls: 10 }, wood: { falls: 6 }, happy: { falls: 4 } } },
  },
  hooks: ['onLow', 'onDay', 'onNight', 'onGrow', 'onRipe', 'onDry', 'onArrive', 'onServe', 'onLeave', 'onReady'],
  parts: { /** How a need changes, before `falls` is counted: give back a number of times. */ rate: () => 1 },
}
export function simulation(options) {
  const me = configure('simulation', SPEC, options)
  let next = 1, night = false, id = 1
  extend(me, {
    time: 0, days: 0, levels: Object.fromEntries(Object.entries(me.needs).map(([k, v]) => [k, num(v.start, 80)])), low: {}, plants: [], guests: [], cooking: [], money: 0, served: 0, lost: 0,
    /** 0 to 1 through the day. 0 is morning. */ get hour() { return (me.time / num(me.day, 60, 1)) % 1 }, get isNight() { return me.hour > 0.65 },
    /** Everything together, from 0 to 1. */ get mood() { const v = Object.values(me.levels); return v.length ? v.reduce((a, b) => a + b, 0) / v.length / 100 : 1 }, get worst() { return Object.entries(me.levels).sort((a, b) => a[1] - b[1])[0]?.[0] ?? null },
    give(need, much = 25) { if (!(need in me.levels)) throw new Error(`There's no need "${need}". There are: ${Object.keys(me.levels).join(', ')}`); me.levels[need] = clamp(me.levels[need] + num(much), 0, 100) },
    // ---- growing ----
    plant(kind, at = {}) { if (!me.crops[kind]) throw new Error(`There's no crop "${kind}". There are: ${Object.keys(me.crops).join(', ')}`); const p = { id: id++, kind, grown: 0, stage: 0, water: 100, ripe: false, dead: false, ...at }; me.plants.push(p); return p }, water(p, much = 100) { p.water = clamp(p.water + num(much), 0, 100) },
    pick(p) { if (!p.ripe || !me.plants.includes(p)) return 0; me.plants = me.plants.filter((o) => o !== p); const pays = num(me.crops[p.kind].pays); me.money += pays; return pays },
    // ---- serving ----
    arrive(wants) { if (me.guests.length >= num(me.queue, 4, 1)) return null; const kinds = Object.keys(me.menu), g = { id: id++, wants: wants ?? kinds[Math.floor(Math.random() * kinds.length)], patience: 1, wait: 0 }; me.guests.push(g); me.onArrive?.(g); return g },
    cook(dish) { if (!me.menu[dish]) throw new Error(`There's no dish "${dish}". There are: ${Object.keys(me.menu).join(', ')}`); const c = { dish, left: num(me.menu[dish].seconds, 3), all: num(me.menu[dish].seconds, 3, 0.01), ready: false }; me.cooking.push(c); return c }, serve(dish) { const c = me.cooking.find((o) => o.ready && o.dish === dish), g = me.guests.find((o) => o.wants === dish); if (!c || !g) return 0; me.cooking.splice(me.cooking.indexOf(c), 1); me.guests.splice(me.guests.indexOf(g), 1); const pays = Math.round(num(me.menu[dish].pays, 5) * (0.6 + g.patience * 0.6)); me.money += pays; me.served++; me.onServe?.(g, pays); return pays },
    update(seconds) {
      const dt = clamp(num(seconds), 0, 0.1) * num(me.speed, 1, 0, 100), was = Math.floor(me.time / num(me.day, 60, 1)); me.time += dt; me.days = Math.floor(me.time / num(me.day, 60, 1)); if (me.days > was) me.onDay?.(me.days); if (me.isNight !== night) { night = me.isNight; if (night) me.onNight?.() }
      for (const [k, v] of Object.entries(me.needs)) { me.levels[k] = clamp(me.levels[k] - num(v.falls, 5) / 60 * num(me.parts.rate(k, me), 1) * dt, me.neverDies ? 1 : 0, 100); const low = me.levels[k] < num(v.low, 25); if (low && !me.low[k]) me.onLow?.(k); me.low[k] = low }
      for (const p of me.plants) { if (p.dead || p.ripe) continue; const c = me.crops[p.kind]; p.water = Math.max(0, p.water - 100 / num(me.dry, 40, 1) * dt); if (p.water <= 0) { if (!p.told) { p.told = true; me.onDry?.(p) } continue } p.told = false; p.grown = Math.min(1, p.grown + dt / num(c.seconds, 20, 0.1)); const s = Math.min(num(c.stages, 4) - 1, Math.floor(p.grown * (num(c.stages, 4) - 1) + 1e-9)); if (s !== p.stage) { p.stage = s; me.onGrow?.(p) } if (p.grown >= 1) { p.ripe = true; me.onRipe?.(p) } }
      if (Object.keys(me.menu).length) { next -= dt; if (next <= 0) { me.arrive(); next = num(me.every, 8, 0.2) * (0.6 + Math.random() * 0.8) } for (const g of [...me.guests]) { g.wait += dt; g.patience = Math.max(0, 1 - g.wait / num(me.patience, 25, 0.5)); if (g.patience <= 0) { me.guests.splice(me.guests.indexOf(g), 1); me.lost++; me.onLeave?.(g) } } for (const c of me.cooking) if (!c.ready) { c.left -= dt; if (c.left <= 0) { c.ready = true; me.onReady?.(c) } } }
    },
  })
  return me
}
simulation.spec = SPEC
