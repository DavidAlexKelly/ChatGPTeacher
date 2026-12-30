// Battles where each side takes turns: moves, elements, speed, effects that last.
import { configure, extend, num } from 'kits/core'
import { random } from 'kits/random'
const SPEC = {
  settings: {
    /** Each fighter: { name, team, health, attack, defence, speed, energy, element, moves: ['tackle'] }. All but the name may be left out. */ fighters: [],
    moves: { tackle: { power: 10 }, fireball: { power: 16, element: 'fire', cost: 3, effect: 'burn', chance: 30 }, splash: { power: 14, element: 'water', cost: 2 }, vine: { power: 12, element: 'plant', cost: 2, effect: 'stuck', chance: 25 }, heal: { heal: 18, cost: 4, on: 'self' }, shield: { effect: 'guard', on: 'self', cost: 1 }, cheer: { effect: 'strong', on: 'team', cost: 3 }, storm: { power: 8, element: 'electric', cost: 5, on: 'all' } },
    /** What beats what: element: { other: how much }. */ elements: { fire: { plant: 2, water: 0.5, ice: 2 }, water: { fire: 2, plant: 0.5 }, plant: { water: 2, fire: 0.5 }, electric: { water: 2 }, ice: { plant: 2, fire: 0.5 } },
    effects: { burn: { turns: 3, harm: 3 }, poison: { turns: 4, harm: 4 }, stuck: { turns: 1, miss: true }, sleep: { turns: 2, miss: true }, guard: { turns: 1, defence: 2.5 }, strong: { turns: 3, attack: 1.5 }, slow: { turns: 3, speed: 0.5 } },
    order: 'speed', luck: 0.15, critical: 6, energyBack: 1, seed: null,
  },
  presets: { creatures: {}, heroes: { order: 'teams' }, foodFight: { moves: { throw: { power: 9 }, pie: { power: 14, cost: 2, effect: 'stuck', chance: 40 }, snack: { heal: 15, on: 'self', cost: 2 } }, elements: {} } },
  hooks: ['onTurn', 'onMove', 'onHurt', 'onHeal', 'onEffect', 'onFaint', 'onEnd', 'onMiss'],
  parts: {
    /** How much a move takes off. */
    harm: (move, from, to, me) => num(move.power) * me.stat(from, 'attack') / Math.max(1, me.stat(to, 'defence')) * num(me.elements[move.element]?.[to.element], 1) * (move.element && move.element === from.element ? 1.25 : 1),
    /** What a computer fighter does: { move, target }. */
    choose(f, me) { const can = f.moves.filter((m) => num(me.moves[m]?.cost) <= f.energy), all = []; for (const m of can) { const k = me.moves[m]; if (k.heal || k.effect && !k.power) all.push([m, f, k.heal ? (f.now < f.health * 0.4 ? 30 : 0) : 6 + me.random.next() * 6]); else for (const t of me.enemies(f)) all.push([m, t, me.parts.harm(k, f, t, me) + (t.now < me.parts.harm(k, f, t, me) ? 15 : 0) + me.random.next() * 5]) } all.sort((a, b) => b[2] - a[2]); return all[0] ? { move: all[0][0], target: all[0][1] } : null },
  },
}
export function battle(options) {
  const me = configure('turns', SPEC, options)
  me.random = random(me.seed ?? undefined)
  let line = []
  extend(me, {
    all: me.fighters.map((f, i) => ({ team: 0, health: 50, attack: 10, defence: 10, speed: 10, energy: 10, moves: Object.keys(me.moves).slice(0, 4), ...f, id: i, now: num(f.now, num(f.health, 50)), energyMost: num(f.energy, 10), on: [], out: false })), log: [], over: false, winner: null, round: 0, current: null,
    allies: (f) => me.all.filter((o) => o.team === f.team && !o.out), enemies: (f) => me.all.filter((o) => o.team !== f.team && !o.out),
    /** A number with every effect counted. */
    stat: (f, k) => f.on.reduce((v, e) => v * num(me.effects[e.name]?.[k], 1), num(f[k], 10)),
    /** What the current fighter can do now: [{ name, ok, …move }]. */
    get options() { const f = me.current; return f ? f.moves.map((n) => ({ name: n, ...me.moves[n], ok: num(me.moves[n]?.cost) <= f.energy })) : [] },
    say(words) { me.log.push(words); if (me.log.length > 60) me.log.shift() },
    give(f, name) { if (!me.effects[name]) throw new Error(`There's no effect "${name}". There are: ${Object.keys(me.effects).join(', ')}`); f.on = f.on.filter((e) => e.name !== name); f.on.push({ name, left: num(me.effects[name].turns, 1) }); me.onEffect?.(f, name) },
    hurt(f, much, why) { if (f.out) return; const h = Math.max(0, Math.round(num(much))); f.now = Math.max(0, f.now - h); me.onHurt?.(f, h, why); if (f.now <= 0) { f.out = true; me.say(`${f.name} is out!`); me.onFaint?.(f) } },
    /** The current fighter does something. Then it's the next one's turn. */
    use(name, target) {
      const f = me.current, m = me.moves[name]; if (!f || me.over) return false; if (!m) throw new Error(`There's no move "${name}". There are: ${Object.keys(me.moves).join(', ')}`); if (num(m.cost) > f.energy) return false
      f.energy -= num(m.cost); const to = m.on === 'self' ? [f] : m.on === 'team' ? me.allies(f) : m.on === 'all' ? me.enemies(f) : [target && !target.out ? target : me.enemies(f)[0]].filter(Boolean); me.say(`${f.name} used ${name}!`); me.onMove?.(f, name, to)
      for (const t of to) { if (m.accuracy !== undefined && !me.random.chance(num(m.accuracy))) { me.say('It missed!'); me.onMiss?.(f, t); continue } if (m.power) { const crit = me.random.chance(num(me.critical)), k = num(me.elements[m.element]?.[t.element], 1), h = num(me.parts.harm(m, f, t, me)) * (1 + (me.random.next() * 2 - 1) * num(me.luck)) * (crit ? 1.6 : 1); if (k > 1) me.say("It's very strong!"); else if (k < 1) me.say("It's not very strong…"); me.hurt(t, Math.max(1, h), { from: f, name, crit, strong: k }) } if (m.heal) { const was = t.now; t.now = Math.min(num(t.health), t.now + num(m.heal)); me.onHeal?.(t, t.now - was) } if (m.effect && !t.out && me.random.chance(num(m.chance, 100))) me.give(t, m.effect); m.also?.(f, t, me) }
      me.next(); return true
    },
    /** Lets the computer play the current fighter. */
    auto() { const c = me.current && me.parts.choose(me.current, me); if (c) return me.use(c.move, c.target); me.next(); return false },
    next() {
      if (me.over) return; const teams = new Set(me.all.filter((f) => !f.out).map((f) => f.team)); if (teams.size <= 1) { me.over = true; me.current = null; me.winner = [...teams][0] ?? null; me.onEnd?.(me.winner); return }
      line = line.filter((f) => !f.out); if (!line.length) { me.round++; line = me.all.filter((f) => !f.out).sort((a, b) => (me.order === 'teams' ? a.team - b.team || a.id - b.id : me.stat(b, 'speed') - me.stat(a, 'speed') || a.id - b.id)) }
      const f = line.shift(); me.current = f; f.energy = Math.min(f.energyMost, f.energy + num(me.energyBack)); let miss = null
      for (const e of [...f.on]) { const k = me.effects[e.name]; if (k.harm) { me.say(`${f.name} is hurt by ${e.name}.`); me.hurt(f, k.harm, { name: e.name }) } if (k.miss) miss = e.name; if (--e.left < 0 || (e.left === 0 && !k.miss && !k.defence)) f.on = f.on.filter((o) => o !== e) }
      if (f.out) return me.next(); if (miss) { me.say(`${f.name} can't move: ${miss}.`); return me.next() } me.onTurn?.(f)
    },
  })
  if (me.all.length) me.next()
  return me
}
battle.spec = SPEC
