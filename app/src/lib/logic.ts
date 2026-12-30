// Reads the lines of a project a child has learned about, and turns them into
// plain logic with parts they can change. The code itself is never rewritten:
// a change swaps one small piece for another of the same kind.
import { parse } from 'acorn'
import type { Tweak } from './types'

type Node = { type: string; start: number; end: number; [k: string]: any }
type Spot = { start: number; end: number; old: string }
export type Part =
  | { t: 'word'; text: string } | { t: 'name'; text: string } | { t: 'code'; text: string }
  | ({ t: 'number' } & Spot) | ({ t: 'text' } & Spot) | ({ t: 'colour' } & Spot)
  | ({ t: 'pick'; options: [value: string, label: string][] } & Spot)
export interface Row { parts: Part[]; note: string; lines: number[]; inside: { label: string; rows: Row[]; more: boolean }[] }
export interface Logic { groups: { where: string; rows: Row[] }[]; more: Row[]; loose: number[] }

const COMPARE: [string, string][] = [['===', 'is exactly'], ['!==', "isn't"], ['>', 'is more than'], ['>=', 'is at least'], ['<', 'is less than'], ['<=', 'is at most']]
const LOOSE: [string, string][] = COMPARE.map(([v, l]) => [v === '===' ? '==' : v === '!==' ? '!=' : v, l])
const SUMS: [string, string][] = [['+', 'plus'], ['-', 'minus'], ['*', 'times'], ['/', 'divided by']]
const STEPS: [string, string][] = [['+=', 'goes up by'], ['-=', 'goes down by'], ['*=', 'is multiplied by'], ['/=', 'is divided by']]
const JOINS: [string, string][] = [['&&', 'and'], ['||', 'or']]
const TRUTH: [string, string][] = [['true', 'yes (true)'], ['false', 'no (false)']]

/** bashPower and BASH_POWER both become "bash power". */
export const plain = (name: string) => name.replace(/([a-z\d])([A-Z])/g, '$1 $2').replace(/[_$]+/g, ' ').trim().toLowerCase()
const word = (text: string): Part => ({ t: 'word', text })
const name = (text: string): Part => ({ t: 'name', text: plain(text) })
const isNode = (v: unknown): v is Node => !!v && typeof (v as Node).type === 'string'
const children = (n: Node): Node[] => Object.values(n).flatMap((v) => (Array.isArray(v) ? v : [v])).filter(isNode).sort((a, b) => a.start - b.start)
const isFn = (n?: Node | null) => !!n && /Function/.test(n.type)
const holdsFn = (n: Node): boolean => isFn(n) || children(n).some(holdsFn)
/** `show()`, with nothing to pass in. */
const action = (n?: Node | null): Node | null => (n?.type === 'ExpressionStatement' && n.expression.type === 'CallExpression' && n.expression.callee.type === 'Identifier' && !n.expression.arguments.length ? n.expression.callee : null)

/** The file with the child's changes in it. The server does the same, after checking them. */
export function applied(html: string, tweaks: Tweak[]): string {
  let out = html
  for (const t of [...tweaks].sort((a, b) => b.start - a.start)) out = out.slice(0, t.start) + t.new + out.slice(t.end)
  return out
}

/** Which lines of the file the builder pointed at. It copies them, but spacing can differ. */
function coreLines(lines: string[], idea: string): Set<number> {
  const found = new Set<number>()
  const bare = (l: string) => l.replace(/\s*\/\/.*$/, '').trim()
  let after = -1
  for (const want of idea.split('\n').map(bare).filter(Boolean)) {
    const at = (from: number) => lines.findIndex((l, i) => i > from && !found.has(i) && bare(l) === want)
    // A lone bracket only counts right where the last line left off.
    if (/^[\W_]*$/.test(want)) { const i = at(after); if (after >= 0 && i >= 0 && i - after < 12) { found.add(i); after = i } continue }
    let i = at(after)
    if (i < 0) i = at(-1)
    if (i >= 0) { found.add(i); after = i }
  }
  return found
}

export function read(html: string, idea: string): Logic {
  const lines = html.split('\n')
  const starts = [0]
  for (const l of lines) starts.push(starts.at(-1)! + l.length + 1)
  const lineOf = (at: number) => {
    let a = 0, b = lines.length
    while (b - a > 1) { const m = (a + b) >> 1; if (starts[m] <= at) a = m; else b = m }
    return a
  }
  const core = coreLines(lines, idea)
  const used = new Set<number>()
  const groups = new Map<string, Row[]>()
  const more: Row[] = []
  let notes: { start: number; end: number; text: string }[] = []

  const src = (n: Node) => html.slice(n.start, n.end)
  const spot = (n: Node): Spot => ({ start: n.start, end: n.end, old: src(n) })
  /** The sign between two sides, without looking inside either. */
  const sign = (left: Node, right: Node, op: string, options: [string, string][]): Part => {
    const at = html.indexOf(op, left.end)
    if (at < 0 || at >= right.start || !options.some(([v]) => v === op)) return word(options.find(([v]) => v === op)?.[1] ?? op)
    return { t: 'pick', options, start: at, end: at + op.length, old: op }
  }

  function value(n: Node): Part[] {
    const one = simple(n)
    if (one) return [one]
    switch (n.type) {
      case 'UnaryExpression':
        if (n.operator === '!') return [word('not'), ...value(n.argument)]
        break
      case 'Identifier': return [name(n.name)]
      case 'LogicalExpression':
        if (n.operator !== '??') return [...value(n.left), sign(n.left, n.right, n.operator, JOINS), ...value(n.right)]
        break
      case 'BinaryExpression': {
        if (COMPARE.some(([v]) => v === n.operator)) return [...value(n.left), sign(n.left, n.right, n.operator, COMPARE), ...value(n.right)]
        if (LOOSE.some(([v]) => v === n.operator)) return [...value(n.left), sign(n.left, n.right, n.operator, LOOSE), ...value(n.right)]
        // Adding words together isn't a sum.
        const words = [n.left, n.right].some((x: Node) => x.type === 'Literal' && typeof x.value === 'string')
        if (SUMS.some(([v]) => v === n.operator)) return [...value(n.left), words ? word('then') : sign(n.left, n.right, n.operator, SUMS), ...value(n.right)]
        if (n.operator === '%') return [word('what’s left when'), ...value(n.left), word('is shared by'), ...value(n.right)]
        break
      }
      case 'CallExpression':
        if (n.callee.type === 'Identifier') {
          const args = (n.arguments as Node[]).flatMap((a, i) => [...(i ? [word('and')] : []), ...value(a)])
          return [name(n.callee.name), ...(args.length ? [word('with'), ...args] : [])]
        }
        break
      case 'MemberExpression':
        if (!n.computed && n.object.type === 'Identifier') return [name(n.object.name), word('’s'), name(n.property.name)]
    }
    return raw(n)
  }
  /** Code shown as it is, but with any values in it still changeable. */
  function raw(n: Node): Part[] {
    const out: Part[] = []
    let at = n.start
    const visit = (x: Node) => {
      const part = simple(x)
      if (part) { if (x.start > at) out.push({ t: 'code', text: html.slice(at, x.start) }); out.push(part); at = x.end; return }
      for (const c of children(x)) if (!(x.type === 'Property' && c === x.key)) visit(c)
    }
    visit(n)
    if (n.end > at) out.push({ t: 'code', text: html.slice(at, n.end) })
    return out.map((p) => (p.t === 'code' ? { ...p, text: p.text.replace(/\s+/g, ' ') } : p))
  }
  /** A number, some words, a colour, or true and false. */
  function simple(n: Node): Part | null {
    if (n.type !== 'Literal' && n.type !== 'UnaryExpression') return null
    const text = src(n)
    if (/^-?\d+(\.\d+)?$/.test(text)) return { t: 'number', ...spot(n) }
    if (typeof n.value === 'boolean') return { t: 'pick', options: TRUTH, ...spot(n) }
    if (typeof n.value === 'string' && !/[\\<>&\n]/.test(text)) return { t: /^#[\da-f]{6}$/i.test(n.value) ? 'colour' : 'text', ...spot(n) }
    return null
  }

  function note(n: Node): string {
    const line = lineOf(n.start)
    const c = notes.find((c) => lineOf(c.start) === line && c.start > n.start) ?? notes.find((c) => lineOf(c.end) === line - 1 && !html.slice(starts[line - 1], c.start).trim())
    const text = c?.text.replace(/[=\-*]{3,}/g, '').trim() ?? ''
    return /^[A-Z\s\d,.:']+$/.test(text) ? '' : text // A heading in capitals isn't about this line.
  }

  /** What a line does, in words. `others` are the actions it could do instead. */
  function row(n: Node, others: [string, string][]): Row {
    const own: number[] = []
    for (let i = lineOf(n.start); i <= lineOf(n.end - 1); i++) { if (core.has(i)) { own.push(i); used.add(i) } }
    const r: Row = { parts: [], note: note(n), lines: own.length ? own : [lineOf(n.start)], inside: [] }
    const block = (label: string, body: Node) => {
      const all: Node[] = body.type === 'BlockStatement' ? body.body : [body]
      const picked = all.filter((x) => core.has(lineOf(x.start)))
      const show = picked.length ? picked : all.slice(0, 6)
      if (all.length) r.inside.push({ label, rows: show.map((x) => row(x, others)), more: show.length < all.length })
    }
    const act = action(n)
    if (act) {
      r.parts = [others.length > 1 ? { t: 'pick', options: others, ...spot(act) } : name(act.name)]
    } else if (n.type === 'VariableDeclaration' && n.declarations.length === 1 && n.declarations[0].id.type === 'Identifier') {
      const d = n.declarations[0]
      r.parts = d.init ? [name(d.id.name), word(n.kind === 'const' ? 'is' : 'starts as'), ...value(d.init)] : [name(d.id.name), word('starts empty')]
    } else if (n.type === 'IfStatement') {
      r.parts = [word('If'), ...value(n.test)]
      block('then', n.consequent)
      if (n.alternate) block('otherwise', n.alternate)
    } else if (n.type === 'ForStatement' && n.init?.declarations?.[0]?.init?.value === 0 && n.test?.operator === '<' && n.update?.operator === '++') {
      r.parts = [word('Repeat'), ...value(n.test.right), word('times')]
      block('each time', n.body)
    } else if (n.type === 'ForStatement' || n.type === 'WhileStatement') {
      r.parts = [word('Repeat while'), ...(n.test ? value(n.test) : [])]
      block('each time', n.body)
    } else if (n.type === 'ForOfStatement') {
      r.parts = [word('For every one of'), ...value(n.right)]
      block('do this', n.body)
    } else if (n.type === 'ReturnStatement') {
      r.parts = [word('The answer is'), ...(n.argument ? value(n.argument) : [word('nothing')])]
    } else if (n.type === 'ExpressionStatement') {
      const e = n.expression as Node
      if (e.type === 'AssignmentExpression' && ['Identifier', 'MemberExpression'].includes(e.left.type)) {
        r.parts = e.operator === '=' ? [...value(e.left), word('becomes'), ...value(e.right)] : [...value(e.left), sign(e.left, e.right, e.operator, STEPS), ...value(e.right)]
      } else if (e.type === 'UpdateExpression') {
        r.parts = [...value(e.argument), word(e.operator === '++' ? 'goes up by 1' : 'goes down by 1')]
      } else r.parts = value(e)
    } else r.parts = raw(n)
    return r
  }

  /** Every `show()` in one function, as things that could happen instead of each other. */
  function actions(fn: Node | null): [string, string][] {
    const all = new Map<string, string>()
    const visit = (n: Node) => {
      const a = action(n)
      if (a) all.set(a.name, plain(a.name))
      for (const c of children(n)) if (!isFn(c)) visit(c)
    }
    if (fn) visit(fn.body)
    return [...all]
  }

  function walk(n: Node, where: string, fn: Node | null) {
    const statement = /Statement$|^VariableDeclaration$/.test(n.type) && n.type !== 'BlockStatement'
    if (statement && core.has(lineOf(n.start)) && !(holdsFn(n) && !['IfStatement'].includes(n.type))) {
      const rows = groups.get(where) ?? []
      rows.push(row(n, actions(fn)))
      groups.set(where, rows)
      return
    }
    if (isFn(n)) {
      const id = n.id?.name
      if (id) where = `When it’s time to ${plain(id)}`
      if (core.has(lineOf(n.start))) used.add(lineOf(n.start))
      return walk(n.body, where, n)
    }
    if (n.type === 'VariableDeclarator' && isFn(n.init)) where = `When it’s time to ${plain(n.id.name ?? 'do this')}`
    if (n.type === 'CallExpression' && n.callee.property?.name === 'addEventListener' && typeof n.arguments[0]?.value === 'string') where = `When there’s a ${n.arguments[0].value}`
    for (const c of children(n)) walk(c, where, fn)
  }

  for (const m of html.matchAll(/(<script\b([^>]*)>)([\s\S]*?)<\/script\s*>/gi)) {
    if (/\bsrc\s*=/i.test(m[2])) continue
    const from = m.index + m[1].length
    // Spaces in front keep every position the same as in the file.
    const code = ' '.repeat(from) + m[3]
    notes = []
    let tree: Node
    try {
      tree = parse(code, {
        ecmaVersion: 'latest', sourceType: /module/i.test(m[2]) ? 'module' : 'script',
        onComment: (_block, text, start, end) => notes.push({ start, end, text: text.trim() }),
      }) as unknown as Node
    } catch { continue }
    walk(tree, 'From the start', null)
    // Other named values, for when they want to play further.
    for (const n of tree.body as Node[]) {
      const d = n.type === 'VariableDeclaration' && n.declarations.length === 1 ? n.declarations[0] : null
      if (!d || n.kind !== 'const' || core.has(lineOf(n.start)) || !d.init || !/^[A-Z][A-Z\d_]*$/.test(d.id.name ?? '') || more.length >= 12) continue
      const r = row(n, [])
      if (r.parts.length === 3 && 'old' in r.parts[2]) more.push(r)
    }
  }
  return {
    groups: [...groups].map(([where, rows]) => ({ where, rows })), more,
    // A web page's own lines, say. There's nothing to change, but they're worth seeing.
    loose: [...core].filter((i) => !used.has(i) && /\w/.test(lines[i])).sort((a, b) => a - b),
  }
}

/** Splits a line of code so it can be coloured in. */
export function coloured(line: string): [kind: string, text: string][] {
  const out: [string, string][] = []
  const re = /(\/\/.*$|\/\*.*?\*\/|<!--.*?-->)|("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`[^`]*`)|\b(const|let|var|if|else|for|while|of|in|function|return|true|false|new|def|and|or|not)\b|\b(\d+(?:\.\d+)?)\b|(\w+)(?=\()/g
  let at = 0
  for (const m of line.matchAll(re)) {
    if (m.index > at) out.push(['', line.slice(at, m.index)])
    out.push([['note', 'text', 'key', 'number', 'call'][m.slice(1).findIndex((x) => x !== undefined)], m[0]])
    at = m.index + m[0].length
  }
  if (at < line.length) out.push(['', line.slice(at)])
  return out
}
