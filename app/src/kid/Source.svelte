<script lang="ts">
  import { tick } from 'svelte'
  let { html, idea, concept }: { html: string; idea: string; concept: string } = $props()
  let box: HTMLElement
  let lines = $derived(html.split('\n'))
  // The builder copies the lines, but spacing can differ.
  let first = $derived.by(() => {
    const want = idea.split('\n').map((l) => l.trim()).filter(Boolean)
    if (!want.length) return new Set<number>()
    let best: number[] = []
    lines.forEach((_, at) => {
      if (lines[at].trim() !== want[0]) return
      const hit: number[] = []
      for (let i = at, w = 0; i < lines.length && w < want.length && i < at + want.length * 3; i++) {
        if (lines[i].trim() === want[w]) { hit.push(i); w++ }
      }
      if (hit.length > best.length) best = hit
    })
    return new Set(best)
  })
  $effect(() => {
    void first
    void tick().then(() => box?.querySelector('.idea')?.scrollIntoView({ block: 'center' }))
  })
</script>

<div class="wrap">
  <p>{first.size ? `The bright lines are where your idea lives. You learned: ${concept}.` : 'This is all the code in your project.'} The AI wrote it. You worked out the idea.</p>
  <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
  <pre bind:this={box} tabindex="0" aria-label="Code">{#each lines as l, i (i)}<span class={{ idea: first.has(i) }}><b>{i + 1}</b>{l}{'\n'}</span>{/each}</pre>
</div>

<style>
  .wrap { height: 100%; display: grid; grid-template-rows: auto minmax(0, 1fr); background: var(--ink); color: #e9f3ee; }
  p { padding: 0.75rem 1rem; }
  pre { margin: 0; overflow: auto; font-size: 0.8rem; line-height: 1.55; padding-bottom: 1rem; color: #9fbdb2; }
  span { display: block; width: max-content; min-width: 100%; padding-right: 1rem; }
  b { display: inline-block; width: 3rem; padding-right: 0.8rem; text-align: right; font-weight: 400; color: #67857b; user-select: none; }
  .idea { background: var(--sun); color: var(--ink); font-weight: 650; }
  .idea b { color: var(--ink); }
</style>
