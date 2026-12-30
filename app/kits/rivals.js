// Computer players: racers who follow a track, and choosers for any other game.
import { angleGap, clamp, configure, ease, extend, headingTo, num } from 'kits/core'
const SPEC = {
  settings: { skill: 0.7, /** Slows down when it's winning and speeds up when it isn't. 0 is off. */ fair: 0.3, look: 9, wander: 1.2, caution: 1, dodge: 1, line: 0, mistakes: 0.05, boostOnStraight: false },
  presets: { easy: { skill: 0.45, fair: 0.5, mistakes: 0.15 }, medium: {}, hard: { skill: 0.92, fair: 0.1, mistakes: 0.01 }, wild: { skill: 0.8, wander: 3, caution: 0.4, mistakes: 0.2 }, careful: { skill: 0.6, caution: 1.8 } },
  hooks: ['onMistake'],
}
/** Drives anything with gas, brake and steer round a track from kits/track. */
export function racer(car, road, options) {
  const me = configure('rivals', SPEC, options)
  const top = num(car.topSpeed, 20); let drift = Math.random() * 9, slip = 0, stuck = 0, back = 0
  return extend(me, {
    car,
    /** player is who to keep it close to, and others are who to go round. */
    update(dt, { player, others = [] } = {}) {
      dt = clamp(num(dt), 0, 0.1); const f = road.follow(car), s = num(me.skill, 0.7, 0, 1.5), v = Math.abs(num(car.speed)); drift += dt * 0.4
      let across = num(me.line) + Math.sin(drift) * num(me.wander)
      for (const o of others) if (o !== car) { const p = road.nearest(o, f.along), gap = ((p.along - f.along + road.long * 1.5) % road.long) - road.long / 2; if (gap > 0 && gap < 7 + v * 0.3 && Math.abs(p.across - f.across) < 2.5) across = p.across + (p.across > 0 ? -1 : 1) * 3 * num(me.dodge) }
      const w = num(road.wide, 8) / 2 - 1; across = clamp(across, -w, w)
      const aim = road.at(f.along + num(me.look, 9, 1) + v * 0.35, across), turn = angleGap(num(car.heading), headingTo(car, aim))
      let bend = 0; for (let d = 6; d < 14 + v * 1.1; d += 5) bend = Math.max(bend, Math.abs(angleGap(f.heading, road.at(f.along + d).heading)))
      let pace = 1; if (player && me.fair > 0) { const gap = road.follow(player).progress - f.progress; pace = clamp(1 + gap / 60 * num(me.fair), 1 - num(me.fair) * 0.6, 1 + num(me.fair) * 0.5) }
      car.topSpeed = top * (0.6 + s * 0.4) * pace
      const want = car.topSpeed * clamp(1.25 - bend * 0.55 * num(me.caution), 0.35, 1)
      if (slip > 0) slip -= dt; else if (Math.random() < num(me.mistakes) * dt) { slip = 0.6; me.onMistake?.() }
      stuck = v < 1 && num(car.gas) > 0 ? stuck + dt : 0; if (stuck > 1.2) { back = 1; stuck = 0 } back -= dt
      car.steer = clamp(-turn * 2.2, -1, 1) * (slip > 0 ? -0.4 : 1) * (back > 0 ? -1 : 1)
      car.gas = back > 0 ? 0 : v < want ? 1 : 0; car.brake = back > 0 ? 1 : v > want * 1.15 ? 0.7 : 0; if (me.boostOnStraight) car.boost = bend < 0.15 && s > 0.6 ? 1 : 0
      return f
    },
  })
}
/** Picks from a list by score, as well as its skill allows: choose(moves, (m) => howGood). */
export function chooser(options) {
  const me = configure('rivals', SPEC, options)
  return extend(me, {
    choose(list, score) { if (!list.length) return null; const all = list.map((o) => [o, num(score(o))]).sort((a, b) => b[1] - a[1]); if (Math.random() < num(me.mistakes)) { me.onMistake?.(); return all[Math.floor(Math.random() * all.length)][0] } const s = clamp(num(me.skill, 0.7), 0, 1), pick = Math.floor(Math.random() ** (1 + s * 6) * all.length * (1 - s * 0.7)); return all[Math.min(pick, all.length - 1)][0] },
    /** Follows a value the way a person would, such as a bat after a ball. */
    track(now, want, speed, dt) { const err = (1 - clamp(num(me.skill), 0, 1)) * 1.5 * Math.sin(performance.now() / 700); return now + clamp((want + err - now) * ease(6 * num(me.skill, 0.7, 0.05), dt), -num(speed) * dt, num(speed) * dt) },
    /** Seconds before it acts. */
    get delay() { return 0.25 + (1 - clamp(num(me.skill), 0, 1)) * (0.6 + Math.random()) },
  })
}
racer.spec = SPEC
