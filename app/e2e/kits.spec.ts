// Runs every kit's example from skills/kits.md through the real app: its loop
// guard, its test run and its sandbox. So what the AI is shown always works.
import { expect, test } from '@playwright/test'
import { guides } from '../test/guides.mjs'
import { fake, page_ } from './pretend'

// A picture or sound with a number that isn't one does nothing and says nothing,
// so make it an error here.
const strict = `<script>
  for (const K of [CanvasRenderingContext2D, window.WebGL2RenderingContext, AudioParam, AudioScheduledSourceNode]) for (const k of Object.getOwnPropertyNames(K?.prototype ?? {})) {
    const d = Object.getOwnPropertyDescriptor(K.prototype, k), was = d.value
    if (typeof was === 'function' && k !== 'constructor') K.prototype[k] = function (...a) { if (a.some((v) => typeof v === 'number' && !Number.isFinite(v))) throw new Error(k + ' was given ' + a); return was.apply(this, a) }
  }
</script>`

for (const { name, code } of guides as { name: string; code: string }[])
  test(`example: ${name}`, async ({ page }) => {
    const html = page_(`${strict}<style>body{margin:0;overflow:hidden}</style><script type="module">\n${code}</script>`)
    expect(await fake(page, html, 'test')).toEqual([])
  })
