// The guides the AI reads must match the kits. Their examples are run in a real
// browser by e2e/kits.spec.ts.
import './kits-hooks.mjs'
import './page.mjs'
import { guides } from './guides.mjs'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import test from 'node:test'

test('every kit has a guide, and every guide a kit', () => {
  const kits = readdirSync(new URL('../kits/', import.meta.url)).map((f) => f.replace('.js', '')).filter((k) => !k.startsWith('maker'))
  assert.deepEqual(guides.map((g) => g.name).sort(), kits.sort())
})
for (const { name, line, text, code } of guides) test(`guide: ${name}`, async () => {
  assert(line.length > 10 && line.length < 110, 'one line for the list')
  assert(code.includes(`kits/${name}'`) || name === 'loop', 'an example')
  assert(text.length < 4200, `too long: ${text.length}`)
  const kit = await import(`../kits/${name}.js`), source = readFileSync(new URL(`../kits/${name}.js`, import.meta.url), 'utf8')
  const spec = Object.values(kit).find((v) => v?.spec)?.spec
  if (spec?.presets) {
    const said = text.match(/^Presets: (.+?)\.$/m)?.[1].replace(/ \([^)]*\)/g, '').split(', ')
    assert.deepEqual(said?.sort(), Object.keys(spec.presets).sort(), 'the presets')
  }
  for (const h of spec?.hooks ?? []) assert(text.includes(h), `the hook ${h}`)
  // Every name it mentions is really there.
  const shared = readFileSync(new URL('../kits/core.js', import.meta.url), 'utf8') + text.replace(/^- .*$/gm, '')
  const seen = (w) => new RegExp(`(^|[^\\w])${w}([^\\w]|$)`).test(source) || new RegExp(`(^|[^\\w])${w}([^\\w]|$)`).test(shared)
  const used = [...text.matchAll(/^- .*$/gm)].flatMap(([l]) => [...l.matchAll(/`([^`]+)`/g)].map(([, c]) => c))
  const lost = used.flatMap((c) => /^['#^~=.$<>/\\]|=>|\{|kits\/|^mesh\.|^goPressed|^(map|stage)\.|^update\(/.test(c) ? [] : [c.match(/^(?:await |\w+\.)*([a-zA-Z]\w*)/)?.[1]]).filter((w) => w && !seen(w))
  assert.deepEqual(lost, [], 'names that aren’t in the kit')
})
