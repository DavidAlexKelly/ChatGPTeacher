// Tower defence: things walk a route, and towers aim, shoot and get better.
import { clamp, configure, extend, flat, headingTo, num } from 'kits/core'
const SPEC = {
  settings: {
    /** The way they walk: a list of { x, z }. */ route: [], lives: 20, money: 100, apart: 1, fromRoute: 1, sell: 0.6,
    kinds: { shooter: { cost: 25, range: 5, harm: 1, every: 0.6 }, cannon: { cost: 60, range: 4.5, harm: 3, every: 1.6, blast: 1.5 }, freezer: { cost: 40, range: 4, harm: 0.2, every: 0.8, slow: 0.5, slowFor: 1.5 }, sniper: { cost: 80, range: 11, harm: 8, every: 2.5, aim: 'strongest' }, beam: { cost: 90, range: 4, harm: 3, every: 0 } },
    enemies: { walker: { health: 4, speed: 1.6, pays: 5 }, runner: { health: 2, speed: 3.4, pays: 6 }, tank: { health: 20, speed: 0.9, pays: 15 }, flyer: { health: 5, speed: 2.2, pays: 8, flies: true } },
    upgrade: { cost: 1.4, harm: 1.6, range: 1.12, every: 0.88, most: 4 },
  },
  presets: { classic: {}, easy: { money: 200, lives: 40 }, garden: { kinds: { peas: { cost: 20, range: 6, harm: 1, every: 0.8 }, squash: { cost: 50, range: 2, harm: 6, every: 2 } } }, aquarium: { apart: 1.5 } },
  hooks: ['onShoot', 'onHit', 'onBeaten', 'onLeak', 'onLose', 'onBuild'],
  parts: { /** Which one a tower aims at, from those in range. */ pick: (tower, near) => near.sort((a, b) => ({ first: b.along - a.along, last: a.along - b.along, close: flat(a, tower) - flat(b, tower), strongest: b.health - a.health, weakest: a.health - b.health })[tower.aim ?? 'first'])[0] },
}
export function towers(options) {
  const me = configure('towers', SPEC, options)
  const far = [0]; me.route.forEach((p, i) => { if (i) far.push(far[i - 1] + flat(p, me.route[i - 1])) }); const long = far.at(-1)
  const spot = (d) => { if (me.route.length < 2) return { x: 0, z: 0, heading: 0 }; let i = 1; while (i < far.length - 1 && far[i] < d) i++; const [a, b] = [me.route[i - 1], me.route[i]], t = clamp((d - far[i - 1]) / (far[i] - far[i - 1] || 1), 0, 1); return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, heading: headingTo(a, b) } }
  const kind = (list, n, what) => { const k = list[n]; if (!k) throw new Error(`There's no ${what} "${n}". There are: ${Object.keys(list).join(', ')}`); return k }
  const nearRoute = (p) => { let best = Infinity; for (let d = 0; d <= long; d += 0.3) best = Math.min(best, flat(spot(d), p)); return best }
  extend(me, {
    towers: [], walking: [], long, spot, over: false,
    send(name = 'walker', strength = 1) { const k = kind(me.enemies, name, 'enemy'), e = { kind: name, ...k, health: num(k.health, 1) * num(strength, 1), along: 0, slowed: 0, slow: 1, ...spot(0), y: k.flies ? 1.5 : 0, r: num(k.r, 0.4) }; e.most = e.health; me.walking.push(e); return e },
    problem(name, p) { const k = kind(me.kinds, name, 'tower'); return num(k.cost) > me.money ? 'too expensive' : me.towers.some((t) => flat(t, p) < num(me.apart)) ? 'in the way' : nearRoute(p) < num(me.fromRoute) ? 'on the route' : '' },
    build(name, p) { if (me.problem(name, p)) return null; const k = kind(me.kinds, name, 'tower'), t = { ...k, kind: name, x: num(p.x), z: num(p.z), y: 0, heading: 0, level: 1, wait: 0, spent: num(k.cost), target: null }; me.money -= t.spent; me.towers.push(t); me.onBuild?.(t); return t },
    upgradeCost: (t) => (t.level >= num(me.upgrade.most, 4) ? Infinity : Math.round(num(me.kinds[t.kind].cost) * num(me.upgrade.cost, 1.4) ** t.level)),
    improve(t) { const c = me.upgradeCost(t); if (c > me.money) return false; me.money -= c; t.spent += c; t.level++; t.harm = num(t.harm) * num(me.upgrade.harm, 1); t.range = num(t.range) * num(me.upgrade.range, 1); t.every = num(t.every) * num(me.upgrade.every, 1); return true },
    sellIt(t) { if (!me.towers.includes(t)) return; me.towers = me.towers.filter((o) => o !== t); me.money += Math.round(t.spent * num(me.sell)) },
    hurt(e, harm, t) { if (e.health <= 0) return; e.health -= Math.max(0, num(harm)) * num(e.weak?.[t?.kind], 1); me.onHit?.(e, t); if (e.health <= 0) { me.money += num(e.pays); me.onBeaten?.(e, t) } },
    update(dt) {
      if (me.over) return; dt = clamp(num(dt), 0, 0.1)
      for (const e of me.walking) { e.slowed -= dt; e.along += num(e.speed) * (e.slowed > 0 ? e.slow : 1) * dt; Object.assign(e, spot(e.along)); if (e.along >= long) { e.leaked = true; me.lives = Math.max(0, me.lives - num(e.costs, 1)); me.onLeak?.(e); if (me.lives <= 0) { me.over = true; me.onLose?.(); break } } }
      for (const t of me.towers) {
        t.wait -= dt; const near = me.walking.filter((e) => e.health > 0 && !e.leaked && flat(e, t) <= num(t.range) && !(e.flies && t.groundOnly)); t.target = near.length ? me.parts.pick(t, near) : null; if (!t.target) continue; t.heading = headingTo(t, t.target)
        const steady = num(t.every) <= 0; if (!steady && t.wait > 0) continue; t.wait = num(t.every); if (!steady) me.onShoot?.(t, t.target)
        for (const e of t.blast ? me.walking.filter((o) => flat(o, t.target) <= num(t.blast)) : [t.target]) { me.hurt(e, num(t.harm) * (steady ? dt : 1), t); if (t.slow) { e.slow = num(t.slow, 1); e.slowed = num(t.slowFor, 1) } }
      }
      me.walking = me.walking.filter((e) => e.health > 0 && !e.leaked)
    },
  })
  return me
}
towers.spec = SPEC
