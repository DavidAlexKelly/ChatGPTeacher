<script lang="ts">
  import { api } from '../lib/api.svelte'
  import { kid } from '../lib/kid.svelte'
  import { testRun } from '../lib/sandbox'
  import type { Course } from '../lib/types'

  let { c }: { c: Course } = $props()
  let frame: HTMLIFrameElement
  // A build that comes back after a fix has the same number and one more try.
  let next = $derived(c.to_check[0] ? `${c.to_check[0].id}:${c.to_check[0].tries}` : '')

  $effect(() => {
    if (!next) return
    const id = next.split(':')[0]
    let over = false
    let stop = () => {}
    const go = async () => {
      while (!over) {
        try {
          const { html } = await api<{ html: string }>('GET', `/kid/build/${id}`)
          if (over) return
          const test = testRun(frame, html)
          stop = test.stop
          const errors = await test.result
          if (over) return
          await api('POST', `/kid/checked/${id}`, { errors })
          return void kid.refresh()
        } catch {
          // No connection. The build waits, so try again in a bit.
          await new Promise((r) => setTimeout(r, 3000))
        }
      }
    }
    void go()
    return () => { over = true; stop() }
  })
</script>

<!-- On screen, because browsers slow down frames that aren't, but covered. -->
<div class="under" aria-hidden="true" inert>
  <iframe bind:this={frame} title="Test run" sandbox="allow-scripts allow-pointer-lock allow-forms" tabindex="-1"></iframe>
  <div class="cover"></div>
</div>

<style>
  .under { position: fixed; inset: 0; z-index: -1; overflow: hidden; pointer-events: none; }
  iframe { width: 800px; max-width: 100%; height: 600px; max-height: 100%; border: 0; }
  .cover { position: absolute; inset: 0; background: var(--paper); }
</style>
