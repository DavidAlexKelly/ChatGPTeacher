// Questions and answers: choosing, typing, streaks, timers, hints, and made-up sums.
import { clamp, configure, extend, num } from 'kits/core'
import { random } from 'kits/random'
const SPEC = {
  settings: { shuffle: true, seconds: 0, lives: 0, points: 10, streakBonus: 5, fast: 0, helps: { half: 1, skip: 1, hint: 3 }, seed: null, again: false, make: null, count: 10, level: 1 },
  presets: { quiz: {}, timed: { seconds: 15, fast: 10 }, survival: { lives: 3, again: true }, flashcards: { again: true, points: 1 }, sums: { make: 'sums' }, times: { make: 'times', seconds: 12 }, endless: { count: Infinity, make: 'sums', lives: 3 } },
  hooks: ['onQuestion', 'onRight', 'onWrong', 'onTime', 'onEnd'],
  parts: { /** Is what they typed right? */ same: (given, q) => [q.answer].flat().some((a) => tidy(a) === tidy(given)) },
}
const tidy = (s) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}.+-]+/gu, ' ').trim()
const MAKE = {
  sums(r, level) { const m = 6 + level * 5, op = r.pick(level > 2 ? ['+', '−', '×'] : ['+', '−']); let [a, b] = [r.whole(1, op === '×' ? 10 : m), r.whole(1, op === '×' ? 10 : m)]; if (op === '−' && b > a) [a, b] = [b, a]; const x = op === '+' ? a + b : op === '−' ? a - b : a * b; return near(r, `${a} ${op} ${b}`, x) },
  times(r, level) { const [a, b] = [r.whole(2, clamp(4 + level * 2, 4, 12)), r.whole(2, 12)]; return near(r, `${a} × ${b}`, a * b) }, halves(r, level) { const a = r.whole(1, 10 * level) * 2; return near(r, `Half of ${a}`, a / 2) },
}
const near = (r, ask, x) => { const o = new Set([x]); while (o.size < 4) { const v = x + r.whole(-10, 10); if (v >= 0) o.add(v) } return { ask, answer: String(x), choices: r.shuffle([...o]).map(String) } }
/** questions: [{ ask, answer, choices, hint, why, picture }]. answer is the right words, or a list of them. */
export function quiz(questions = [], options) {
  const me = configure('quiz', SPEC, options)
  const r = random(me.seed ?? undefined); let left = []
  const maker = typeof me.make === 'function' ? me.make : MAKE[me.make]; if (me.make && !maker) throw new Error(`quiz can't make "${me.make}". It can make: ${Object.keys(MAKE).join(', ')}`)
  const total = maker ? me.count : questions.length
  extend(me, {
    now: null, number: 0, total, score: 0, right: 0, wrong: 0, streak: 0, best: 0, time: 0, over: false, answered: false, missed: [], used: {}, gone: new Set(),
    start() { left = me.shuffle ? r.shuffle(questions) : [...questions]; extend(me, { number: 0, score: 0, right: 0, wrong: 0, streak: 0, best: 0, over: false, missed: [], used: {} }); me.next() },
    next() { if (me.over) return null; const q = maker ? (me.number < num(total, Infinity, 0, Infinity) || total === Infinity ? maker(r, num(me.level, 1, 1, 50)) : null) : left.shift(); if (!q) { me.end(); return null } me.now = { ...q, choices: q.choices ? (me.shuffle ? r.shuffle(q.choices) : q.choices).map(String) : null }; me.number++; me.time = num(me.seconds); me.answered = false; me.gone = new Set(); me.hintShown = ''; me.onQuestion?.(me.now, me.number); return me.now },
    /** Give the words. True if it's right. Then call `next`. */
    answer(given) { if (!me.now || me.answered || me.over) return false; me.answered = true; const ok = !!me.parts.same(given, me.now); if (ok) { me.right++; me.streak++; me.best = Math.max(me.best, me.streak); const got = num(me.points, 10) + (me.streak - 1) * num(me.streakBonus) + (me.seconds > 0 ? Math.round(me.time / num(me.seconds, 1, 0.01) * num(me.fast)) : 0); me.score += got; me.onRight?.(me.now, got) } else miss(given); return ok },
    /** half takes away two wrong choices. hint shows the hint. skip goes on. False when it's been used up. */
    help(kind) { if (!me.now || me.answered || num(me.used[kind]) >= num(me.helps[kind])) return false; if (kind === 'half') { if (!me.now.choices) return false; for (const c of r.shuffle(me.now.choices.filter((x) => !me.parts.same(x, me.now))).slice(0, Math.floor(me.now.choices.length / 2))) me.gone.add(c) } else if (kind === 'hint') me.hintShown = me.now.hint ?? `It starts with "${String([me.now.answer].flat()[0])[0]}"`; me.used[kind] = num(me.used[kind]) + 1; if (kind === 'skip') me.next(); return true },
    update(dt) { if (me.over || me.answered || !me.now || !(me.seconds > 0)) return; me.time = Math.max(0, me.time - clamp(num(dt), 0, 0.1)); if (me.time <= 0) { me.answered = true; me.onTime?.(me.now); miss(null) } },
    end() { if (me.over) return; me.over = true; me.now = null; me.onEnd?.(me.score, me.right, me.wrong) }, get part() { const n = me.right + me.wrong; return n ? me.right / n : 0 },
  })
  function miss(given) { me.wrong++; me.streak = 0; me.missed.push(me.now); if (me.again && !maker) left.splice(Math.min(left.length, 3), 0, questions.find((q) => q.ask === me.now.ask)); me.onWrong?.(me.now, given); if (num(me.lives) > 0) { me.lives--; if (me.lives <= 0) me.end() } }
  me.start()
  return me
}
quiz.spec = SPEC
