// Moving any number smoothly from one value to another, and putting moves in order.
import { clamp, lerp, num } from 'kits/core'
export const EASES = {
  line: (t) => t, in: (t) => t * t * t, out: (t) => 1 - (1 - t) ** 3, smooth: (t) => t * t * (3 - 2 * t),
  back: (t) => 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2,
  bounce: (t) => { const n = 7.5625; return t < 0.3636 ? n * t * t : t < 0.7273 ? n * (t -= 0.5455) * t + 0.75 : t < 0.9091 ? n * (t -= 0.8182) * t + 0.9375 : n * (t -= 0.9545) * t + 0.984375 },
  spring: (t) => (t <= 0 ? 0 : t >= 1 ? 1 : 1 + 2 ** (-9 * t) * Math.sin((t * 10 - 0.75) * 2.0944)),
}
export function animator() {
  let jobs = []
  const run = (seconds, f, ease = 'smooth') => new Promise((done) => jobs.push({ t: 0, long: Math.max(1e-4, num(seconds)), f, ease: typeof ease === 'function' ? ease : EASES[ease] ?? EASES.smooth, done }))
  const me = {
    get busy() { return jobs.length > 0 },
    /** to(cat.position, { x: 5 }, 0.5, 'bounce'). Can be awaited. */
    to(thing, goal, seconds = 0.4, ease) {
      const from = {}
      return run(seconds, (t) => { for (const k of Object.keys(goal)) thing[k] = lerp(from[k] ??= num(thing[k]), num(goal[k]), t) }, ease)
    },
    wait: (seconds) => run(seconds, () => {}),
    run,
    /** A quick swell and back, on `scale` or whichever number is named. */
    pulse(thing, much = 1.3, seconds = 0.3, key = 'scale') {
      const at = thing[key]?.x ?? num(thing[key], 1)
      return run(seconds, (t) => { const v = at * (1 + (much - 1) * Math.sin(t * Math.PI)); if (thing[key]?.setScalar) thing[key].setScalar(v); else thing[key] = v }, 'line')
    },
    shake(thing, much = 0.2, seconds = 0.3) {
      const { x, y } = thing
      return run(seconds, (t) => { const s = (1 - t) * much; thing.x = x + (t < 1 ? (Math.random() * 2 - 1) * s : 0); thing.y = y + (t < 1 ? (Math.random() * 2 - 1) * s : 0) }, 'line')
    },
    /** One after another. Each is a function, a number of seconds to wait, or [thing, goal, seconds, ease]. */
    async sequence(list) { for (const s of list) await (typeof s === 'number' ? me.wait(s) : typeof s === 'function' ? s() : me.to(...s)) },
    /** Jumps to the end of everything that's moving now. */
    skip() { for (const j of jobs) j.t = j.long; me.update(0) },
    stop() { jobs = [] },
    update(seconds) {
      const now = jobs
      jobs = []
      const left = now.filter((j) => { j.t += clamp(num(seconds), 0, 0.1); const t = clamp(j.t / j.long, 0, 1); j.f(t >= 1 ? j.ease(1) : j.ease(t)); if (t >= 1) j.done(); return t < 1 })
      jobs = left.concat(jobs)
    },
  }
  return me
}
