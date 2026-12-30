// Being hurt and getting better: hearts, shields, lives, poison, coming back.
import { clamp, configure, extend, num } from 'kits/core'
const SPEC = {
  settings: { most: 100, now: null, shield: 0, shieldMost: 0, shieldWait: 3, shieldFill: 10, armor: 0, lives: 1, safe: 0.5, regen: 0, regenWait: 4, comeBack: 1.5, weak: {}, team: '', active: true },
  presets: { person: {}, hearts: { most: 3, safe: 1.2 }, boss: { most: 1000, safe: 0 }, shielded: { most: 60, shield: 50, shieldMost: 50 }, tank: { most: 200, armor: 0.4 }, hero: { most: 5, lives: 3, safe: 1.5 }, robot: { regen: 5 }, bubble: { most: 1, safe: 0 } },
  hooks: ['onHurt', 'onHeal', 'onShieldBreak', 'onDie', 'onComeBack', 'onEnd'],
  parts: { /** The harm that's really done. weak: { fire: 2, ice: 0.5 } is already counted. */ harm: (amount) => amount },
}
export function health(options) {
  const me = configure('health', SPEC, options)
  me.now ??= num(me.most, 100, 0)
  let safe = 0, calm = 0, back = 0; const slow = []
  return extend(me, {
    dead: false, over: false,
    get part() { return clamp(num(me.now) / Math.max(1e-6, num(me.most, 100)), 0, 1) }, get safeNow() { return safe > 0 },
    /** True if it hurt. how: { kind: 'fire', from, through: true to ignore safety }. */
    hurt(amount = 1, how = {}) {
      if (!me.active || me.dead || (safe > 0 && !how.through) || (how.team && how.team === me.team)) return false
      let a = Math.max(0, num(me.parts.harm(Math.max(0, num(amount)) * num(me.weak[how.kind], 1) * (1 - num(me.armor, 0, 0, 1)), how, me))); calm = 0
      if (me.shield > 0 && !how.through) { const took = Math.min(me.shield, a); me.shield -= took; a -= took; if (me.shield <= 0) me.onShieldBreak?.() }
      me.now = Math.max(0, num(me.now) - a); if (!how.through) safe = num(me.safe, 0, 0); me.onHurt?.(a, how)
      if (me.now <= 0) die(how); return true
    },
    heal(amount = 1) { if (me.dead) return; const was = me.now; me.now = Math.min(num(me.most, 100), num(me.now) + Math.max(0, num(amount))); if (me.now > was) me.onHeal?.(me.now - was) },
    /** Hurts, or heals below 0, a bit at a time: over(5, 3) is 5 a second for 3 seconds. */
    overTime(perSecond, seconds, kind = 'poison') { slow.push({ rate: num(perSecond), left: num(seconds), kind }) },
    cure(kind) { for (let i = slow.length - 1; i >= 0; i--) if (!kind || slow[i].kind === kind) slow.splice(i, 1) }, has: (kind) => slow.some((s) => s.kind === kind),
    makeSafe(seconds = 1) { safe = Math.max(safe, num(seconds)) },
    revive(part = 1) { me.dead = false; me.over = false; me.now = num(me.most, 100) * clamp(num(part, 1), 0, 1); me.shield = num(me.shieldMost); slow.length = 0; safe = Math.max(num(me.safe), 1); me.onComeBack?.() },
    update(dt) {
      dt = clamp(num(dt), 0, 0.1); safe -= dt; calm += dt
      if (me.dead) { if (!me.over) { back -= dt; if (back <= 0) me.revive() } return }
      for (const s of [...slow]) { const t = Math.min(dt, s.left); s.left -= t; if (s.rate > 0) { me.now = Math.max(0, me.now - s.rate * t * num(me.weak[s.kind], 1)); if (me.now <= 0) { die({ kind: s.kind }); return } } else me.now = Math.min(num(me.most), me.now - s.rate * t); if (s.left <= 1e-6) slow.splice(slow.indexOf(s), 1) }
      if (me.regen && calm > num(me.regenWait)) me.now = Math.min(num(me.most, 100), me.now + num(me.regen) * dt)
      if (me.shieldMost > 0 && calm > num(me.shieldWait)) me.shield = Math.min(num(me.shieldMost), num(me.shield) + num(me.shieldFill) * dt)
    },
  })
  function die(how) { me.dead = true; me.lives = num(me.lives, 1) - 1; me.onDie?.(how); if (me.lives <= 0) { me.over = true; me.onEnd?.(how) } else back = num(me.comeBack, 1.5) }
}
health.spec = SPEC
