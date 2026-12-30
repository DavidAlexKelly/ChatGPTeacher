<script lang="ts">
  // Tries out each new part, out of sight, before the child gets it.
  import { api } from '../lib/api.svelte'
  import { kid } from '../lib/kid.svelte'
  import { engine, safely } from './engine'
  import type { Coded, Make } from './types'

  let { m }: { m: Make } = $props()
  let frame: HTMLIFrameElement
  let next = $derived(m.to_check[0] ? `${m.to_check[0].id}:${m.to_check[0].tries}` : '')
  const LONGEST = 40_000

  function test(part: Coded): { result: Promise<string[]>; stop: () => void } {
    let stop = () => {}
    const result = new Promise<string[]>((done) => {
      let safe: Coded
      try { safe = safely(part) } catch (e) { return done([`The code has a mistake: ${(e as Error).message}`]) }
      const seen: string[] = []
      const finish = (errors: string[]) => { stop(); done(errors) }
      const e = engine(frame, (t) => {
        if (t.type === 'hello') e.tell('open', { kit: $state.snapshot(m.kit), parts: [], testing: true })
        else if (t.type === 'open') e.tell('test', { part: safe })
        else if (t.type === 'trouble') seen.push(t.text)
        else if (t.type === 'tested') finish(t.errors)
      })
      const timer = setTimeout(() => finish([...seen, 'The part froze: it never finished its test.']), LONGEST)
      stop = () => { clearTimeout(timer); e.stop() }
    })
    return { result, stop: () => stop() }
  }

  $effect(() => {
    if (!next) return
    const id = Number(next.split(':')[0])
    let over = false
    let stop = () => {}
    const go = async () => {
      while (!over) {
        try {
          const { draft } = await api<{ draft: Pick<Coded, 'about' | 'code'> | null }>('GET', `/kid/maker/part/${id}`)
          if (over || !draft) return
          const t = test({ ...draft, key: `p${id}`, name: 'part' })
          stop = t.stop
          const errors = await t.result
          if (over) return
          await api('POST', `/kid/maker/checked/${id}`, { errors })
          return void kid.refresh()
        } catch {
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
  <iframe bind:this={frame} title="Test run" sandbox="allow-scripts" tabindex="-1"></iframe>
  <div class="cover"></div>
</div>

<style>
  .under { position: fixed; inset: 0; z-index: -1; overflow: hidden; pointer-events: none; }
  iframe { width: 400px; height: 300px; border: 0; }
  .cover { position: absolute; inset: 0; background: var(--paper); }
</style>
