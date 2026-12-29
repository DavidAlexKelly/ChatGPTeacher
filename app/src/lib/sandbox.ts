// Runs a project in a sandboxed frame from the club server's /run page. The
// frame can't reach this page, the login or the network.
import { parse } from 'acorn'
import { session } from './api.svelte'

type Node = { type: string; start: number; end: number; [k: string]: unknown }
const LOOPS = new Set(['ForStatement', 'WhileStatement', 'DoWhileStatement', 'ForInStatement', 'ForOfStatement'])

/** Adds a time check to every loop, so an endless one stops instead of freezing the app. */
export function guardLoops(code: string, module: boolean): string {
  const tree = parse(code, { ecmaVersion: 'latest', sourceType: module ? 'module' : 'script', allowReturnOutsideFunction: !module }) as unknown as Node
  const adds: [at: number, text: string, order: number][] = []
  const visit = (n: Node) => {
    if (LOOPS.has(n.type)) {
      const body = n.body as Node
      if (body.type === 'BlockStatement') adds.push([body.start + 1, '__clubTick();', 0])
      else adds.push([body.start, '{__clubTick();', 0], [body.end, '}', 1])
    }
    for (const v of Object.values(n)) {
      for (const c of Array.isArray(v) ? v : [v]) if (c && typeof (c as Node).type === 'string') visit(c as Node)
    }
  }
  visit(tree)
  // From the end, so earlier positions stay right.
  adds.sort((a, b) => b[0] - a[0] || a[2] - b[2])
  let out = code
  for (const [at, text] of adds) out = out.slice(0, at) + text + out.slice(at)
  return out
}

const LOOP_WORD = /\b(for|while|do)\b/
/** The same for code in attributes, such as onclick="…". */
function guardAttributes(html: string): string {
  return html.replace(/(\son[a-z]+\s*=\s*)(?:"([^"]*)"|'([^']*)')/gi, (all, name: string, a?: string, b?: string) => {
    const raw = a ?? b ?? ''
    if (!LOOP_WORD.test(raw)) return all
    const text = document.createElement('textarea')
    text.innerHTML = raw // Only turns &lt; and friends into letters. Nothing in it can run.
    try {
      const safe = guardLoops(text.value, false).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')
      return `${name}"${safe}"`
    } catch {
      return all // Not code after all.
    }
  })
}

/** The project with its loops guarded, and any script that doesn't parse. */
export function prepare(html: string): { html: string; problems: string[] } {
  const problems: string[] = []
  const out = guardAttributes(html).replace(/(<script\b([^>]*)>)([\s\S]*?)(<\/script\s*>)/gi, (all, open: string, attrs: string, code: string, close: string) => {
    const type = /\btype\s*=\s*["']?([^"'\s>]+)/i.exec(attrs)?.[1]?.toLowerCase() ?? ''
    if (/\bsrc\s*=/i.test(attrs) || !['', 'module', 'text/javascript', 'application/javascript'].includes(type)) return all
    try {
      return open + guardLoops(code, type === 'module') + close
    } catch (e) {
      problems.push(`A script has a mistake: ${(e as Error).message}`)
      return all
    }
  })
  return { html: out, problems }
}

export type Report = { type: 'alive' | 'loading' } | { type: 'problem'; text: string } | { type: 'tested'; errors: string[] }

/** Changes a frame's page without adding to the browser's Back button. */
const goTo = (frame: HTMLIFrameElement, url: string) => frame.contentWindow?.location.replace(url)

let count = 0
/** Opens a project in `frame`. Returns a function that stops listening. */
export function run(frame: HTMLIFrameElement, html: string, test: boolean, report: (r: Report) => void): () => void {
  const id = `p${++count}`
  const listener = (e: MessageEvent) => {
    // Frames like this have no address, so go by the window they came from.
    if (e.source !== frame.contentWindow) return
    if (e.data?.club === 'run' && e.data.type === 'hello') frame.contentWindow?.postMessage({ id, html, test }, '*')
    else if (e.data?.club === id) report(e.data as Report)
  }
  addEventListener('message', listener)
  goTo(frame, new URL('/run', session.server || location.href).href)
  return () => removeEventListener('message', listener)
}

const FROZEN = 10_000
const LOADING = 50_000

/** Runs a project out of sight and gives the list of problems. None means it works. */
export function testRun(frame: HTMLIFrameElement, html: string): { result: Promise<string[]>; stop: () => void } {
  const ready = prepare(html)
  let stop = () => {}
  const result = new Promise<string[]>((done) => {
    if (ready.problems.length) return done(ready.problems)
    const seen: string[] = []
    let timer: ReturnType<typeof setTimeout>
    const give = (ms: number) => {
      clearTimeout(timer)
      timer = setTimeout(() => finish([...seen, 'The page froze: it never finished its test run.']), ms)
    }
    const quit = run(frame, ready.html, true, (r) => {
      if (r.type === 'loading') give(LOADING)
      else if (r.type === 'problem') seen.push(r.text)
      else if (r.type === 'tested') finish(r.errors)
    })
    const finish = (errors: string[]) => {
      stop()
      done(errors)
    }
    stop = () => {
      clearTimeout(timer)
      quit()
      goTo(frame, 'about:blank')
    }
    give(FROZEN)
  })
  return { result, stop: () => stop() }
}
