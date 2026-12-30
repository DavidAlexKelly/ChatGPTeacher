// Making characters decide: chase, flee, patrol, guard, follow, and what they can see.
import { TAU, ahead, angleGap, clamp, clear, configure, ease, extend, flat, headingTo, num, pushOut } from 'kits/core'
const SPEC = {
  settings: {
    x: 0, y: 0, z: 0, heading: 0, do: 'wander', target: null, speed: 3, chaseSpeed: null, turn: 6, sight: 10, view: Math.PI * 0.7, hear: 2, forget: 3, near: 1, path: [], loop: true, home: null, homeRange: 8, wait: 1, radius: 0.4, walls: [], ground: null, others: [], keepApart: 1, attackEvery: 1, active: true, side: false, flees: false,
  },
  presets: {
    wanderer: {}, chaser: { do: 'chase', sight: 999, view: TAU }, zombie: { do: 'hunt', speed: 1.2, chaseSpeed: 2, sight: 12, turn: 3, forget: 6 }, guard: { do: 'patrol', chaseSpeed: 5, sight: 9 }, coward: { do: 'wander', flees: true, sight: 7, view: TAU, chaseSpeed: 6 }, pet: { do: 'follow', near: 2, speed: 5, sight: 999, view: TAU },
    turret: { do: 'watch', speed: 0, sight: 14, view: TAU }, ghost: { do: 'chase', speed: 2, sight: 999, view: TAU, walls: null }, shark: { do: 'circle', near: 5, speed: 5, sight: 999, view: TAU, turn: 3 }, boss: { do: 'hunt', speed: 2, chaseSpeed: 4, sight: 30, view: TAU, near: 3 },
  },
  hooks: ['onSee', 'onLose', 'onReach', 'onAttack', 'onArrive'],
  parts: {
    /** Where to go now: { x, z, fast }, or null to stay. Add ways of behaving here. */
    choose(me, dt) {
      const t = me.target
      switch (me.sees && me.flees ? 'flee' : me.sees && ['hunt', 'patrol', 'guard'].includes(me.do) ? 'chase' : me.do) {
        case 'chase': return t && flat(me, t) > num(me.near, 1) ? { ...at(t), fast: true } : null
        case 'flee': return t ? { x: me.x * 2 - t.x, z: me.z * 2 - num(t.z), fast: true } : null
        case 'follow': return t && flat(me, t) > num(me.near, 1) ? { ...at(t), fast: flat(me, t) > num(me.near, 1) * 3 } : null
        case 'circle': { if (!t) return null; const a = Math.atan2(me.x - t.x, me.z - num(t.z)) + 0.5; return { x: t.x + Math.sin(a) * num(me.near, 5), z: num(t.z) + Math.cos(a) * num(me.near, 5) } }
        case 'watch': case 'stay': return null
        case 'patrol': case 'path': { if (!me.path.length) return null; const p = me.path[me.step % me.path.length]; if (flat(me, p) < 0.4) { me.paused += dt; if (me.paused > num(me.wait)) { me.paused = 0; me.step = me.loop ? (me.step + 1) % me.path.length : Math.min(me.step + 1, me.path.length - 1); me.onArrive?.(me.step) } return null } return { x: p.x, z: num(p.z) } }
        case 'guard': return flat(me, me.home) > 0.5 ? { ...at(me.home) } : null
        default: { me.paused -= dt; if (!me.goal || flat(me, me.goal) < 0.6 || me.stuck > 0.6) { if (me.goal && me.paused > 0) return null; const a = Math.random() * TAU, d = Math.sqrt(Math.random()) * num(me.homeRange, 8); me.goal = { x: me.home.x + Math.sin(a) * d, z: num(me.home.z) + (me.side ? 0 : Math.cos(a) * d) }; me.paused = num(me.wait) * (0.5 + Math.random()); me.stuck = 0 } return me.goal }
      }
    },
  },
}
const at = (p) => ({ x: p.x, z: num(p.z) })
/** side: true is for games seen from the side: it only goes left and right, and y is yours. */
export function brain(options) {
  const me = configure('brains', SPEC, options)
  me.home ??= { x: me.x, z: me.z }
  let lost = 99, since = 99, felt = 9, round = 1
  extend(me, {
    vx: 0, vz: 0, speedNow: 0, sees: false, lastSeen: null, step: 0, paused: 0, goal: null, stuck: 0,
    /** Can it see this? In front of it, close enough, with nothing between. */
    canSee: (t) => !!t && !t.off && !t.hidden && flat(me, t) <= num(me.sight) && (flat(me, t) <= num(me.hear) || Math.abs(angleGap(me.heading, headingTo(me, t))) <= num(me.view) / 2) && (!me.walls || clear(me, t, me.walls)),
    set(what) { me.do = what; me.goal = null; me.paused = 0 },
    push(x = 0, z = 0) { me.vx += num(x); me.vz += num(z) },
    update(dt) {
      dt = clamp(num(dt), 0, 0.1); if (!me.active) return
      const saw = me.canSee(me.target); since += dt
      if (saw) { lost = 0; me.lastSeen = at(me.target) } else lost += dt
      const sees = saw || (me.sees && lost < num(me.forget))
      if (sees !== me.sees) { me.sees = sees; if (sees) me.onSee?.(me.target); else me.onLose?.() }
      let to = me.parts.choose(me, dt)
      if (me.sees && !saw && to?.fast && !me.flees && me.lastSeen) to = { ...me.lastSeen, fast: true }
      const top = to ? num(to.fast ? me.chaseSpeed ?? me.speed : me.speed) : 0
      let [wx, wz] = [0, 0]
      if (to) { const [dx, dz] = [to.x - me.x, me.side ? 0 : to.z - me.z], far = Math.hypot(dx, dz) || 1; wx = dx / far; wz = dz / far }
      for (const o of me.others ?? []) if (o !== me && !o.off) { const f = flat(me, o); if (f < num(me.keepApart) && f > 1e-4) { const k = (1 - f / num(me.keepApart, 1, 0.01)) * 1.5; wx += (me.x - o.x) / f * k; if (!me.side) wz += (me.z - num(o.z)) / f * k } }
      // Feels a little way ahead, and goes round what's there, keeping to the same way round.
      felt += dt
      if (to && me.walls?.length && !me.side) { const p = { x: me.x + wx * (num(me.radius) + 0.8), z: me.z + wz * (num(me.radius) + 0.8) }, h = pushOut(p, num(me.radius, 0.4, 0.02), me.walls); if (h) { if (felt > 0.5) round = Math.sign(-h.z * wx + h.x * wz) || 1; felt = 0; const s = round; wx = wx * 0.25 - h.z * s + h.x * 0.3; wz = wz * 0.25 + h.x * s + h.z * 0.3 } }
      const l = Math.hypot(wx, wz); if (l > 1) { wx /= l; wz /= l }
      const k = ease(num(me.turn, 6), dt); me.vx += (wx * top - me.vx) * k; me.vz += (wz * top - me.vz) * k
      const [ox, oz] = [me.x, me.z]
      me.x += me.vx * dt; me.z += me.vz * dt; pushOut(me, num(me.radius, 0.4, 0.02), me.side ? [] : me.walls)
      if (me.ground !== null) me.y = typeof me.ground === 'function' ? num(me.ground(me.x, me.z)) : num(me.ground)
      const moved = Math.hypot(me.x - ox, me.z - oz) / Math.max(1e-4, dt); me.speedNow = moved; me.stuck = top && moved < top * 0.2 ? me.stuck + dt : 0
      const face = moved > 0.2 ? Math.atan2(ox - me.x, oz - me.z) : me.target && (me.sees || me.do === 'watch') && saw ? headingTo(me, me.target) : me.heading
      me.heading += angleGap(me.heading, face) * ease(num(me.turn, 6) * 1.3, dt)
      if (me.sees && me.target && flat(me, me.target) <= num(me.near, 1) + 0.1 && !me.flees) { if (since > num(me.attackEvery, 1, 0.05)) { since = 0; me.onReach?.(me.target); if (['hunt', 'patrol', 'guard', 'chase'].includes(me.do)) me.onAttack?.(me.target) } } else if (me.do === 'watch' && saw && since > num(me.attackEvery, 1, 0.05)) { since = 0; me.onAttack?.(me.target) }
    },
  })
  me.nose = () => ahead(me.heading)
  return me
}
brain.spec = SPEC
