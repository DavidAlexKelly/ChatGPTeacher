// The child's blocks as JavaScript, to look at. Nothing runs this.
import { every } from './every'
import type { Block, Gap, Named, Note, Part, Play, Step, Tool, Value, Variable } from './types'
import { LETTERS } from './variables'

const camel = (s: string) => {
  const w = s.normalize('NFD').replace(/[^\p{L}\p{N}]+/gu, ' ').trim().split(' ').filter(Boolean)
  const out = w.map((x, i) => (i ? x[0].toUpperCase() + x.slice(1) : x[0].toLowerCase() + x.slice(1))).join('')
  return /^\p{L}/u.test(out) ? out : `my${out}`
}
const text = (v: unknown) => `'${String(v ?? '').replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`

const SIGNS: Record<string, string> = { '=': '===', '≠': '!==', '≤': '<=', '≥': '>=' }
const ASKS = new Set(['touching', 'near', 'down', 'compare', 'same', 'truth', 'both', 'either', 'not', 'chance', 'check'])

export function asCode(play: Play, tools: Tool[], notes: Note[], parts: Part[]): string {
  const trick = (v: unknown) => camel(play.tricks.find((n: Named) => n.id === v)?.name ?? 'gone')
  const part = (v: unknown) => (v === '*' ? 'anything' : camel(parts.find((p) => p.key === v)?.name ?? 'gone'))
  const note = (b: Block) => notes.find((n) => n.check === (b.op === 'check') && n.text.trim() === String(b.with?.text ?? '').trim())
  const mine = (of: string, id: string) => play.variables.find((v) => v.id === id && v.of === of)
  /** A variable, by whose it is. One that's worked out is a function. */
  const variable = (of: string, id: string) => {
    const v = mine(of, id)
    const who = of === 'game' ? 'game' : part(of)
    return v?.steps ? `${v.id}(${of === 'game' ? '' : who})` : `${who}.${id}`
  }
  const keyed = (key: unknown) => { const [of, id] = String(key ?? '').split('.'); return id ? variable(of, id) : 'gone' }
  /** A block that isn't logic, as a call. */
  const call = (b: Block): string => {
    const w = b.with ?? {}
    const tool = tools.find((t) => t.op === b.op)
    if (tool) return `${NAMES.get(tool.op)}(${tool.slots.map((s) => (s.takes === 'thing' ? part(w[s.name]) : s.takes === 'number' ? number(w[s.name]) : text(w[s.name]))).join(', ')})`
    const [key, id] = b.op.split('.')
    if (key === 'g') return variable('game', id)
    if (key === 'v') return variable(String(w.who), id)
    return id ? `${part(key)}.${id}(${Object.values(w).map((v) => (typeof v === 'string' ? text(v) : number(v))).join(', ')})` : 'false'
  }
  // Two blocks may have the same name inside.
  const NAMES = new Map<string, string>()
  const ids = tools as unknown as { op: string; says: string }[]
  for (const t of ids) {
    const name = camel(t.says.replace(/\[\w+\]/g, ' '))
    NAMES.set(t.op, [...NAMES.values()].includes(name) ? `${name}${t.op.slice(1)}` : name)
  }
  const number = (v: Value | undefined, deep = false): string => {
    if (typeof v !== 'object') return String(v ?? 0)
    const w = v.with ?? {}
    if (v.op === 'sum') return `${deep ? '(' : ''}${number(w.a, true)} ${w.sign} ${number(w.b, true)}${deep ? ')' : ''}`
    if (v.op === 'random') return `random(${number(w.a)}, ${number(w.b)})`
    return v.op === 'timer' ? 'seconds' : call(v)
  }
  /** Something that can be of any type. */
  const any = (v: Value | undefined): string => {
    if (typeof v !== 'object') return text(v)
    if (v.op === 'join') return `${any(v.with?.a)} + ${any(v.with?.b)}`
    return ASKS.has(v.op) ? ask(v, true) : number(v, true)
  }
  const ask = (v: Value | undefined, deep = false): string => {
    if (typeof v !== 'object') return 'false'
    const w = v.with ?? {}
    const wrap = (s: string) => (deep ? `(${s})` : s)
    switch (v.op) {
      case 'touching': return `${part(w.a)}.touching(${part(w.b)})`
      case 'near': return `${part(w.a)}.isNear(${part(w.b)}, ${number(w.steps)})`
      case 'down': return `isHeld(${text(w.key)})`
      case 'both': return wrap(`${ask(w.a, true)} && ${ask(w.b, true)}`)
      case 'either': return wrap(`${ask(w.a, true)} || ${ask(w.b, true)}`)
      case 'not': return `!${ask(w.a, true)}`
      case 'chance': return wrap(`random(0, 100) < ${number(w.percent)}`)
      case 'compare': return wrap(`${number(w.a, true)} ${w.sign === '=' ? '===' : w.sign} ${number(w.b, true)}`)
      case 'same': return wrap(`${any(w.a)} === ${any(w.b)}`)
      case 'truth': return String(w.is === 'yes')
      case 'check': return `/* ${String(w.text ?? '').replace(/\*\//g, '')} */ check()`
      default: return call(v)
    }
  }
  const lines = (blocks: Block[] | undefined, gap: string): string => (blocks ?? []).map((b) => {
    const w = b.with ?? {}
    const inside = `{\n${lines(b.sub?.do, `${gap}  `)}${gap}}`
    const put = (s: string) => `${gap}${s}\n`
    switch (b.op) {
      case 'if': return put(`if (${ask(w.test)}) ${inside}`)
      case 'elseif': return put(`else if (${ask(w.test)}) ${inside}`)
      case 'else': return put(`else ${inside}`)
      case 'repeat': return put(`for (let i = 0; i < ${number(w.times)}; i++) ${inside}`)
      case 'until': return put(`while (!${ask(w.test, true)}) ${inside}`)
      case 'while': return put(`while (${ask(w.test)}) ${inside}`)
      case 'foreach': return put(`for (const ${part(w.part)} of all(${text(parts.find((p) => p.key === w.part)?.name)})) ${inside}`)
      case 'wait': return put(`await wait(${number(w.seconds)})`)
      case 'do': return put(`await ${trick(w.trick)}()`)
      case 'say': return put(`${part(w.who)}.say(${any(w.text)})`)
      case 'show': return put(`show(${any(w.text)})`)
      case 'set': return put(`${keyed(w.var)} = ${number(w.to)}`)
      case 'setwords': return put(`${keyed(w.var)} = ${any(w.to)}`)
      case 'setask': return put(`${keyed(w.var)} = ${ask(w.to)}`)
      case 'change': return put(`${keyed(w.var)} += ${number(w.by)}`)
      case 'sound': return put(`playSound(${text(w.sound)})`)
      case 'win': return put('win()')
      case 'lose': return put('lose()')
      case 'effect': return put(`// ${note(b)?.clear || w.text}`) + (note(b)?.code.trim().split('\n').map((l) => put(l)).join('') ?? '')
      default: return put(call(b))
    }
  }).join('')
  const HATS: Record<string, (w: Record<string, Value>) => string> = {
    start: () => 'whenGameStarts(', always: () => 'allTheTime(',
    hit: (w) => `whenTouching(${part(w.a)}, ${part(w.b)}, `, apart: (w) => `whenApart(${part(w.a)}, ${part(w.b)}, `,
    key: (w) => `whenPressed(${text(w.key)}, `, hold: (w) => `whileHeld(${text(w.key)}, `, letgo: (w) => `whenLetGo(${text(w.key)}, `,
    tapped: (w) => `whenTapped(${part(w.part)}, `, made: (w) => `whenNew(${part(w.part)}, `,
    every: (w) => `everySeconds(${number(w.seconds)}, `, whenever: (w) => `whenever(() => ${ask(w.test)}, `,
  }
  const used = new Set(play.board.flatMap((s) => [...every(s.blocks)]).map((b) => b.op))
  const inside = tools.filter((t) => used.has(t.op)).map((t) => `function ${NAMES.get(t.op)}(${t.slots.map((s) => s.name).join(', ')}) {\n${t.code.trim().replace(/^/gm, '  ')}\n}\n`)
  const theirs = play.board.map(({ blocks }) => {
    const [hat] = blocks
    if (!hat) return ''
    if (hat.op === 'trick') return `async function ${trick(hat.with?.trick)}() {\n${lines(hat.sub?.do, '  ')}}\n`
    const head = HATS[hat.op]
    if (head) return `${head(hat.with ?? {})}async () => {\n${lines(hat.sub?.do, '  ')}})\n`
    // An if by itself keeps checking.
    return hat.op === 'if' ? lines(blocks, '') : ''
  }).filter(Boolean)
  const lit = (v: unknown) => (typeof v === 'string' ? text(v) : String(v))
  const starts = play.variables.filter((v) => !v.steps).map((v) => (v.of === 'game' ? `game.${v.id} = ${lit(v.start)}` : `whenNew(${part(v.of)}, () => { ${part(v.of)}.${v.id} = ${lit(v.start)} })`))
  const worked = play.variables.filter((v) => v.steps).map((v) => workedOut(v))
  function workedOut(v: Variable) {
    const steps = v.steps!
    const name = (id: string) => `step${steps.findIndex((s) => s.id === id) + 1}`
    const gap = (g: Gap | undefined) => (typeof g === 'object' ? ('step' in g ? name(g.step) : keyed(g.var)) : lit(g ?? 0))
    const sum = (s: Step): string => {
      const [a, b] = [gap(s.in.a), gap(s.in.b)]
      const every = () => { const [of, id] = String(s.in.each ?? '').split('.'); return `all(${text(parts.find((p) => p.key === of)?.name)}).map((${part(of)}) => ${variable(of, id)})` }
      const given = LETTERS.filter((k) => k in s.in).map((k) => gap(s.in[k]))
      const thing = parts.find((p) => p.key === s.in.thing)
      const places = s.in.places && s.in.places !== 0 ? gap(s.in.places) : ''
      switch (s.op) {
        case 'add': return given.join(' + ')
        case 'absolute': return `Math.abs(${a})`
        case 'negate': return `-(${a})`
        case 'matches': return ({ not: `${a} !== ${b}`, has: `${a}.includes(${b})`, hasnt: `!${a}.includes(${b})`, starts: `${a}.startsWith(${b})`, ends: `${a}.endsWith(${b})` } as Record<string, string>)[String(s.in.how)] ?? `${a} === ${b}`
        case 'tonumber': return `Number(${a})`
        case 'some': return `all(${text(thing?.name)}).length > 0`
        case 'none': return `all(${text(thing?.name)}).length === 0`
        case 'property': return `${part(s.in.thing)}.${s.in.what}`
        case 'average': return `average(${every()})`
        case 'subtract': return `${a} - ${b}`
        case 'multiply': return given.join(' * ')
        case 'divide': return `${a} / ${b}`
        case 'round': return `Math.${s.in.way === 'up' ? 'ceil' : s.in.way === 'down' ? 'floor' : 'round'}(${places ? `${a} * 10 ** ${places}) / 10 ** ${places}` : `${a})`}`
        case 'smallest': return `Math.min(${given.join(', ')})`
        case 'largest': return `Math.max(${given.join(', ')})`
        case 'keep': return `Math.min(${gap(s.in.high)}, Math.max(${gap(s.in.low)}, ${a}))`
        case 'if': return `${gap(s.in.test)} ? ${gap(s.in.then)} : ${gap(s.in.else)}`
        case 'compare': return `${a} ${SIGNS[String(s.in.sign)] ?? s.in.sign} ${b}`
        case 'same': return `${a} === ${b}`
        case 'both': return given.join(' && ')
        case 'either': return given.join(' || ')
        case 'not': return `!${a}`
        case 'join': return `\`${LETTERS.filter((k) => k in s.in).map((k) => s.in[k]).map((g) => (typeof g === 'object' ? `\${${gap(g)}}` : String(g ?? '').replace(/[`\\$]/g, '\\$&'))).join('')}\``
        case 'count': return `all(${text(parts.find((p) => p.key === s.in.thing)?.name)}).length`
        case 'total': return `sum(${every()})`
        case 'highest': return `Math.max(...${every()})`
        case 'lowest': return `Math.min(...${every()})`
        default: return 'seconds'
      }
    }
    return `function ${v.id}(${v.of === 'game' ? '' : part(v.of)}) {\n${steps.map((s, i) => (i === steps.length - 1 ? `  return ${sum(s)}\n` : `  const step${i + 1} = ${sum(s)}\n`)).join('')}}\n`
  }
  if (starts.length) theirs.unshift(`${starts.join('\n')}\n`)
  theirs.push(...worked)
  if (!theirs.length) return '// Nothing here yet.\n'
  return [...theirs, ...(inside.length ? ['// What’s inside the blocks you used:\n', ...inside] : [])].join('\n')
}
