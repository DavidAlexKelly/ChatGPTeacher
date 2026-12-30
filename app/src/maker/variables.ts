// The rules for variables: what each step takes and gives, what fits where, and
// what's still missing. The server holds them to the same rules, in
// crates/core/src/variables.rs.
import { every } from './every'
import list from './steps.json'
import type { Gap, Holds, Memory, Play, Step, Tool, Variable } from './types'

export interface GapType { type: Holds | 'any' | 'same' | 'thing' | 'each' | 'pick'; start?: string | number | boolean; options?: [string, string][]; /** Steps from before it was there don't have it. */ optional?: boolean }
export interface StepType { op: string; group: string; name: string; gives: Holds | 'same'; says: string; in?: Record<string, GapType>; /** It takes as many as they like, and says this between them. */ more?: GapType & { with: string }; /** Only in older variables. */ hidden?: boolean; tip: string }
export const STEPS = list as unknown as StepType[]
export const GROUPS = [...new Set(STEPS.map((s) => s.group))]
const by = new Map(STEPS.map((s) => [s.op, s]))
export const typeOf = (s: Step): StepType => by.get(s.op) ?? STEPS[0]
/** The gaps a step can have, when it takes as many as they like. */
export const LETTERS = ['a', 'b', 'c', 'd', 'e', 'f']
export const gapOf = (s: Step, gap: string): GapType => typeOf(s).in?.[gap] ?? typeOf(s).more ?? { type: 'any' }
/** The next gap it could have, if there's room. */
export const another = (s: Step) => (typeOf(s).more ? LETTERS.find((k) => !(k in s.in)) : undefined)
/** What it says, with the gaps they've added. */
export const saysOf = (s: Step) => typeOf(s).says + LETTERS.slice(2).filter((k) => typeOf(s).more && k in s.in).map((k) => `${typeOf(s).more!.with}[${k}]`).join('')
export const HOLDS: Record<Holds, { name: string; sign: string }> = { number: { name: 'Number', sign: '123' }, words: { name: 'Text', sign: 'abc' }, ask: { name: 'Yes or no', sign: 'y/n' } }
export const MOST_STEPS = 20
export const MOST_VARIABLES = 60

export const blank = (type: Holds) => ({ number: 0, words: '', ask: false })[type]
export const gives = (s: Step): Holds => { const g = typeOf(s).gives; return g === 'same' ? s.as ?? 'number' : g }
/** What a gap takes. In an if, it's whatever the if gives. */
export const takes = (s: Step, gap: string): GapType['type'] => { const t = gapOf(s, gap).type; return t === 'same' ? s.as ?? 'number' : t }
export const fits = (what: Holds, into: GapType['type']) => into === 'any' || into === what
export const named = (m: Pick<Memory, 'part' | 'of' | 'label'>) => (m.part === 'game' ? m.label : `${m.of}’s ${m.label}`)
export const keyOf = (v: Pick<Variable, 'of' | 'id'>) => `${v.of}.${v.id}`
/** A value for reading. */
export const tidy = (v: unknown) => (typeof v === 'number' ? String(Math.round(v * 100) / 100) : v === true ? 'yes' : v === false ? 'no' : v === '' ? '(empty)' : v == null ? '–' : `“${v}”`)

const needs = (steps: Step[] | undefined) => (steps ?? []).flatMap((s) => Object.entries(s.in).flatMap(([k, g]) => (typeof g === 'object' ? ('var' in g ? [g.var] : []) : takes(s, k) === 'each' ? [String(g)] : [])))
/** Whether working one out would need the other. */
export function leads(from: string, to: string, all: Memory[]): boolean {
  const seen = new Set<string>()
  const go = (key: string): boolean => key === to || (!seen.has(key) && (seen.add(key), needs(all.find((m) => m.key === key)?.steps).some(go)))
  return go(from)
}

/** An id for a new one: its name in the code. */
export function newId(name: string, all: Memory[], play: Play): string {
  const taken = new Set([...all.map((m) => m.name), ...play.variables.map((v) => v.id), 'constructor', ...Object.getOwnPropertyNames(Object.prototype)])
  const words = name.normalize('NFD').replace(/[^\x20-\x7e]+/g, '').replace(/[^A-Za-z0-9]+/g, ' ').trim().split(' ').filter(Boolean)
  let id = words.map((w, i) => (i ? w[0].toUpperCase() : w[0].toLowerCase()) + w.slice(1)).join('').slice(0, 20)
  if (!/^[a-z]/.test(id)) id = `my${id}`.slice(0, 20)
  for (let n = 1; ; n++) if (!taken.has(n > 1 ? `${id}${n}` : id)) return n > 1 ? `${id}${n}` : id
}

/** A new step. It starts with what the last one gave, if that fits. */
export function newStep(op: string, before: Step[], as: Holds, parts: { key: string }[], all: Memory[]): Step {
  const t = by.get(op)!
  const s: Step = { id: `s${Math.max(0, ...before.map((b) => Number(b.id.slice(1)) || 0)) + 1}`, op, in: {}, ...(t.gives === 'same' && { as }) }
  let last = before.at(-1)
  for (const k of Object.keys(t.in ?? {})) {
    if (last && fits(gives(last), takes(s, k))) { s.in[k] = { step: last.id }; last = undefined } else s.in[k] = plain(s, k, parts, all)
  }
  return s
}
/** What a gap has in it before anybody fills it. */
export function plain(s: Step, gap: string, parts: { key: string }[], all: Memory[]): Gap {
  const t = gapOf(s, gap)
  const type = takes(s, gap)
  if (type === 'thing') return parts[0]?.key ?? ''
  if (type === 'each') return each(all)[0]?.key ?? ''
  return t.start ?? blank(type as Holds) ?? ''
}
/** The numbers that every one of a thing has. */
export const each = (all: Memory[]) => all.filter((m) => m.part !== 'game' && m.type === 'number')

/** What's wrong with one, in words for the child, or nothing. */
export function problem(v: Variable, all: Memory[], parts: { key: string }[]): string {
  const name = v.name.trim()
  if (!name) return 'Give it a name.'
  if (all.some((m) => m.key !== keyOf(v) && m.part === v.of && m.label.trim().toLowerCase() === name.toLowerCase())) return `There’s already one called ${name}.`
  if (v.of !== 'game' && !parts.some((p) => p.key === v.of)) return 'Choose what it belongs to.'
  if (!v.steps) return ''
  if (!v.steps.length) return 'Add a step, so there’s something to work out.'
  for (const [i, s] of v.steps.entries()) for (const [k, g] of Object.entries(s.in)) {
    const gone = `Step ${i + 1} has something missing. Fill it in.`
    const type = takes(s, k)
    if (type === 'thing' && !parts.some((p) => p.key === g)) return gone
    const m = type === 'each' ? all.find((m) => m.key === g) : typeof g === 'object' && 'var' in g ? all.find((m) => m.key === g.var) : null
    if (m === undefined || (m && type === 'each' && m.type !== 'number') || (m && type !== 'each' && !fits(m.type, type))) return gone
    if (m && leads(m.key, keyOf(v), all)) return `Step ${i + 1} goes round in a circle: ${named(m)} needs ${name}.`
  }
  const end = gives(v.steps.at(-1)!)
  return end === v.type ? '' : `The last step gives ${HOLDS[end].name.toLowerCase()}, but this is a ${HOLDS[v.type].name.toLowerCase()} variable.`
}

/** Where one is used: how many blocks, how many of those change it, and which other variables. */
export function usesOf(m: Pick<Memory, 'key' | 'part' | 'name' | 'mine'>, play: Play, tools: Tool[], all: Memory[]) {
  const read = `${m.part === 'game' ? 'g' : 'v'}.${m.name}`
  let blocks = 0
  let changes = 0
  for (const b of play.board.flatMap((s) => [...every(s.blocks)])) {
    const mine = tools.find((t) => t.op === b.op)?.remembers.some((r) => r.name === m.name && (r.of === 'game' ? 'game' : b.with?.[r.of]) === m.part)
    if (b.with?.var === m.key || mine) changes++
    if ((b.op === read && (m.part === 'game' || m.mine || b.with?.who === m.part)) || b.with?.var === m.key || mine) blocks++
  }
  return { blocks, changes, others: all.filter((o) => o.key !== m.key && needs(o.steps).includes(m.key)) }
}
