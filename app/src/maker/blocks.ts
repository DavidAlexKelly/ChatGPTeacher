// Turns our blocks into Blockly's and back. Nothing else in the app knows what
// Blockly's look like, and what gets saved is only ever ours.
import * as Blockly from 'blockly/core'
import * as words from 'blockly/msg/en'
import list from './blocks.json'
import type { About, Block, Feature, Holds, Named, Stack, Tool, Value } from './types'

// Blocks jump together from further away, which small hands need.
Blockly.config.snapRadius = 36
Blockly.config.connectingSnapRadius = 36
Blockly.setLocale(words as unknown as Record<string, string>)

interface Slot { type: 'ask' | 'number' | 'key' | 'part' | 'trick' | 'pick' | 'any' | 'var'; /** For a variable, what it holds. For a thing, the only one it can be. */ of?: string; start?: string | number; second?: boolean; any?: boolean; options?: [string, string][] }
interface Ours { op: string; drawer: string; kind: 'hat' | 'do' | Holds; says: string; in?: Record<string, Slot>; sub?: string[]; text?: boolean; offer?: string[]; tip: string }
const OURS = list as unknown as Ours[]
const known = new Map<string, Ours>(OURS.map((o) => [o.op, o]))

export const HATS = new Set(OURS.filter((o) => o.kind === 'hat').map((o) => o.op))

/** A variable, as blocks know it. A `fixed` one is worked out, so blocks can't change it. */
export interface Var { key: string; part: string; name: string; label: string; text: string; type: Holds; fixed: boolean; mine: boolean }
/** What the menus on blocks offer. Set before blocks are shown. */
export interface Around { parts: { key: string; name: string; about: About | null }[]; tricks: Named[]; tools: Tool[]; vars: Var[]; /** The last feature they asked for. */ news: Feature | null }
let around: Around = { parts: [], tricks: [], tools: [], vars: [], news: null }

const DRAWERS: Record<string, string> = { When: '#8f6400', If: '#1f6fb2', Actions: '#0f6b57', Variables: '#5a4fbf', Repeat: '#a34a00', 'My blocks': '#c2255c' }
const KEYS: [string, string][] = [
  ['space', 'space'], ['↑', 'up'], ['↓', 'down'], ['←', 'left'], ['→', 'right'], ['enter', 'enter'],
  ...[...'abcdefghijklmnopqrstuvwxyz0123456789'].map((k): [string, string] => [k.toUpperCase(), k]),
]
const GONE = '(gone)'
/** Menu choices that no longer exist but are still on somebody's block. */
const gone = new Set<string>()

type Menu = [string, string][]
const menu = (slot: Slot): Menu | (() => Menu) => {
  const of = (get: () => Menu, none: string) => () => {
    const all = get()
    const missing: Menu = [...gone].filter((v) => !all.some((a) => a[1] === v)).map((v) => [GONE, v])
    return all.length || missing.length ? [...all, ...missing] : ([[none, '']] as Menu)
  }
  if (slot.type === 'key') return KEYS
  // Ours say what's kept, then what's shown. Blockly wants them the other way round.
  if (slot.type === 'pick') return slot.options!.map(([kept, shown]) => [shown, kept])
  if (slot.type === 'var') return of(() => around.vars.filter((v) => v.type === slot.of && !v.fixed).map((v) => [v.text, v.key]), '?')
  if (slot.type === 'part') return of(() => [...around.parts.filter((p) => !slot.of || p.key === slot.of).map((p): [string, string] => [p.name, p.key]), ...(slot.any ? [['anything', '*'] as [string, string]] : [])], '?')
  return of(() => around.tricks.map((v) => [v.name, v.id]), '?')
}
const isMenu = (s: Slot) => ['key', 'part', 'trick', 'pick', 'var'].includes(s.type)

function define(o: Ours) {
  const json: Record<string, unknown> = { type: o.op, colour: DRAWERS[o.drawer] ?? '#5b7069', tooltip: o.tip, inputsInline: true }
  const args: object[] = []
  if (o.text) args.push({ type: 'field_label_serializable', name: 'text', text: '' })
  json.message0 = o.text ? '✎ %1' : o.says.replace(/%/g, '%%').replace(/\[(\w+)\]/g, (_, name: string) => {
    const s = o.in?.[name]
    args.push(!s ? { type: 'field_label', text: '?' } : isMenu(s) ? { type: 'field_dropdown', name, options: menu(s) } : { type: 'input_value', name, ...(s.type !== 'any' && { check: s.type }) })
    return `%${args.length}`
  })
  json.args0 = args
  let row = 0
  for (const [i, s] of (o.sub ?? []).entries()) {
    if (i) json[`message${++row}`] = s
    json[`message${++row}`] = '%1'
    json[`args${row}`] = [{ type: 'input_statement', name: `sub_${s}` }]
  }
  if (o.kind === 'do') json.previousStatement = json.nextStatement = null
  else if (o.kind !== 'hat') json.output = o.kind
  Blockly.Blocks[o.op] = { init(this: Blockly.Block) { this.jsonInit(json) } }
}
Blockly.Blocks.lit_number = { init(this: Blockly.Block) { this.jsonInit({ type: 'lit_number', message0: '%1', args0: [{ type: 'field_number', name: 'V', value: 0 }], output: 'number', colour: '#5b7069' }) } }
Blockly.Blocks.lit_words = { init(this: Blockly.Block) { this.jsonInit({ type: 'lit_words', message0: '%1', args0: [{ type: 'field_input', name: 'V', text: '' }], output: 'words', colour: '#5b7069' }) } }
OURS.forEach(define)

/** The blocks that depend on the game: those the AI made, parts' own moves, and what the game remembers. */
function own(next: Around): Ours[] {
  const drawer = { do: 'Actions', ask: 'If', number: 'Variables' }
  const plain = (s: string) => s.replace(/[[\]]/g, '')
  const key = (name: string) => next.parts.find((p) => p.name.toLowerCase() === name.toLowerCase())?.key
  const tools = next.tools.map((t): Ours => {
    let things = 0
    return {
      op: t.op, drawer: drawer[t.kind], kind: t.kind, says: t.says, tip: t.again ? `${t.tip} Use it where things happen again and again.` : t.tip,
      in: Object.fromEntries(t.slots.map((s): [string, Slot] => [s.name,
        s.takes === 'thing' ? { type: 'part', start: key(s.start), second: things++ > 0 } : s.takes === 'number' ? { type: 'number', start: Number(s.start) } : { type: 'pick', options: s.options.map((o) => [o, o]), start: s.start }])),
    }
  })
  const moves = next.parts.flatMap((p) => (p.about?.blocks ?? []).map((b): Ours => ({
    op: `${p.key}.${b.id}`, drawer: drawer[b.kind], kind: b.kind, says: `${plain(p.name)}: ${b.says}`, tip: b.tip,
    in: Object.fromEntries((b.inputs ?? []).map((i): [string, Slot] => [i.name, i.options?.length ? { type: 'pick', options: i.options.map((o) => [o, o]), start: i.start } : { type: 'number', start: Number(i.start) }])),
  })))
  const reads = new Map<string, Ours>()
  const tip = 'What it is right now. '
  const fits = { number: 'It fits in any gap for a number.', words: 'It fits where you can write something.', ask: 'It fits after an if, or in any check.' }
  for (const v of next.vars.filter((v) => v.mine)) {
    // One that blocks the AI made use too can belong to anything.
    const shared = v.part !== 'game' && next.tools.some((t) => t.remembers.some((m) => m.of !== 'game' && m.name === v.name))
    const op = `${v.part === 'game' ? 'g' : 'v'}.${v.name}`
    reads.set(op, { op, drawer: 'Variables', kind: v.type, says: v.part === 'game' ? plain(v.label) : `${plain(v.label)} of [who]`, in: v.part === 'game' ? {} : { who: { type: 'part', start: v.part, ...(!shared && { of: v.part }) } }, tip: `${v.fixed ? 'Worked out by your steps. ' : tip}${fits[v.type]}` })
  }
  for (const m of next.tools.flatMap((t) => t.remembers)) {
    const op = `${m.of === 'game' ? 'g' : 'v'}.${m.name}`
    if (!reads.has(op)) reads.set(op, { op, drawer: 'Variables', kind: 'number', says: m.of === 'game' ? plain(m.label) : `${plain(m.label)} of [who]`, in: m.of === 'game' ? {} : { who: { type: 'part' } }, tip: `${tip}${fits.number}` })
  }
  return [...tools, ...moves, ...reads.values()]
}

/** Tells the blocks what's in the game now. Returns their drawers. */
export function setAround(next: Around): Blockly.utils.toolbox.ToolboxInfo {
  around = next
  const more = own(next)
  for (const o of more) { known.set(o.op, o); define(o) }
  const button = (text: string, callbackkey: string) => ({ kind: 'button', text, callbackkey })
  const block = (o: Ours, ask?: string) => ({ kind: 'block', ...fresh(o, ask) })
  const drawers: object[] = Object.entries(DRAWERS).map(([name, colour]) => {
    const mine = name === 'My blocks'
    const top = mine ? [button('+ Make a block', 'tricks'), ...(next.tricks.length ? [button('Rename or remove…', 'tricks')] : [])] : name === 'Actions' ? [button('+ Describe a feature', 'feature')] : name === 'Variables' ? [button('+ Make a variable', 'variable'), ...(next.vars.length ? [button('See all variables…', 'variables')] : [])] : []
    const fixed = mine && !next.tricks.length ? [] : OURS.filter((o) => o.drawer === name)
    if (name === 'Variables') {
      const isRead = (o: Ours) => /^[gv]\./.test(o.op)
      const own = more.filter((o) => o.drawer === name)
      const change = fixed.filter((o) => o.in?.var && next.vars.some((v) => v.type === o.in!.var.of && !v.fixed))
      const sums = [...fixed.filter((o) => !o.in?.var), ...own.filter((o) => !isRead(o))]
      return { kind: 'category', name, colour, contents: [...top, ...[...own.filter(isRead), ...change].map((o) => block(o)), { kind: 'label', text: 'Maths and more' }, ...sums.map((o) => block(o))] }
    }
    // Older games have one the AI's way too. It works where it's used, but one is enough to offer.
    const twice = new Set(next.tools.filter((t) => t.code.trim() === 'game.sound(sound)').map((t) => t.op))
    const all = name === 'Actions' ? [...more.filter((o) => o.drawer === name && !twice.has(o.op)), ...fixed] : [...fixed, ...more.filter((o) => o.drawer === name)]
    return { kind: 'category', name, colour, contents: [...top, ...all.flatMap((o) => (o.offer ?? [undefined]).map((ask) => block(o, ask)))] }
  })
  // What they last asked for has a drawer of its own, with anything they had already that suits it.
  const { news } = next
  const ops = news ? [...next.tools.filter((t) => t.ask === news.id).map((t) => t.op), ...news.already] : []
  const last = ops.flatMap((op) => known.get(op) && more.some((o) => o.op === op) ? [known.get(op)!] : [])
  if (last.length) drawers.unshift({ kind: 'category', name: 'New', colour: '#ffb300', contents: last.map((o) => block(o)) })
  return { kind: 'categoryToolbox', contents: drawers } as unknown as Blockly.utils.toolbox.ToolboxInfo
}

type State = Blockly.serialization.blocks.State
const shadow = (s: Slot, v?: Value): State => s.type === 'any' ? { type: 'lit_words', fields: { V: String((typeof v === 'object' ? s.start : v ?? s.start) ?? '') } } : ({ type: 'lit_number', fields: { V: Number(typeof v === 'object' ? s.start ?? 0 : v ?? s.start ?? 0) || 0 } })

/** A new block, as it lies in its drawer. */
function fresh(o: Ours, ask?: string): State {
  const s: State = { type: o.op, inputs: {}, fields: {} }
  const things = around.parts.filter((p) => !p.about?.ground)
  const [one, two] = things.length > 1 ? things : around.parts
  for (const [k, slot] of Object.entries(o.in ?? {})) {
    if (slot.type === 'part') { const p = slot.start ?? (slot.second ? two ?? one : one)?.key; if (p) s.fields![k] = p }
    else if (isMenu(slot)) { if (slot.start !== undefined) s.fields![k] = slot.start }
    else if (slot.type === 'number' || slot.type === 'any') s.inputs![k] = { shadow: shadow(slot) }
    else if (ask ?? slot.start) s.inputs![k] = { block: fresh(known.get(ask ?? String(slot.start))!) } as never
  }
  return s
}

function toState(b: Block, rest: Block[] = []): State {
  const o = known.get(b.op)
  const s: State = { type: b.op, id: b.id, fields: {}, inputs: {} }
  if (o?.text) s.fields!.text = String(b.with?.text ?? '')
  for (const [k, slot] of Object.entries(o?.in ?? {})) {
    const v = b.with?.[k]
    if (isMenu(slot)) {
      if (v === undefined || typeof v === 'object') continue
      const all = menu(slot)
      if (typeof all === 'function' && v !== '' && !all().some((a) => a[1] === v)) gone.add(String(v))
      s.fields![k] = v
    } else {
      const into: { shadow?: State; block?: State } = slot.type === 'ask' ? {} : { shadow: shadow(slot, v) }
      if (typeof v === 'object' && known.has(v.op) && (slot.type === 'any' || known.get(v.op)!.kind === slot.type)) into.block = toState(v)
      if (into.shadow || into.block) s.inputs![k] = into as never
    }
  }
  for (const [name, blocks] of Object.entries(b.sub ?? {})) {
    const all = blocks.filter((x) => known.has(x.op))
    if (all.length) s.inputs![`sub_${name}`] = { block: toState(all[0], all.slice(1)) } as never
  }
  if (rest.length) s.next = { block: toState(rest[0], rest.slice(1)) } as never
  return s
}

function fromState(s: State): Block {
  const o = known.get(s.type)
  const b: Block = { id: s.id!, op: s.type }
  const w: Record<string, Value> = {}
  const sub: Record<string, Block[]> = {}
  if (o?.text) w.text = String(s.fields?.text ?? '')
  for (const [k, slot] of Object.entries(o?.in ?? {})) {
    if (isMenu(slot)) { w[k] = String(s.fields?.[k] ?? ''); continue }
    const at = s.inputs?.[k] as { block?: State; shadow?: State } | undefined
    if (at?.block) w[k] = fromState(at.block)
    else if (at?.shadow) {
      w[k] = slot.type === 'any' ? String(at.shadow.fields?.V ?? '') : Number(at.shadow.fields?.V) || 0
    }
  }
  for (const name of o?.sub ?? []) sub[name] = chain((s.inputs?.[`sub_${name}`] as { block?: State } | undefined)?.block)
  if (Object.keys(w).length) b.with = w
  if (o?.sub) b.sub = sub
  return b
}
function chain(s?: State): Block[] {
  const out: Block[] = []
  for (let at = s; at; at = (at.next as { block?: State } | undefined)?.block) out.push(fromState(at))
  return out
}

export function show(ws: Blockly.WorkspaceSvg, stacks: Stack[]) {
  gone.clear()
  Blockly.Events.disable()
  try {
    ws.clear()
    for (const s of stacks) {
      const all = s.blocks.filter((b) => known.has(b.op))
      if (all.length) Blockly.serialization.blocks.append({ ...toState(all[0], all.slice(1)), x: s.x, y: s.y }, ws)
    }
  } finally {
    Blockly.Events.enable()
  }
  ws.clearUndo()
}

/** Everything on the workspace. */
export const take = (ws: Blockly.WorkspaceSvg): Stack[] => ws.getTopBlocks(true).filter((b) => !b.isInsertionMarker() && !b.type.startsWith('lit_')).map((b) => {
  const { x, y } = b.getRelativeToSurfaceXY()
  return { x: Math.round(x), y: Math.round(y), blocks: chain(Blockly.serialization.blocks.save(b) as State) }
})

export const theme = Blockly.Theme.defineTheme('maker', {
  name: 'maker', base: Blockly.Themes.Zelos, startHats: true,
  fontStyle: { family: "ui-rounded, 'SF Pro Rounded', 'Segoe UI', Roboto, sans-serif", weight: '600', size: 12 },
  componentStyles: { workspaceBackgroundColour: '#ffffff', toolboxBackgroundColour: '#ffffff', toolboxForegroundColour: '#17302b', flyoutBackgroundColour: '#f1f5f0', flyoutOpacity: 1, scrollbarColour: '#c7d3c6', insertionMarkerColour: '#17302b', insertionMarkerOpacity: 0.25 },
})
