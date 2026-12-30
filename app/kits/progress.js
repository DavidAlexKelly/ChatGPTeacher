// Getting better: experience, levels, badges, stars and things to unlock.
import { clamp, configure, extend, num } from 'kits/core'
const SPEC = {
  settings: { first: 100, grow: 1.3, most: 50, points: 1, /** name: { text, need: { jumps: 10 }, icon, secret }. */ badges: {}, /** name: { level, stars, badge, after: 'level1' }. */ unlocks: {}, /** For skills bought with points: name: { cost, most, needs: 'other', gives: { speed: 1 } }. */ skills: {} },
  presets: { hero: {}, quick: { first: 20, grow: 1.15 }, slow: { first: 200, grow: 1.6 }, stars: { first: 1e6 } },
  hooks: ['onExperience', 'onLevel', 'onBadge', 'onUnlock', 'onSkill'],
}
export function progress(options) {
  const me = configure('progress', SPEC, options)
  const opened = new Set()
  extend(me, {
    level: 1, now: 0, total: 0, spare: 0, counts: {}, got: new Set(), stars: {}, have: {},
    /** How much the next level needs. */ get need() { return Math.round(num(me.first, 100, 1) * num(me.grow, 1.3, 0.5, 10) ** (me.level - 1)) }, get part() { return me.level >= num(me.most) ? 1 : clamp(me.now / me.need, 0, 1) }, get allStars() { return Object.values(me.stars).reduce((a, b) => a + b, 0) },
    gain(much) { const v = Math.max(0, num(much)); me.now += v; me.total += v; me.onExperience?.(v); while (me.level < num(me.most, 50) && me.now >= me.need) { me.now -= me.need; me.level++; me.spare += num(me.points, 1); me.onLevel?.(me.level) } look() },
    /** Counts something that badges may need: count('jumps'). */ count(what, much = 1) { me.counts[what] = num(me.counts[what]) + num(much, 1); look() }, /** For records: keeps the biggest. */ record(what, value) { me.counts[what] = Math.max(num(me.counts[what]), num(value)); look() },
    /** Stars for finishing a level. Only a better result counts. */ finish(name, stars = 1) { me.stars[name] = Math.max(num(me.stars[name]), clamp(Math.round(num(stars, 1)), 0, 5)); look() },
    award(b) { if (me.got.has(b)) return false; me.got.add(b); me.onBadge?.(b, me.badges[b]); look(); return true },
    isOpen: (n) => { const u = me.unlocks[n]; return !u || (me.level >= num(u.level, 1) && me.allStars >= num(u.stars) && (!u.badge || me.got.has(u.badge)) && (!u.after || num(me.stars[u.after]) > 0)) },
    canLearn: (s) => { const k = me.skills[s]; return !!k && num(me.have[s]) < num(k.most, 1) && me.spare >= num(k.cost, 1) && (!k.needs || num(me.have[k.needs]) > 0) }, learn(s) { if (!me.canLearn(s)) return false; me.spare -= num(me.skills[s].cost, 1); me.have[s] = num(me.have[s]) + 1; me.onSkill?.(s, me.have[s]); return true }, /** What the skills add up to. */ bonus: (k) => Object.entries(me.have).reduce((t, [s, n]) => t + num(me.skills[s]?.gives?.[k]) * n, 0),
    save: () => JSON.stringify({ level: me.level, now: me.now, total: me.total, spare: me.spare, counts: me.counts, stars: me.stars, have: me.have, got: [...me.got] }), load(t) { const d = JSON.parse(t); Object.assign(me, d, { got: new Set(d.got) }); for (const n of Object.keys(me.unlocks)) if (me.isOpen(n)) opened.add(n) },
  })
  function look() { for (const [b, k] of Object.entries(me.badges)) if (!me.got.has(b) && k.need && Object.entries(k.need).every(([c, n]) => (c === 'level' ? me.level : num(me.counts[c])) >= n)) me.award(b); for (const n of Object.keys(me.unlocks)) if (!opened.has(n) && me.isOpen(n)) { opened.add(n); me.onUnlock?.(n) } }
  for (const n of Object.keys(me.unlocks)) if (me.isOpen(n)) opened.add(n)
  return me
}
progress.spec = SPEC
