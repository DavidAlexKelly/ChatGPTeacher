// Putting things down: building, decorating, laying out rooms and farms.
import { clamp, configure, extend, num } from 'kits/core'
import { history } from 'kits/state'
const SPEC = {
  settings: {
    cell: 1, wide: 12, deep: 12, x: 0, z: 0, snap: true, overlap: false, money: Infinity, refund: 0.5,
    /** name: { w, d, cost, limit, on: 'floor' or another kind it must stand on, color, emoji }. */
    items: {},
  },
  presets: { grid: {}, free: { snap: false }, room: { wide: 8, deep: 8 }, farm: { wide: 16, deep: 10 }, sandbox: { overlap: true } },
  hooks: ['onPlace', 'onRemove', 'onRefuse'],
  parts: { /** Your own rule. Give back words to refuse it. */ allow: () => true },
}
export function placement(options) {
  const me = configure('placement', SPEC, options)
  const past = history([])
  let id = 1
  const item = (n) => { const i = me.items[n]; if (!i) throw new Error(`There's no item "${n}". There are: ${Object.keys(me.items).join(', ')}`); return i }
  const size = (n, turn) => { const i = item(n), [w, d] = [num(i.w, 1, 0.1), num(i.d, 1, 0.1)]; return turn % 2 ? [d, w] : [w, d] }
  const c = () => num(me.cell, 1, 0.05)
  extend(me, {
    things: [], turn: 0, holding: null,
    /** The middle of the thing if it's put here, lined up with the grid. */
    spot(name, p, turn = me.turn) { const [w, d] = size(name, turn); if (!me.snap) return { x: num(p.x), z: num(p.z), w: w * c(), d: d * c(), turn }; const at = (v, o, n) => o + (Math.round((v - o) / c() - n / 2) + n / 2) * c(); return { x: at(num(p.x), num(me.x), w), z: at(num(p.z), num(me.z), d), w: w * c(), d: d * c(), turn } },
    /** Empty when it's fine, or why not. */
    problem(name, p, turn = me.turn, moving) {
      const s = me.spot(name, p, turn), i = item(name), e = 1e-6
      if (s.x - s.w / 2 < num(me.x) - e || s.z - s.d / 2 < num(me.z) - e || s.x + s.w / 2 > num(me.x) + num(me.wide) * c() + e || s.z + s.d / 2 > num(me.z) + num(me.deep) * c() + e) return 'outside'
      const under = me.things.filter((t) => t !== moving && Math.abs(t.x - s.x) < (t.w + s.w) / 2 - e && Math.abs(t.z - s.z) < (t.d + s.d) / 2 - e)
      if (i.on && i.on !== 'floor') { if (!under.some((t) => t.name === i.on || me.items[t.name].group === i.on)) return `needs ${i.on}` }
      if (!me.overlap && under.some((t) => !(i.on && (t.name === i.on || me.items[t.name].group === i.on)) && !(me.items[t.name].on === name || me.items[t.name].flat || i.flat))) return 'in the way'
      if (!moving && i.limit !== undefined && me.things.filter((t) => t.name === name).length >= i.limit) return 'no more left'
      if (!moving && num(i.cost) > me.money) return 'too expensive'
      const own = me.parts.allow(name, s, me); return own === true || own === undefined ? '' : own || 'not here'
    },
    place(name, p, turn = me.turn) { const why = me.problem(name, p, turn); if (why) { me.onRefuse?.(why, name); return null } const t = { id: id++, name, ...me.spot(name, p, turn), y: 0, heading: -turn * Math.PI / 2, cost: num(item(name).cost) }; me.money -= t.cost; me.things.push(t); keep(); me.onPlace?.(t); return t },
    at: (p) => [...me.things].reverse().find((t) => Math.abs(p.x - t.x) <= t.w / 2 && Math.abs(p.z - t.z) <= t.d / 2) ?? null,
    remove(t) { if (!me.things.includes(t)) return; me.things = me.things.filter((o) => o !== t); me.money += t.cost * num(me.refund); keep(); me.onRemove?.(t) },
    moveTo(t, p, turn = t.turn) { if (me.problem(t.name, p, turn, t)) return false; Object.assign(t, me.spot(t.name, p, turn), { heading: -turn * Math.PI / 2 }); keep(); return true },
    rotate() { me.turn = (me.turn + 1) % 4; return me.turn },
    undo() { back(past.undo()) }, redo() { back(past.redo()) },
    /** Boxes for another kit's `walls`. */
    get walls() { return me.things.filter((t) => !me.items[t.name].flat).map((t) => ({ x: t.x, z: t.z, w: t.w, d: t.d, thing: t })) },
    count: (name) => me.things.filter((t) => t.name === name).length,
    save: () => JSON.stringify(me.things.map((t) => [t.name, t.x, t.z, t.turn])), load(text) { me.things = []; for (const [n, x, z, turn] of JSON.parse(text)) { const t = { id: id++, name: n, ...me.spot(n, { x, z }, turn), y: 0, heading: -turn * Math.PI / 2, cost: num(item(n).cost) }; me.things.push(t) } keep() },
    /** The grid, what's there, and a green or red shape for what's being held. */
    draw(stage, pointer) { const [w, d] = [num(me.wide) * c(), num(me.deep) * c()]; stage.box({ x: num(me.x) + w / 2, z: num(me.z) + d / 2, w, d }, '#ffffff55'); if (me.snap) { for (let i = 0; i <= num(me.wide, 12, 0, 200); i++) stage.line([{ x: num(me.x) + i * c(), z: num(me.z) }, { x: num(me.x) + i * c(), z: num(me.z) + d }], '#0002', 0.03); for (let i = 0; i <= num(me.deep, 12, 0, 200); i++) stage.line([{ x: num(me.x), z: num(me.z) + i * c() }, { x: num(me.x) + w, z: num(me.z) + i * c() }], '#0002', 0.03) } for (const t of [...me.things].sort((a, b) => Number(!!me.items[b.name].flat) - Number(!!me.items[a.name].flat))) { const i = me.items[t.name]; if (i.color) stage.box(t, i.color, { round: 0.1 }); if (i.emoji) stage.text(i.emoji, t, Math.min(t.w, t.d) * 0.85, { middle: true }) } if (me.holding && pointer) { const s = me.spot(me.holding, pointer); stage.box(s, me.problem(me.holding, pointer) ? '#e6394688' : '#8ac92688', { round: 0.1 }) } },
  })
  const keep = () => past.set(me.things.map((t) => ({ ...t })))
  const back = (list) => { const had = me.things.reduce((s, t) => s + t.cost, 0); me.things = list.map((t) => ({ ...t })); me.money += had - me.things.reduce((s, t) => s + t.cost, 0) }
  me.money = me.money === Infinity ? Infinity : clamp(num(me.money), -1e9, 1e9)
  return me
}
placement.spec = SPEC
