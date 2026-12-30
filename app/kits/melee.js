// Close-up fighting: swings, combos, blocking, knocking back. Pillows or swords.
import { TAU, angleGap, clamp, configure, extend, flat, headingTo, num } from 'kits/core'
const SPEC = {
  settings: { /** Seconds before it lands, while it can hit, and afterwards. */ ready: 0.1, swing: 0.14, rest: 0.2, reach: 1.8, arc: 1.8, harm: 1, knock: 6, combo: 3, comboTime: 0.5, last: 1.8, block: 0.8, parry: 0.15, blockArc: 2.2, stamina: Infinity, cost: 1, refill: 1, view: 'top', team: '' },
  presets: { sword: {}, dagger: { ready: 0.04, swing: 0.08, rest: 0.08, reach: 1.2, harm: 0.6, knock: 2, combo: 5 }, hammer: { ready: 0.4, swing: 0.15, rest: 0.6, harm: 4, knock: 14, combo: 1, arc: 1.4 }, spear: { reach: 3, arc: 0.6, rest: 0.3 }, spin: { arc: TAU, reach: 2, swing: 0.3, rest: 0.5 }, punch: { reach: 1, knock: 3, combo: 4, ready: 0.05 }, pillow: { harm: 0, knock: 10 }, stomp: { arc: TAU, reach: 2.5, ready: 0.3, combo: 1, knock: 9 } },
  hooks: ['onSwing', 'onHit', 'onBlocked', 'onParry', 'onMiss'],
}
export function melee(owner, options) {
  const me = configure('melee', SPEC, options)
  let t = 0, asked = false, since = 9, hit = new Set(), full = me.stamina
  return extend(me, {
    owner, state: 'idle', step: 0, blocking: false, blockedFor: 0, /** 0 to 1 through the swing, for drawing. */ part: 0,
    attack() { if (me.state === 'idle') begin(); else asked = me.state !== 'ready' },
    /** Is something in front, and close enough? */
    inReach(o) { if (o.off || o === owner || (o.team && o.team === (owner.team ?? me.team))) return false; if (me.view === 'side') { const dx = o.x - owner.x; return Math.abs(dx) < num(me.reach) + num(o.r, 0.4) && Math.sign(dx || num(owner.facing, 1)) === Math.sign(num(owner.facing, 1)) && Math.abs(num(o.y) - num(owner.y)) < 1.6 } return flat(owner, o) < num(me.reach) + num(o.r, 0.4) && Math.abs(angleGap(num(owner.heading), headingTo(owner, o))) <= num(me.arc) / 2 },
    /** Would this fighter's block stop a hit from there? Gives 0 to 1 for how much gets through. */
    stops(from) { if (!me.blocking) return 1; const facing = me.view === 'side' ? Math.sign(from.x - owner.x) === Math.sign(num(owner.facing, 1)) : Math.abs(angleGap(num(owner.heading), headingTo(owner, from))) < num(me.blockArc) / 2; if (!facing) return 1; if (me.blockedFor < num(me.parry)) { me.onParry?.(from); return 0 } return 1 - num(me.block, 0.8, 0, 1) },
    /** targets may have their own melee as `fight`, which can block. */
    update(dt, targets = []) {
      dt = clamp(num(dt), 0, 0.1); t += dt; since += dt; me.blockedFor = me.blocking ? me.blockedFor + dt : 0; if (full !== Infinity) me.stamina = Math.min(num(full), num(me.stamina) + num(me.refill) * dt)
      if (me.state === 'ready' && t >= num(me.ready)) { me.state = 'swing'; t = 0; me.onSwing?.(me.step) }
      if (me.state === 'swing') {
        me.part = clamp(t / num(me.swing, 0.14, 0.01), 0, 1)
        for (const o of targets) if (!hit.has(o) && me.inReach(o)) {
          hit.add(o); const last = me.step >= num(me.combo, 3) - 1 && num(me.combo) > 1, k = last ? num(me.last, 1) : 1, through = o.fight?.stops?.(owner) ?? 1, far = Math.max(0.01, Math.abs(o.x - owner.x) + Math.abs(num(o.z) - num(owner.z))), push = num(me.knock) * k * (0.3 + through * 0.7) / far
          if (through < 1) me.onBlocked?.(o, through)
          if (through > 0) me.onHit?.(o, num(me.harm) * k * through, { x: (o.x - owner.x) * push, y: num(me.knock) * 0.3 * k, z: (num(o.z) - num(owner.z)) * push, last })
        }
        if (t >= num(me.swing)) { if (!hit.size) me.onMiss?.(); me.state = 'rest'; t = 0; since = 0 }
      }
      if (me.state === 'rest' && (t >= num(me.rest) || (asked && t >= num(me.rest) * 0.4 && me.step < num(me.combo, 3) - 1))) { me.state = 'idle'; me.part = 0; if (asked) { me.step = since < num(me.comboTime) && me.step < num(me.combo, 3) - 1 ? me.step + 1 : 0; begin(true) } }
      if (me.state === 'idle' && since > num(me.comboTime)) me.step = 0
    },
  })
  function begin(chained) { asked = false; if (me.stamina < num(me.cost)) return; me.stamina -= num(me.cost); if (!chained) me.step = since < num(me.comboTime) && me.step < num(me.combo, 3) - 1 ? me.step + 1 : 0; me.state = 'ready'; t = 0; hit = new Set(); me.blocking = false }
}
melee.spec = SPEC
