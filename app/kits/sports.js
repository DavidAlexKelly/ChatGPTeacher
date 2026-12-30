// Team games: a ball or puck, players, passing, tackling, goals and the clock.
import { ahead, angleGap, clamp, configure, ease, extend, flat, headingTo, num, steps } from 'kits/core'
const SPEC = {
  settings: {
    pitch: { w: 24, d: 40 }, teams: ['red', 'blue'], perTeam: 4, goalWide: 6, goalHigh: 2.5, minutes: 2, first: 0, ballSize: 0.35, friction: 0.9, bounce: 0.6, gravity: 12, wallsIn: true, speed: 6, runWithBall: 0.88, reach: 1.1, kick: 16, pass: 12, lift: 0.25, steal: 0.5, skill: 0.6, hoop: 0, net: 0, keeper: true, you: 0,
  },
  presets: {
    football: {}, streetball: { perTeam: 2, pitch: { w: 16, d: 24 } }, hockey: { friction: 0.15, bounce: 0.9, ballSize: 0.25, lift: 0, goalWide: 3, speed: 8 }, basketball: { hoop: 3, perTeam: 3, pitch: { w: 15, d: 28 }, friction: 0.5, bounce: 0.75, keeper: false, lift: 1, kick: 11, goalWide: 1.4 },
    handball: { lift: 0.4, perTeam: 5 }, tennis: { perTeam: 1, net: 1, keeper: false, pitch: { w: 11, d: 24 }, friction: 0.05, bounce: 0.8, wallsIn: false }, volleyball: { perTeam: 2, net: 2.4, keeper: false, pitch: { w: 9, d: 18 }, wallsIn: false, lift: 1.4, kick: 9 }, rocketball: { perTeam: 2, ballSize: 1.4, bounce: 0.85, speed: 14, kick: 22, goalWide: 10, keeper: false, friction: 0.3 },
  },
  hooks: ['onGoal', 'onKick', 'onSteal', 'onOut', 'onEnd', 'onBounce'],
  parts: {
    /** What a computer player does: give back { x, z } to run to, and maybe kick: { x, z } or pass: true. */
    think(p, me) {
      const b = me.ball, goal = me.goalOf(1 - p.team), own = me.goalOf(p.team), side = Math.sign(own.z)
      if (me.holder === p) { if (flat(p, goal) < num(me.pitch.d) * 0.33) return { ...goal, kick: { x: goal.x + (Math.random() - 0.5) * num(me.goalWide) * (1.8 - num(me.skill)), z: goal.z } }; const near = me.players.some((q) => q.team !== p.team && flat(p, q) < 2.5); return { x: p.x * 0.8, z: goal.z, pass: near && Math.random() < 0.05 * num(me.skill) } }
      if (p.keeper) return { x: clamp(b.x, -num(me.goalWide) / 2, num(me.goalWide) / 2), z: own.z - side * 1.2 }
      const mates = me.players.filter((q) => q.team === p.team && !q.keeper), nearest = [...mates].sort((q, r) => flat(q, b) - flat(r, b))[0]
      if (nearest === p && me.holder?.team !== p.team) return { x: b.x + num(b.vx) * 0.2, z: b.z + num(b.vz) * 0.2 }
      const i = mates.indexOf(p), lane = ((i + 0.5) / mates.length - 0.5) * num(me.pitch.w) * 0.8
      return { x: lane, z: me.holder?.team === p.team ? b.z - side * 5 : b.z * 0.6 + own.z * 0.4 }
    },
  },
}
export function sports(options) {
  const me = configure('sports', SPEC, options)
  const halfD = () => num(me.pitch.d, 40, 4) / 2, halfW = () => num(me.pitch.w, 24, 4) / 2
  let hush = 0, free = 0
  const kick = (p, to, power, lift) => { const d = { x: to.x - p.x, z: to.z - p.z }, far = Math.hypot(d.x, d.z) || 1; me.holder = null; free = 0.25; me.lastTouch = p; Object.assign(me.ball, { vx: d.x / far * power, vz: d.z / far * power, vy: num(lift) * power * 0.5, y: Math.max(me.ball.y, me.hoop ? 1.6 : num(me.ballSize)) }); me.onKick?.(p, power) }
  extend(me, {
    ball: { x: 0, y: 0.4, z: 0, vx: 0, vy: 0, vz: 0 }, players: [], score: me.teams.map(() => 0), time: num(me.minutes, 2, 0.05) * 60, holder: null, lastTouch: null, over: false, playing: true,
    /** Team 0 shoots at -z, team 1 at +z. */
    goalOf: (team) => ({ x: 0, y: num(me.hoop), z: team ? -halfD() : halfD() }),
    /** The player the child moves. Set you = null for a game to watch. */
    get mine() { return me.you === null ? null : me.controlled ?? me.players.find((p) => p.team === num(me.you) && !p.keeper) },
    /** Move, from a stick. */
    move: { x: 0, y: 0 },
    /** Shoots at the goal, or where they face. power 0 to 1. */
    shoot(power = 1, at) { const p = me.mine; if (!p || me.holder !== p) return false; const g = at ?? me.goalOf(1 - p.team); if (me.hoop) { const far = Math.max(1, flat(p, g)), up = num(me.hoop) - 1.8, t = clamp(far / 8, 0.7, 1.8), gr = num(me.gravity); me.holder = null; free = 0.4; me.lastTouch = p; const miss = (1 - clamp(power, 0, 1)) * 0.25; Object.assign(me.ball, { y: 1.8, vx: (g.x - p.x) / t * (1 + miss), vz: (g.z - p.z) / t * (1 + miss), vy: up / t + gr * t / 2 }); me.onKick?.(p, 1) } else kick(p, g, num(me.kick) * clamp(num(power, 1), 0.2, 1.5), me.lift); return true },
    /** Passes to whoever is most in front and most free. */
    pass(p = me.mine) { if (!p || me.holder !== p) return null; const mates = me.players.filter((q) => q.team === p.team && q !== p && !q.keeper); if (!mates.length) return null; const best = mates.map((q) => { const open = Math.min(6, ...me.players.filter((r) => r.team !== p.team).map((r) => flat(r, q))); return [q, -Math.abs(angleGap(p.heading, headingTo(p, q))) * 3 - Math.abs(flat(p, q) - 8) * 0.2 + open * 0.4] }).sort((a, b) => b[1] - a[1])[0][0]; kick(p, { x: best.x + best.vx * 0.4, z: best.z + best.vz * 0.4 }, num(me.pass), 0.05); if (p === me.mine) me.controlled = best; return best },
    /** Tries to take the ball from whoever has it nearby. */
    tackle(p = me.mine) { const h = me.holder; if (!p || !h || h.team === p.team || flat(p, h) > num(me.reach) * 1.6) return false; if (Math.random() > num(me.steal, 0.5, 0, 1)) return false; me.holder = p; free = 0.3; me.onSteal?.(p, h); return true },
    /** Changes to the player nearest the ball. */
    swap() { const t = me.players.filter((p) => p.team === num(me.you) && !p.keeper).sort((a, b) => flat(a, me.ball) - flat(b, me.ball)); me.controlled = t[0] },
    kickOff(team = 0) { Object.assign(me.ball, { x: 0, y: 0.4, z: 0, vx: 0, vy: 0, vz: 0 }); me.holder = null; hush = 1; for (const p of me.players) Object.assign(p, { x: p.home.x, z: p.home.z, vx: 0, vz: 0 }); const t = me.players.find((p) => p.team === team && !p.keeper); if (t) { t.x = 0; t.z = Math.sign(t.home.z) * 1.5 } },
    update(seconds) { steps(seconds, (dt) => { if (me.playing && !me.over) step(dt) }) },
  })
  for (let t = 0; t < 2; t++) for (let i = 0; i < clamp(Math.round(num(me.perTeam, 4)), 1, 11); i++) { const s = t ? -1 : 1, n = num(me.perTeam), keeper = me.keeper && i === 0 && n > 1, k = keeper ? 0 : (n > 1 ? (i - (me.keeper ? 1 : 0) + 0.5) / Math.max(1, n - (me.keeper ? 1 : 0)) - 0.5 : 0); const home = { x: k * num(me.pitch.w) * 0.8, z: s * halfD() * (keeper ? 0.94 : n === 1 ? 0.8 : 0.4 + (i % 2) * 0.15) }; me.players.push({ team: t, name: me.teams[t], number: i + 1, keeper, home, ...home, y: 0, vx: 0, vz: 0, heading: t ? Math.PI : 0, speed: 0 }) }
  function step(dt) {
    hush -= dt; free -= dt
    if (hush > 0) return
    me.time -= dt; if (me.time <= 0) { me.time = 0; me.over = true; me.onEnd?.(me.score); return }
    const b = me.ball
    for (const p of me.players) {
      let to, speed = num(me.speed)
      if (p === me.mine) { const m = me.move ?? {}; to = Math.hypot(num(m.x), num(m.y)) > 0.1 ? { x: p.x + num(m.x) * 3, z: p.z - num(m.y) * 3 } : p } else { to = me.parts.think(p, me) ?? p; speed *= 0.65 + num(me.skill, 0.6, 0, 1.5) * 0.35; if (to.kick && me.holder === p) kick(p, to.kick, num(me.kick) * 0.9, me.hoop ? 1.1 : num(me.lift) * Math.random()); else if (to.pass) me.pass(p) }
      if (me.holder === p) speed *= num(me.runWithBall, 0.88, 0, 2)
      const [dx, dz] = [num(to.x) - p.x, num(to.z) - p.z], far = Math.hypot(dx, dz), k = ease(8, dt), go = far > 0.15 ? speed * Math.min(1, far) : 0
      p.vx += ((far ? dx / far : 0) * go - p.vx) * k; p.vz += ((far ? dz / far : 0) * go - p.vz) * k
      p.x = clamp(p.x + p.vx * dt, -halfW() - 1, halfW() + 1); p.z = clamp(p.z + p.vz * dt, -halfD() - 1, halfD() + 1)
      if (me.net) p.z = p.team ? Math.min(p.z, -0.6) : Math.max(p.z, 0.6)
      p.speed = Math.hypot(p.vx, p.vz); if (p.speed > 0.5) p.heading += angleGap(p.heading, Math.atan2(-p.vx, -p.vz)) * ease(10, dt)
      for (const q of me.players) if (q !== p) { const f = flat(p, q); if (f < 0.8 && f > 1e-4) { p.x += (p.x - q.x) / f * (0.8 - f) / 2; p.z += (p.z - q.z) / f * (0.8 - f) / 2 } }
      if (free <= 0 && me.holder !== p && b.y < 2.2 && flat(p, b) < num(me.reach, 1.1)) { if (me.net) { const target = { x: (Math.random() - 0.5) * halfW() * 1.4, z: (p.team ? 1 : -1) * halfD() * 0.65 }; kick(p, target, Math.min(num(me.kick), 11), 1.1); free = 0.4 } else if (!me.holder) { me.holder = p; me.lastTouch = p; if (p.team === num(me.you, -1)) me.controlled = p.keeper ? me.controlled : p } else if (me.holder.team !== p.team && Math.random() < num(me.steal) * dt * 2.5) { const was = me.holder; me.holder = p; free = 0.4; me.onSteal?.(p, was) } }
    }
    if (me.holder) { const p = me.holder, a = ahead(p.heading); Object.assign(b, { x: p.x + a.x * 0.6, z: p.z + a.z * 0.6, y: me.hoop ? 0.4 + Math.abs(Math.sin(me.time * 7)) * 0.8 : num(me.ballSize), vx: p.vx, vy: 0, vz: p.vz }); if (p.keeper && Math.random() < dt) me.pass(p) } else {
      const r = num(me.ballSize, 0.35, 0.05, 5), was = { ...b }; b.vy -= num(me.gravity) * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt
      if (b.y < r) { if (b.vy < -2) me.onBounce?.(b); b.y = r; b.vy = Math.abs(b.vy) * num(me.bounce, 0.6, 0, 1); if (b.vy < 0.8) b.vy = 0 }
      const slow = Math.exp(-num(me.friction, 0, 0) * (b.y <= r + 0.02 ? 1 : 0.15) * dt); b.vx *= slow; b.vz *= slow
      if (me.net && was.z * b.z < 0 && b.y < num(me.net)) { b.z = was.z; b.vz *= -0.3; b.vx *= 0.3 }
      if (me.hoop) for (const t of [0, 1]) { const g = me.goalOf(t); if (was.y > g.y && b.y <= g.y && Math.hypot(b.x - g.x, b.z - g.z) < num(me.goalWide) / 2) goal(1 - t) }
      if (Math.abs(b.z) > halfD()) { const inGoal = Math.abs(b.x) < num(me.goalWide) / 2 && b.y < num(me.goalHigh, 2.5); if (!me.hoop && !me.net && inGoal) return goal(b.z > 0 ? 1 : 0); if (me.wallsIn) { b.z = Math.sign(b.z) * halfD(); b.vz *= -num(me.bounce, 0.6, 0, 1) } else return out() }
      if (Math.abs(b.x) > halfW()) { if (me.wallsIn) { b.x = Math.sign(b.x) * halfW(); b.vx *= -num(me.bounce, 0.6, 0, 1) } else return out() }
      if (me.net && b.y <= r && Math.hypot(b.vx, b.vz) < 1) out()
    }
  }
  function goal(team) { me.score[team]++; me.onGoal?.(team, me.lastTouch); if (num(me.first) > 0 && me.score[team] >= me.first) { me.over = true; me.onEnd?.(me.score) } else me.kickOff(1 - team) }
  function out() { if (me.net) { const last = me.lastTouch?.team ?? 0, inside = Math.abs(me.ball.x) <= halfW() && Math.abs(me.ball.z) <= halfD(); goal(inside ? last : 1 - last) } else { me.onOut?.(me.ball); me.kickOff(me.lastTouch ? 1 - me.lastTouch.team : 0) } }
  me.kickOff(0)
  return me
}
sports.spec = SPEC
