<script lang="ts">
  import { api } from '../lib/api.svelte'
  import type { Course } from '../lib/types'

  let { making, piece }: { making: NonNullable<Course['making']>; piece: string } = $props()
  let code = $state('')
  let box: HTMLElement

  $effect(() => {
    if (making.status !== 'writing') return
    const id = making.id
    let stop = false
    const look = async () => {
      while (!stop) {
        const r = await api<{ code: string }>('GET', `/kid/draft/${id}`).catch(() => null)
        if (r && !stop) code = r.code
        await new Promise((r) => setTimeout(r, 450))
      }
    }
    void look()
    return () => { stop = true }
  })
  $effect(() => {
    void code
    box?.scrollTo({ top: box.scrollHeight })
  })
  let says = $derived(
    making.status === 'checking' ? 'Testing it before you see it…' : making.tries ? 'Found a problem. Fixing it…' : making.begun ? 'Adding your choices…' : code ? 'Writing the code…' : 'Working out how to build it…',
  )
</script>

<div class="wrap">
  <div class="top" role="status">
    <strong>{making.kind === 'change' ? 'Making your change' : piece}</strong>
    <span>{says}</span>
    <div class="bar"><i></i></div>
  </div>
  <pre bind:this={box} aria-hidden="true">{code}<span class="caret"></span></pre>
</div>

<style>
  .wrap { height: 100%; display: grid; grid-template-rows: auto 1fr; background: var(--ink); color: #e9f3ee; }
  .top { padding: 1rem; display: grid; gap: 0.2rem; }
  .top span { color: var(--sun); }
  .bar { height: 4px; border-radius: 2px; background: #2b4a43; overflow: hidden; margin-top: 0.4rem; }
  .bar i { display: block; width: 35%; height: 100%; background: var(--sun); animation: slide 1.4s infinite ease-in-out; }
  @keyframes slide { from { transform: translateX(-100%); } to { transform: translateX(300%); } }
  pre { margin: 0; padding: 0 1rem 1rem; overflow: hidden; font-size: 0.8rem; line-height: 1.5; color: #a9d8c4; white-space: pre-wrap; overflow-wrap: anywhere; }
  .caret { display: inline-block; width: 0.55em; height: 1.1em; vertical-align: text-bottom; background: var(--sun); animation: blink 1s steps(2) infinite; }
  @keyframes blink { 50% { opacity: 0; } }
</style>
