// Sounds and music made from nothing: effects, tunes, engines, wind and rain.
import { clamp, configure, extend, num } from 'kits/core'
/** Each note: [from Hz, to Hz, seconds, shape, loudness]. */
export const SOUNDS = {
  pop: [[420, 900, 0.07, 'sine', 1]], coin: [[988, 988, 0.07, 'square', 0.4], [1319, 1319, 0.22, 'square', 0.4]], jump: [[260, 620, 0.16, 'triangle', 1]], land: [[160, 70, 0.1, 'sine', 1]],
  boing: [[180, 420, 0.1, 'sine', 1], [380, 200, 0.18, 'sine', 0.8]], whoosh: [[500, 1600, 0.25, 'noise', 0.6]], zap: [[1200, 180, 0.18, 'sawtooth', 0.5]], laser: [[1700, 300, 0.12, 'square', 0.4]],
  crash: [[300, 60, 0.45, 'noise', 1.8]], boom: [[120, 30, 0.7, 'noise', 2.8]], hit: [[220, 90, 0.09, 'square', 0.6]], beep: [[880, 880, 0.1, 'square', 0.4]], click: [[1400, 900, 0.03, 'triangle', 0.8]],
  splash: [[900, 300, 0.35, 'noise', 0.8]], cheer: [[523, 523, 0.1, 'triangle', 1], [659, 659, 0.1, 'triangle', 1], [784, 784, 0.1, 'triangle', 1], [1047, 1047, 0.3, 'triangle', 1]], sad: [[392, 370, 0.2, 'triangle', 1], [311, 294, 0.4, 'triangle', 1]],
  power: [[300, 1200, 0.4, 'sawtooth', 0.3]], hurt: [[340, 160, 0.15, 'sawtooth', 0.5]], step: [[260, 130, 0.06, 'noise', 2]], magic: [[660, 1320, 0.15, 'sine', 0.8], [990, 1980, 0.25, 'sine', 0.6]], wrong: [[180, 170, 0.25, 'square', 0.5]], right: [[660, 660, 0.09, 'triangle', 1], [880, 880, 0.2, 'triangle', 1]],
  gem: [[1568, 1568, 0.06, 'sine', 0.8], [2093, 2093, 0.06, 'sine', 0.8], [2637, 2637, 0.25, 'sine', 0.8]], levelup: [[523, 523, 0.08, 'square', 0.4], [659, 659, 0.08, 'square', 0.4], [784, 784, 0.08, 'square', 0.4], [1047, 1047, 0.08, 'square', 0.4], [1319, 1319, 0.3, 'square', 0.4]],
  tada: [[392, 392, 0.12, 'sawtooth', 0.5], [784, 784, 0.6, 'sawtooth', 0.5]], tick: [[2000, 1500, 0.03, 'square', 0.5]], bell: [[1175, 1170, 0.9, 'sine', 1]], doorbell: [[784, 780, 0.35, 'sine', 1], [622, 620, 0.6, 'sine', 1]],
  horn: [[330, 325, 0.15, 'sawtooth', 0.6], [330, 320, 0.4, 'sawtooth', 0.6]], siren: [[600, 950, 0.35, 'triangle', 0.8], [950, 600, 0.35, 'triangle', 0.8], [600, 950, 0.35, 'triangle', 0.8], [950, 600, 0.35, 'triangle', 0.8]], alarm: [[980, 980, 0.12, 'square', 0.5], [740, 740, 0.12, 'square', 0.5], [980, 980, 0.12, 'square', 0.5], [740, 740, 0.12, 'square', 0.5]],
  engine: [[60, 150, 0.35, 'sawtooth', 1.2], [150, 85, 0.45, 'sawtooth', 1.2]], rocket: [[80, 700, 1.1, 'noise', 2.4]], skid: [[1100, 800, 0.4, 'sawtooth', 0.25]], robot: [[440, 440, 0.07, 'square', 0.4], [660, 660, 0.07, 'square', 0.4], [330, 330, 0.07, 'square', 0.4], [880, 880, 0.12, 'square', 0.4]],
  glass: [[2600, 2000, 0.1, 'noise', 0.9], [3100, 2500, 0.08, 'sine', 0.6], [3900, 3000, 0.2, 'sine', 0.5]], drum: [[170, 50, 0.28, 'sine', 2]], clap: [[700, 500, 0.12, 'noise', 1.2]],
  woof: [[320, 150, 0.12, 'sawtooth', 0.9], [30, 30, 0.08, 'sine', 0.01], [340, 140, 0.15, 'sawtooth', 0.9]], meow: [[480, 820, 0.2, 'triangle', 1], [820, 420, 0.4, 'triangle', 1]], quack: [[420, 250, 0.11, 'sawtooth', 0.7], [420, 230, 0.15, 'sawtooth', 0.7]], tweet: [[2300, 3200, 0.07, 'sine', 0.8], [3000, 2200, 0.07, 'sine', 0.8], [2400, 3400, 0.1, 'sine', 0.8]],
  ribbit: [[190, 260, 0.08, 'square', 0.5], [230, 420, 0.14, 'square', 0.5]], squeak: [[1500, 2300, 0.07, 'triangle', 0.7], [2200, 1700, 0.08, 'triangle', 0.7]], roar: [[170, 70, 0.7, 'sawtooth', 1.3], [80, 45, 0.35, 'noise', 1.5]], ghost: [[300, 620, 0.55, 'sine', 0.9], [620, 260, 0.75, 'sine', 0.9]],
  burp: [[120, 75, 0.35, 'sawtooth', 1.1]], munch: [[350, 200, 0.07, 'noise', 2], [300, 160, 0.07, 'noise', 2], [260, 140, 0.09, 'noise', 2]],
}
const STEPS = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }
/** 'A4' or 'C#5' as Hz. Numbers are left alone. */
export const pitch = (n) => { if (typeof n === 'number') return clamp(n, 20, 12000); const m = /^([A-G])([#b]?)(\d)$/.exec(n ?? ''); return m ? 440 * 2 ** ((STEPS[m[1]] + (m[2] === '#' ? 1 : m[2] ? -1 : 0) - 9 + (+m[3] - 4) * 12) / 12) : 0 }
export const TUNES = {
  happy: { tempo: 130, lead: 'C5 E5 G5 E5 F5 A5 G5 - E5 G5 C6 G5 A5 F5 D5 -', bass: 'C3 - C3 - F3 - G3 -' }, adventure: { tempo: 110, lead: 'A4 - C5 D5 E5 - D5 C5 G4 - B4 C5 D5 - - -', bass: 'A2 A2 - A2 G2 G2 - G2' },
  spooky: { tempo: 80, lead: 'A4 - - Bb4 A4 - - - E4 - F4 - E4 - - -', bass: 'A2 - - - F2 - - -' }, space: { tempo: 95, lead: 'E5 - B4 - G4 - B4 - D5 - A4 - F#4 - A4 -', bass: 'E2 - - - D2 - - -' },
  boss: { tempo: 150, lead: 'E4 E4 G4 E4 Bb4 A4 G4 E4', bass: 'E2 E2 E2 E2 G2 G2 F2 F2' }, calm: { tempo: 70, lead: 'G4 - E4 - C5 - G4 - A4 - F4 - G4 - - -', bass: 'C3 - - - F2 - G2 -' },
}
const SPEC = { settings: { volume: 0.5, musicVolume: 0.35, muted: false, sounds: {} }, presets: { normal: {}, quiet: { volume: 0.2 }, noMusic: { musicVolume: 0 } } }
export function audio(options) {
  const me = configure('audio', SPEC, options)
  let ctx = null, tune = null
  const heard = new Map(), going = new Set()
  // Browsers only allow sound after a tap or a key.
  const wake = () => { try { ctx ??= new AudioContext(); return ctx.state === 'suspended' ? ctx.resume() : Promise.resolve() } catch { /* A game without sound is still a game. */ } }
  for (const n of ['pointerdown', 'keydown']) addEventListener(n, wake, { capture: true })
  const noise = (seconds) => { const b = ctx.createBuffer(1, Math.max(1, Math.ceil(ctx.sampleRate * seconds)), ctx.sampleRate); const d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; return b }
  const hz = (v) => clamp(num(v, 440), 20, 12000)
  function note(from, to, long, shape, loud, at = ctx.currentTime, volume = me.volume) {
    const much = clamp(0.2 * num(loud, 1) * num(volume, 0.5, 0, 1) * 2, 0, 0.6)
    if (me.muted || much <= 0) return
    const seconds = clamp(num(long, 0.1), 0.02, 10), gain = ctx.createGain()
    gain.gain.setValueAtTime(much, at); gain.gain.exponentialRampToValueAtTime(0.0008, at + seconds); gain.connect(ctx.destination)
    let s
    if (shape === 'noise') { s = ctx.createBufferSource(); s.buffer = noise(seconds); const f = ctx.createBiquadFilter(); f.frequency.setValueAtTime(hz(from * 3), at); f.frequency.exponentialRampToValueAtTime(hz(to * 3), at + seconds); s.connect(f).connect(gain) }
    else { s = ctx.createOscillator(); s.type = ['sine', 'square', 'triangle', 'sawtooth'].includes(shape) ? shape : 'triangle'; s.frequency.setValueAtTime(hz(from), at); s.frequency.exponentialRampToValueAtTime(hz(to), at + seconds); s.connect(gain) }
    s.start(at); s.stop(at + seconds)
  }
  extend(me, {
    /** Gets ready to be heard, if the browser allows it yet. */
    wake,
    get ready() { return !!ctx },
    get now() { return ctx?.currentTime ?? 0 },
    /** A name, or a list of notes. pitch 2 is an octave up. */
    play(name, { pitch: up = 1, loud = 1 } = {}) {
      const notes = Array.isArray(name) ? name : me.sounds[name] ?? SOUNDS[name]
      if (!notes) throw new Error(`There's no sound "${name}". There are: ${Object.keys({ ...SOUNDS, ...me.sounds }).join(', ')}`)
      if (!ctx || performance.now() - (heard.get(name) ?? -99) < 25) return
      heard.set(name, performance.now())
      let at = ctx.currentTime
      for (const [a, b, long, shape, l] of notes) { note(a * up, b * up, long, shape, num(l, 1) * loud, at); at += long * 0.85 }
    },
    /** One note, such as tone('C4', 0.5). */
    tone(n, seconds = 0.4, shape = 'triangle', loud = 1, at) { const f = pitch(n); if (ctx && f) note(f, f, seconds, shape, loud, at ?? ctx.currentTime) },
    /** A tune by name, or your own { tempo, lead, bass, shape }. '-' is a rest. */
    music(what) {
      clearInterval(tune); tune = null
      if (!what) return
      const t = typeof what === 'string' ? TUNES[what] : what
      if (!t) throw new Error(`There's no tune "${what}". There are: ${Object.keys(TUNES).join(', ')}`)
      const lines = [t.lead, t.bass].map((l) => (l ?? '').split(/\s+/).filter(Boolean))
      const beat = 30 / num(t.tempo, 120, 20, 400)
      let next = 0, i = 0
      tune = setInterval(() => {
        if (!ctx || document.hidden) return
        if (next < ctx.currentTime) next = ctx.currentTime + 0.05
        while (next < ctx.currentTime + 0.3) { lines.forEach((l, k) => { const f = l.length && pitch(l[i % l.length]); if (f) note(f, f, beat * (k ? 1.8 : 1.4), k ? 'triangle' : t.shape ?? 'square', k ? 0.9 : 0.35, next, me.musicVolume) }); next += beat; i++ }
      }, 100)
    },
    /** A sound that keeps going: engine, wind, rain, hum, siren. set(0 to 1) changes how hard it's working. */
    steady(kind = 'engine') {
      let nodes = null
      const s = {
        set(much, loud = 1) {
          const m = clamp(num(much), 0, 1)
          if (!ctx) return
          if (!nodes) {
            const gain = ctx.createGain(), f = ctx.createBiquadFilter(); gain.gain.value = 0
            const wind = kind === 'wind' || kind === 'rain'
            const src = wind ? ctx.createBufferSource() : ctx.createOscillator()
            if (wind) { src.buffer = noise(2); src.loop = true } else src.type = kind === 'hum' || kind === 'siren' ? 'sine' : 'sawtooth'
            src.connect(f).connect(gain).connect(ctx.destination); src.start(); nodes = { gain, f, src }; going.add(s)
          }
          const t = ctx.currentTime + 0.08, base = { engine: 45, hum: 90, siren: 500 }[kind] ?? 0
          if (base) nodes.src.frequency.linearRampToValueAtTime(base * (1 + m * 2.2), t)
          nodes.f.frequency.linearRampToValueAtTime(kind === 'rain' ? 5000 : 250 + m * 1100, t)
          nodes.gain.gain.linearRampToValueAtTime(me.muted ? 0 : (base ? 0.035 + m * 0.05 : m * 0.12) * loud * num(me.volume, 0.5, 0, 1) * 2, t)
        },
        stop() { nodes?.src.stop(); nodes = null; going.delete(s) },
      }
      return s
    },
    stop() { me.music(null); for (const s of [...going]) s.stop() },
  })
  return me
}
audio.spec = SPEC
