<script lang="ts">
  // Runs new blocks out of sight, before the child gets them.
  import { api } from '../lib/api.svelte'
  import { kid } from '../lib/kid.svelte'
  import { engine, memoryOf, ready, safely } from './engine'
  import type { Coded, Make, Play } from './types'

  let { m, play, parts }: { m: Make; play: Play; parts: Coded[] } = $props()
  let frame: HTMLIFrameElement
  const LONGEST = 40_000
  // They need the real things to try them on, so parts come first.
  let settled = $derived(parts.length > 0 && m.parts.every((p) => ['ready', 'failed'].includes(p.status) && (!p.version || parts.some((c) => c.key === p.key))))
  let feature = $derived(settled ? m.asks.find((f) => f.status === 'testing' && f.draft) : undefined)
  let next = $derived(feature ? `${feature.id}:${feature.tries}` : '')
  // svelte-ignore state_referenced_locally
  let done = ''

  $effect(() => {
    if (!next || next === done) return
    const [id, tries] = next.split(':').map(Number)
    const draft = (m.asks.find((f) => f.id === id)?.draft ?? []).map((t, i) => ({ ...t, op: `new${i}` }))
    let over = false
    const finish = async (wrong: Record<string, string>) => {
      stop()
      const errors = Object.fromEntries(Object.entries(wrong).map(([op, e]) => [op.slice(3), e]))
      while (!over) {
        try {
          await api('POST', '/kid/maker/tried', { feature: id, tries, errors })
          done = `${id}:${tries}`
          return void kid.refresh()
        } catch { await new Promise((r) => setTimeout(r, 3000)) }
      }
    }
    const memory = memoryOf(play, m.parts, [...m.tools, ...draft], m.notes)
    const e = engine(frame, (t) => {
      if (t.type === 'hello') e.tell('open', { testing: true, kit: $state.snapshot(m.kit), play: { ...play, board: [] }, memory, tools: ready(draft), parts: parts.flatMap((p) => { try { return [safely(p)] } catch { return [] } }) })
      else if (t.type === 'open') e.tell('rehearse', { ops: draft.map((t) => t.op) })
      else if (t.type === 'rehearsed') void finish(t.errors)
    })
    const timer = setTimeout(() => void finish(Object.fromEntries(draft.map((t) => [t.op, 'It froze: the code never finished.']))), LONGEST)
    const stop = () => { clearTimeout(timer); e.stop() }
    return () => { over = true; stop() }
  })
</script>

<div class="under" aria-hidden="true" inert>
  <iframe bind:this={frame} title="Test run of new blocks" sandbox="allow-scripts" tabindex="-1"></iframe>
  <div class="cover"></div>
</div>

<style>
  .under { position: fixed; inset: 0; z-index: -1; overflow: hidden; pointer-events: none; }
  iframe { width: 400px; height: 300px; border: 0; }
  .cover { position: absolute; inset: 0; background: var(--paper); }
</style>
