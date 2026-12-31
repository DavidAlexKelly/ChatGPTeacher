// Gets the libraries children's projects can use ready in lib/, which the
// server offers at /lib. They stay out of the app itself, so it remains small.
// `imports.json` says which name a project uses for which file.
import { createHash } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { rolldown } from 'rolldown'
import { feature } from 'topojson-client'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const from = (p) => join(root, 'node_modules', p)
const to = (p) => join(root, 'lib', p)
const read = (p) => readFileSync(p, 'utf8')

// Each becomes one small file. `code` is what a project gets when it imports it.
const all = (name) => `export * from '${name}'; import * as all from '${name}'; export default all`
const BUNDLES = {
  phaser: { code: all('phaser/dist/phaser.esm.js') },
  'matter-js': { code: `import Matter from 'matter-js'; export default Matter; export const { Engine, Render, Runner, Bodies, Body, Composite, Composites, Constraint, Mouse, MouseConstraint, Events, Vector, Query } = Matter` },
  tone: { code: all('tone') },
  d3: { code: all('d3') },
  'chart.js': { code: `export * from 'chart.js'; export { default, default as Chart } from 'chart.js/auto'`, also: ['chart.js/auto'] },
  '@dimforge/rapier3d-compat': { code: `export * from '@dimforge/rapier3d-compat'; export { default } from '@dimforge/rapier3d-compat'`, also: ['rapier'] },
}
const PLAIN = ['three', 'pyodide', 'topojson-client', 'world-atlas']
const KITS = readdirSync(join(root, 'kits'))
const ADDONS = ['animation', 'controls', 'curves', 'effects', 'environments', 'geometries', 'lights', 'lines', 'math', 'misc', 'modifiers', 'objects', 'postprocessing', 'shaders', 'utils']

// Pictures for the block editor, which would otherwise come from the internet.
mkdirSync(join(root, 'public'), { recursive: true })
cpSync(from('blockly/media'), join(root, 'public/blockly'), { recursive: true, filter: (f) => !f.endsWith('.mp3') })

const versions = [...PLAIN, ...Object.keys(BUNDLES)].map((p) => `${p} ${JSON.parse(read(from(`${p}/package.json`))).version}`)
const ours = createHash('sha256').update(read(fileURLToPath(import.meta.url)))
for (const k of KITS) ours.update(read(join(root, 'kits', k)))
const want = `${versions.join('\n')}\nours ${ours.digest('hex').slice(0, 12)}\n`
if (existsSync(to('versions.txt')) && read(to('versions.txt')) === want) process.exit()

rmSync(join(root, 'lib'), { recursive: true, force: true })
for (const d of ['three', 'pyodide', 'packs', 'kits', 'licenses']) mkdirSync(to(d), { recursive: true })
const imports = { three: 'three/three.module.js', 'three/addons/': 'three/addons/' }

// 3D, with the add-ons that work without anything we don't have.
for (const f of ['three.module.js', 'three.core.js']) cpSync(from(`three/build/${f}`), to(`three/${f}`))
for (const d of ADDONS) cpSync(from(`three/examples/jsm/${d}`), to(`three/addons/${d}`), { recursive: true })
const scripts = () => readdirSync(to('three/addons'), { recursive: true }).filter((f) => f.endsWith('.js')).map((f) => to(`three/addons/${f}`))
const broken = (f) => [...read(f).matchAll(/^(?:import|export|\})[^*;]*?'([^']+)';?$/gm)].some(([, name]) => (name.startsWith('.') ? !existsSync(join(dirname(f), name)) : name !== 'three'))
for (let bad; (bad = scripts().filter(broken)).length; ) bad.forEach((f) => rmSync(f))

// Python.
for (const f of ['pyodide.mjs', 'pyodide.asm.mjs', 'pyodide.asm.wasm', 'python_stdlib.zip', 'pyodide-lock.json']) cpSync(from(`pyodide/${f}`), to(`pyodide/${f}`))

await Promise.all(Object.entries(BUNDLES).map(async ([name, { code, also = [] }]) => {
  const file = `packs/${name.replace(/^.*\//, '').replace(/\.js$/, '')}.js`
  const made = await rolldown({
    input: 'pack',
    platform: 'browser',
    logLevel: 'silent',
    plugins: [{ name: 'pack', resolveId: (id) => (id === 'pack' ? join(root, 'pack.js') : null), load: (id) => (id === join(root, 'pack.js') ? code : null) }],
  })
  await made.write({ file: to(file), format: 'esm', minify: true, codeSplitting: false })
  await made.close()
  for (const n of [name, ...also]) imports[n] = file
}))

// Every country's shape and name, ready to draw.
for (const [name, size] of [['world-map', '110m'], ['world-map/detailed', '50m']]) {
  const map = JSON.parse(read(from(`world-atlas/countries-${size}.json`)))
  const file = `packs/world-map-${size}.js`
  const shapes = JSON.stringify(feature(map, map.objects.countries), (_, v) => (typeof v === 'number' ? Math.round(v * 1000) / 1000 : v))
  writeFileSync(to(file), `export const countries = ${shapes}\nexport default countries\n`)
  imports[name] = file
}

// Our own.
for (const k of KITS) {
  cpSync(join(root, 'kits', k), to(`kits/${k}`))
  imports[`kits/${k.replace(/\.js$/, '')}`] = `kits/${k}`
}
// Maker opens every time a child does, so it's one file with the kits it uses
// inside. The library for levels is another, as only some games need it.
await Promise.all(['maker', 'maker-assets'].map(async (name) => {
  const made = await rolldown({
    input: join(root, `kits/${name}.js`), platform: 'browser', external: ['three', 'kits/maker-assets'],
    plugins: [{ name: 'kits', resolveId: (id) => (id.startsWith('kits/') && id !== 'kits/maker-assets' ? join(root, `${id}.js`) : null) }],
  })
  await made.write({ file: to(`kits/${name}.js`), format: 'esm', codeSplitting: false, minify: name === 'maker-assets' })
  await made.close()
}))

for (const p of [...PLAIN, ...Object.keys(BUNDLES)]) {
  const file = readdirSync(from(p)).find((f) => /^licen[sc]e/i.test(f))
  if (file) cpSync(from(`${p}/${file}`), to(`licenses/${p.replace(/^.*\//, '')}.txt`))
}
writeFileSync(to('imports.json'), JSON.stringify(imports, null, 1))
writeFileSync(to('versions.txt'), want)
console.log(`Libraries ready: ${versions.join(', ')}`)
