// The child's blocks as JavaScript, to look at. Nothing runs this.
import { every } from './every'
import type { Block, Named, Note, Part, Play, Tool, Value } from './types'

const camel = (s: string) => {
  const w = s.normalize('NFD').replace(/[^\p{L}\p{N}]+/gu, ' ').trim().split(' ').filter(Boolean)
  const out = w.map((x, i) => (i ? x[0].toUpperCase() + x.slice(1) : x[0].toLowerCase() + x.slice(1))).join('')
  return /^\p{L}/u.test(out) ? out : `my${out}`
}
const text = (v: unknown) => `'${String(v ?? '').replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`

export function asCode(play: Play, tools: Tool[], notes: Note[], parts: Part[]): string {
  const trick = (v: unknown) => camel(play.tricks.find((n: Named) => n.id === v)?.name ?? 'gone')
  const part = (v: unknown) => (v === '*' ? 'anything' : camel(parts.find((p) => p.key === v)?.name ?? 'gone'))
  const note = (b: Block) => notes.find((n) => n.check === (b.op === 'check') && n.text.trim() === String(b.with?.text ?? '').trim())
  /** A block that isn't logic, as a call. */
  const call = (b: Block): string => {
    const w = b.with ?? {}
    const tool = tools.find((t) => t.op === b.op)
    if (tool) return `${NAMES.get(tool.op)}(${tool.slots.map((s) => (s.takes === 'thing' ? part(w[s.name]) : s.takes === 'number' ? number(w[s.name]) : text(w[s.name]))).join(', ')})`
    const [key, id] = b.op.split('.')
    if (key === 'g') return `game.${id}`
    if (key === 'v') return `${part(w.who)}.${id}`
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
      case 'say': return put(`${part(w.who)}.say(${text(w.text)})`)
      case 'show': return put(`show(${text(w.text)})`)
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
  if (!theirs.length) return '// Nothing here yet.\n'
  return [...theirs, ...(inside.length ? ['// What’s inside the blocks you used:\n', ...inside] : [])].join('\n')
}
