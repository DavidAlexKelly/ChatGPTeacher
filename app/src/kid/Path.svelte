<script lang="ts">
  import type { Course, Step } from '../lib/types'
  let { c }: { c: Course } = $props()
  let open = $state<number | null>(null)
  let list: HTMLElement

  const mark = (s: Step) => (s.state === 'built' ? '★' : c.making?.step === s.id ? '⚒' : s.state === 'understood' ? '✓' : s.id === c.current ? '●' : '🔒')
  const says = (s: Step) =>
    s.state === 'built' ? 'Built' : c.making?.step === s.id ? 'Being built' : s.state === 'understood' ? 'Learned' : s.id === c.current ? 'Learning now' : 'Locked'
  let shown = $derived(c.steps.find((s) => s.id === open))

  $effect(() => {
    void c.current
    list?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'center' })
  })
</script>

<ol bind:this={list} aria-label="Your path">
  {#each c.steps as s (s.id)}
    <li class={[s.state, { now: s.id === c.current }]} aria-current={s.id === c.current ? 'step' : undefined}>
      <button aria-expanded={open === s.id} onclick={() => (open = open === s.id ? null : s.id)}>
        <span class="mark" aria-hidden="true">{mark(s)}</span><span class="piece">{s.piece}</span><span class="vh">, {says(s)}</span>
      </button>
    </li>
  {/each}
</ol>
{#if shown}
  <p class="more"><strong>{shown.state === 'built' ? 'You earned this by learning' : 'Earn it by learning'}: {shown.concept}.</strong> {shown.why} <span class="hint">Want a different path? Tell your teacher.</span></p>
{/if}

<style>
  ol { display: flex; gap: 0.4rem; overflow-x: auto; padding: 0.7rem 0 0.2rem; scrollbar-width: none; }
  li { flex: 1 0 9rem; max-width: 18rem; min-width: 0; }
  button { width: 100%; min-height: 44px; display: flex; align-items: center; gap: 0.5rem; padding: 0.3rem 0.8rem; border-radius: 12px; border-color: transparent; background: #2b4a43; color: #c5d5cf; text-align: left; font-size: 0.92rem; line-height: 1.2; }
  button:hover:not(:disabled) { background: #37594f; }
  .piece { display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
  .mark { flex: none; width: 1.4rem; text-align: center; font-size: 1.05rem; }
  .now button { border-color: var(--sun); color: #fff; }
  .built button { background: var(--sun); color: var(--ink); }
  .built button:hover:not(:disabled) { background: #f5b51f; }
  .more { padding: 0.6rem 0.2rem 0.2rem; font-size: 0.95rem; max-width: 60rem; }
  .hint { color: #c5d5cf; }
</style>
