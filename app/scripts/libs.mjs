// Copies the libraries children's projects can use into lib/, which the server
// offers at /lib. They stay out of the app itself, so it remains small.
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const from = (p) => join(root, 'node_modules', p)
const to = (p) => join(root, 'lib', p)
const version = (p) => JSON.parse(readFileSync(from(`${p}/package.json`), 'utf8')).version
const want = `three ${version('three')}, pyodide ${version('pyodide')}\n`

if (existsSync(to('versions.txt')) && readFileSync(to('versions.txt'), 'utf8') === want) process.exit()
rmSync(join(root, 'lib'), { recursive: true, force: true })
mkdirSync(to('three/addons'), { recursive: true })
mkdirSync(to('pyodide'), { recursive: true })
for (const f of ['three.module.js', 'three.core.js']) cpSync(from(`three/build/${f}`), to(`three/${f}`))
for (const d of ['controls', 'geometries', 'math', 'objects', 'utils']) cpSync(from(`three/examples/jsm/${d}`), to(`three/addons/${d}`), { recursive: true })
cpSync(from('three/LICENSE'), to('three/LICENSE'))
for (const f of ['pyodide.mjs', 'pyodide.asm.mjs', 'pyodide.asm.wasm', 'python_stdlib.zip', 'pyodide-lock.json']) cpSync(from(`pyodide/${f}`), to(`pyodide/${f}`))
writeFileSync(to('versions.txt'), want)
console.log(`Libraries ready: ${want.trim()}`)
