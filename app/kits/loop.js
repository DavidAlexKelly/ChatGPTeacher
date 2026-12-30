// Time in a game: frames, pausing, slow motion, and things that happen later.
import { clamp, configure, extend, num } from 'kits/core'
const SPEC = { settings: { speed: 1, paused: false, step: 0 }, presets: { normal: {}, slow: { speed: 0.3 }, steady: { step: 1 / 60 } }, hooks: ['onFrame'] }
/** Only the timing, for when something else draws the frames. Call `update`. */
export function timers(options) {
  const me = configure('loop', SPEC, options)
  let jobs = []
  let spare = 0
  const add = (job) => { jobs.push(job); return () => { jobs = jobs.filter((j) => j !== job) } }
  return extend(me, {
    time: 0,
    /** Each gives back a function that calls it off. */
    after: (seconds, f) => add({ at: me.time + Math.max(0, num(seconds)), f }),
    every: (seconds, f) => add({ at: me.time + Math.max(0.02, num(seconds, 1)), again: Math.max(0.02, num(seconds, 1)), f }),
    /** Again and again for so long. `f` is given 0 to 1 for how far along it is. */
    during: (seconds, f, done) => add({ from: me.time, at: me.time + Math.max(0.001, num(seconds)), through: f, f: done }),
    clear() { jobs = [] },
    update(seconds) {
      if (me.paused) return 0
      const tick = (dt) => {
        me.time += dt
        me.onFrame?.(dt)
        for (const j of [...jobs]) {
          if (!jobs.includes(j)) continue
          j.through?.(clamp((me.time - j.from) / (j.at - j.from), 0, 1), dt)
          for (let n = 0; me.time >= j.at && jobs.includes(j) && n < 10; n++) { if (j.again) j.at += j.again; else jobs = jobs.filter((x) => x !== j); j.f?.() }
        }
      }
      const dt = clamp(num(seconds), 0, 0.1) * num(me.speed, 1, 0, 10)
      if (!(me.step > 0)) { tick(dt); return dt }
      spare = Math.min(spare + dt, me.step * 10)
      while (spare >= me.step) { spare -= me.step; tick(me.step) }
      return dt
    },
  })
}
/** Runs `update(dt)` and then `draw(dt)` for every frame. */
export function loop(update, options = {}) {
  const { draw, ...rest } = typeof options === 'string' ? { preset: options } : options
  const me = timers({ ...rest, onFrame: update })
  let before = 0, going = true
  const frame = (now) => {
    if (!going) return
    requestAnimationFrame(frame)
    const dt = before ? (now - before) / 1000 : 0
    before = now
    me.update(dt)
    draw?.(clamp(dt, 0, 0.1))
  }
  requestAnimationFrame(frame)
  return extend(me, { stop() { going = false }, pause() { me.paused = true }, play() { me.paused = false } })
}
loop.spec = timers.spec = SPEC
