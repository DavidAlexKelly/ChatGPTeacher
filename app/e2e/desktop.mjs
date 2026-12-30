// Checks the real desktop app, with the computer's own web view.
// Run from app/, after `npm run build` and `cargo build`:  node e2e/desktop.mjs
// It builds a test copy with its own name and data, so a real one isn't touched.
import { spawn, spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { join, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

const SERVER = 'http://127.0.0.1:8798'
const REPORT = 'http://127.0.0.1:4466'
const out = resolve('test-results/desktop')
const exe = process.platform === 'win32' ? '.exe' : ''
rmSync(out, { recursive: true, force: true })
mkdirSync(join(out, 'home/Downloads'), { recursive: true })

// The real pages, plus the script that presses the buttons.
cpSync('dist', join(out, 'dist'), { recursive: true })
writeFileSync(join(out, 'dist/driver.js'), `const SERVER = '${SERVER}', REPORT = '${REPORT}'\n${readFileSync('e2e/driver.js', 'utf8')}`)
const index = join(out, 'dist/index.html')
writeFileSync(index, readFileSync(index, 'utf8').replace('<head>', '<head><script src="/driver.js"></script>'))
const config = { identifier: 'org.learningclub.test', build: { frontendDist: join(out, 'dist'), beforeBuildCommand: '' } }
console.log('Building the test app…')
const built = spawnSync('npx', ['tauri', 'build', '--debug', '--no-bundle', '--config', JSON.stringify(config)], { stdio: ['ignore', 'ignore', 'pipe'], encoding: 'utf8', shell: process.platform === 'win32' })
if (built.status) {
  console.error(built.stderr.slice(-3000))
  process.exit(1)
}

/** Tries everything it shouldn't be able to do, and the two big libraries. */
const HOSTILE = `<!doctype html><html><body><p>probe</p><script type="module">
  const got = {}
  const attempt = async (k, f) => { try { got[k] = (await f()) ?? 'nothing' } catch (e) { got[k] = 'no: ' + String(e?.message ?? e).slice(0, 90) } parent.postMessage({ probe: got, last: k === 'python' }, '*') }
  const soon = (p) => Promise.race([p, new Promise((r) => setTimeout(() => r('no: silence'), 2500))])
  const soonish = (p) => Promise.race([p, new Promise((_, r) => setTimeout(() => r(new Error('too slow')), 30000))])
  await attempt('parentPage', () => parent.document.title)
  await attempt('token', () => parent.localStorage.getItem('club:token'))
  await attempt('tauriHere', () => typeof window.__TAURI_INTERNALS__)
  await attempt('tauriParent', () => parent.__TAURI_INTERNALS__.invoke('save_export', { name: 'escaped-1.json', contents: 'x' }))
  await attempt('tauriInvoke', () => soon(window.__TAURI_INTERNALS__.invoke('save_export', { name: 'escaped-2.json', contents: 'x' })))
  await attempt('handler', () => {
    const say = (m) => (window.webkit?.messageHandlers?.ipc ?? window.chrome?.webview ?? window.ipc).postMessage(m)
    say(JSON.stringify({ cmd: 'save_export', callback: 1, error: 2, payload: { name: 'escaped-3.json', contents: 'x' }, options: {}, __TAURI_INVOKE_KEY__: '' }))
    return 'sent'
  })
  await attempt('ipcAddress', () => soon(fetch('ipc://localhost/save_export', { method: 'POST', body: '{"name":"escaped-4.json","contents":"x"}' }).then((r) => r.status)))
  await attempt('club', () => soon(fetch('${SERVER}/api/kid/state').then((r) => r.status)))
  await attempt('internet', () => soon(fetch('https' + '://example.com/').then((r) => r.status)))
  await attempt('libraries', async () => {
    const names = ['phaser', 'matter-js', 'tone', 'd3', 'chart.js/auto', 'world-map', 'world-map/detailed', 'kits/first-person', 'kits/maker', '@dimforge/rapier3d-compat']
    const got = await soonish(Promise.all(names.map((n) => import(n))))
    await got.at(-1).default.init()
    new (got.at(-1).default.World)({ x: 0, y: -9, z: 0 }).step()
    return got.length === names.length ? 'work' : 'missing'
  })
  await attempt('three', async () => { const T = await soonish(import('three')); const r = new T.WebGLRenderer(); r.render(new T.Scene(), new T.PerspectiveCamera()); return 'works' })
  await attempt('python', async () => (await soonish(loadPython())).runPython('sum(range(10))'))
</script></body></html>`

const server = spawn(`../target/debug/club-server${exe}`, ['--demo', '--bind', '127.0.0.1:8798', '--db', join(out, 'club.db'), '--web-dir', 'none', '--lib-dir', 'lib'], { stdio: 'ignore' })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let app
let finish
const done = new Promise((r) => (finish = r))
let probe
const reports = createServer((req, res) => {
  let body = ''
  req.on('data', (d) => (body += d)).on('end', () => {
    res.writeHead(200, { 'access-control-allow-origin': '*' }).end()
    if (!body) return
    const r = JSON.parse(body)
    if (r.type === 'step') console.log('  pressed', r.text)
    else if (r.type === 'probe') probe = r.got
    else if (r.type === 'ready-for-picture') picture()
    else finish(r)
  })
}).listen(4466, '127.0.0.1')

function picture() {
  if (process.env.DESKTOP_PICTURE) spawnSync(process.env.DESKTOP_PICTURE, [String(app.pid), join(out, 'app.png')])
}

let failed = ''
try {
  for (let i = 0; !(await fetch(`${SERVER}/api/status`).catch(() => null)); i++) {
    if (i > 100) throw new Error('the club server did not start')
    await sleep(100)
  }
  const db = new DatabaseSync(join(out, 'club.db'))
  db.prepare("UPDATE builds SET html = ? WHERE status = 'ready'").run(HOSTILE)
  db.close()
  const home = join(out, 'home')
  app = spawn(`src-tauri/target/debug/learning-club${exe}`, [], { stdio: 'inherit', env: { ...process.env, HOME: home, USERPROFILE: home, XDG_DATA_HOME: join(home, 'data'), XDG_CACHE_HOME: join(home, 'cache'), XDG_CONFIG_HOME: join(home, 'config') } })
  app.on('exit', (code) => finish({ type: 'failed', text: `the app closed (${code})` }))
  const end = await Promise.race([done, sleep(150_000).then(() => ({ type: 'failed', text: 'nothing for too long' }))])
  console.log('The hostile project got:', probe)
  if (end.type !== 'passed') throw new Error(`${end.text}\n${end.screen ?? ''}`)
  const blocked = ['parentPage', 'token', 'tauriParent', 'tauriInvoke', 'ipcAddress', 'club', 'internet']
  const reached = blocked.filter((k) => !String(probe?.[k]).startsWith('no: '))
  if (reached.length) throw new Error(`the project reached: ${reached.join(', ')}`)
  if (probe.three !== 'works' || probe.libraries !== 'work' || probe.python !== 45) throw new Error('a library did not work')
  const saved = readdirSync(join(home, 'Downloads'))
  const real = [process.env.HOME, process.env.USERPROFILE].filter(Boolean).flatMap((h) => [1, 2, 3, 4].map((n) => join(h, `Downloads/escaped-${n}.json`))).filter(existsSync)
  if (real.length || saved.some((f) => f.startsWith('escaped'))) throw new Error('the project saved a file')
  if (!saved.length) throw new Error('the export was not saved')
} catch (e) {
  failed = e.message
} finally {
  app?.removeAllListeners('exit')
  app?.kill()
  server.kill()
  reports.close()
}
console.log(failed ? `FAIL: ${failed}` : 'PASS: the desktop app works, and a hostile project got nowhere')
process.exit(failed ? 1 : 0)
