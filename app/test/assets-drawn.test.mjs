// Every function in the library can be planned and drawn in every view. It's on
// its own because it's slow, and files are tested at the same time.
import assert from 'node:assert/strict'
import test from 'node:test'
import './kits-hooks.mjs'
import './page.mjs'
const { LIBRARY } = await import('kits/maker-assets')
const { drawFlat, library, plan } = await import('kits/maker-level')
await library({ objects: [{}] })
const every = Object.entries(LIBRARY).flatMap(([kind, a]) => (a.styles.length ? a.styles : ['']).map((style) => [kind, style]))
const item = (kind, more) => ({ kind, x: 0, y: 0, height: 0, direction: 90, wide: 0, long: 0, tall: 0, size: 1, colour: '', trim: '', style: '', solid: true, repeat: { times: 1, x: 0, y: 0, height: 0 }, ...more })

test('all of them can be planned and drawn in every view', () => {
  const pen = document.createElement('canvas').getContext('2d')
  const X = (x) => x * 30 + 400, Y = (y) => 300 - y * 30
  X.back = (x) => (x - 400) / 30
  for (const view of ['3d', 'side', 'top']) for (const [kind, style] of every) {
    const p = plan({ ground: '#6fb35f', objects: [item(kind, { style })], scenery: [{ kind, x: 0, y: 0, wide: 60, long: 60, many: view === 'top' ? 1 : 2, size: 1, colour: '', solid: true }] }, view)
    assert.ok(p.solids.every((s) => [s.me.x, s.me.y, s.me.height, s.reach, s.kind.about.size.tall].every(Number.isFinite)), `${kind} ${view}`)
    if (view !== '3d') drawFlat(pen, p, { X, Y, scale: 30, w: 800, h: 600 })
  }
})
