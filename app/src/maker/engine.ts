// Talks to app/kits/maker.js, which runs inside a sandboxed frame.
import { guardLoops, run } from '../lib/sandbox'
import { every } from './every'
import type { Coded, Draft, Memo, Memory, Note, Play, Tool } from './types'

const PAGE = `<!doctype html><html lang="en"><meta name="viewport" content="width=device-width, initial-scale=1"><body><script type="module">import { start } from 'kits/maker'; start()</script></body></html>`

export interface Told { type: 'hello' | 'open' | 'trouble' | 'tested' | 'picked' | 'placed' | 'pulse' | 'stopped' | 'over' | 'rehearsed' | 'values'; [k: string]: any }

/** Starts the engine in a frame. `stop` ends it. */
export function engine(frame: HTMLIFrameElement, hear: (t: Told) => void) {
  const listener = (e: MessageEvent) => {
    if (e.source === frame.contentWindow && e.data?.maker === true) hear(e.data as Told)
  }
  addEventListener('message', listener)
  const quit = run(frame, PAGE, false, (r) => {
    if (r.type === 'problem') hear({ type: 'trouble', text: r.text, part: '' })
  })
  return {
    tell: (maker: string, more: object = {}) => frame.contentWindow?.postMessage({ maker, ...more }, '*'),
    stop() {
      removeEventListener('message', listener)
      quit()
      frame.contentWindow?.location.replace('about:blank')
    },
  }
}
export type Engine = ReturnType<typeof engine>

/** Endless loops in a part must not freeze the app. Throws if it isn't code. */
export const safely = (p: Coded): Coded => ({ ...p, code: guardLoops(p.code, true) })

/** A block the AI made, as code the engine can load. Throws if it isn't code. */
const asTool = (t: Pick<Draft, 'code' | 'slots'>) => guardLoops(`export default function ({ ${[...t.slots.map((s) => s.name), 'game', 'step'].join(', ')} }) {\n${t.code}\n}`, true)
const asNote = (code: string) => guardLoops(`export default function ({ it, other, one, all, game, step }) {\n${code}\n}`, true)
/** Blocks for the engine, by op. One that isn't code is left out. */
export function ready(tools: (Omit<Draft, 'id'> & { op: string })[]) {
  const out: Record<string, object> = {}
  for (const t of tools) try { out[t.op] = { slots: t.slots.map((x) => ({ ...x, options: [...x.options] })), kind: t.kind, again: t.again, code: asTool(t) } } catch { /* It was tested, or is about to be. */ }
  return out
}
export function readyNotes(notes: Note[]) {
  const out: Record<string, string> = {}
  for (const n of notes) if (n.code) try { out[`${n.check ? 'check' : 'effect'}|${n.text.trim()}`] = asNote(n.code) } catch { /* As above. */ }
  return out
}

/** All that a game keeps track of: what the child made, then what their blocks brought. The first block to mention something says how it starts, unless the child has. */
export function memoryOf(play: Play, parts: { key: string; name: string }[], tools: Pick<Tool, 'op' | 'remembers'>[], notes: Note[]): Memory[] {
  const by = new Map(tools.map((t) => [t.op, t]))
  const used = new Set<string>()
  const old: Note['remembers'] = []
  for (const b of play.board.flatMap((s) => [...every(s.blocks)])) {
    const [kind, name] = b.op.split('.')
    if (kind === 'g' && name) used.add(`game.${name}`)
    else if (kind === 'v' && name) used.add(`${String(b.with?.who)}.${name}`)
    if (b.op !== 'effect' && typeof b.with?.var === 'string') used.add(b.with.var)
    for (const m of by.get(b.op)?.remembers ?? []) used.add(`${m.of === 'game' ? 'game' : String(b.with?.[m.of])}.${m.name}`)
    if (b.op === 'effect' || b.op === 'check') for (const n of notes) if (n.text.trim() === String(b.with?.text ?? '').trim()) for (const m of n.remembers) {
      const key = m.of === 'game' ? 'game' : parts.find((p) => p.name === m.of)?.key
      if (key) { used.add(`${key}.${m.name}`); old.push(m) }
    }
  }
  const out = new Map<string, Memory>()
  // Theirs come first, so a block that counts the same thing uses the one they made.
  for (const v of play.variables ?? []) {
    const of = v.of === 'game' ? 'game' : parts.find((p) => p.key === v.of)?.name
    const key = `${v.of}.${v.id}`
    if (of) out.set(key, { key, part: v.of, of, name: v.id, label: v.name, type: v.type, start: v.start, show: v.show, used: true, mine: true, ...(v.steps && { steps: v.steps }) })
  }
  for (const v of play.variables ?? []) for (const s of v.steps ?? []) for (const g of Object.values(s.in)) if (typeof g === 'object' && 'var' in g) used.add(g.var)
    else if (typeof g === 'string' && s.in.each === g) used.add(g)
  const add = (part: string, of: string, m: Memo, show = true) => {
    const key = `${part}.${m.name}`
    if (out.has(key)) return
    const mine = play.memory[key]
    out.set(key, { key, part, of, name: m.name, label: m.label, type: 'number', mine: false, start: mine?.start ?? m.start, used: used.has(key), show: used.has(key) && (mine?.show ?? show) })
  }
  for (const m of old) for (const p of m.of === 'game' ? [{ key: 'game', name: 'game' }] : parts.filter((p) => p.name === m.of)) add(p.key, p.name, m, m.show)
  for (const m of tools.flatMap((t) => t.remembers)) for (const p of m.of === 'game' ? [{ key: 'game', name: 'game' }] : parts) add(p.key, p.name, m)
  return [...out.values()]
}
