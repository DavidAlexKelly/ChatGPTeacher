<script lang="ts">
  let { title, lines, fresh }: { title: string; lines: { code: string; note: string }[]; fresh: boolean } = $props()
  // Each line types itself after the one before. Only the first time.
  // svelte-ignore state_referenced_locally
  const typing = fresh
  let starts = $derived(lines.reduce<number[]>((all, l) => [...all, all.at(-1)! + 0.15 + l.code.length * 0.018], [0.2]))
</script>

<figure>
  {#if title}<figcaption>{title}</figcaption>{/if}
  <div class="scroll">
    {#each lines as l, i (i)}
      <div class="line">
        <code class={{ typing }} style:animation-delay="{starts[i]}s" style:animation-duration="{Math.max(0.1, l.code.length * 0.018)}s">{l.code || ' '}</code>
        {#if l.note}<span class={{ typing: typing }} style:animation-delay="{starts[i + 1]}s" style:animation-duration="0.2s">{l.note}</span>{/if}
      </div>
    {/each}
  </div>
</figure>

<style>
  figure { margin: 0; background: var(--ink); color: #e9f3ee; border-radius: var(--round); padding: 0.75rem 0; min-width: 0; }
  figcaption { padding: 0 1rem 0.4rem; font-weight: 650; font-size: 0.9rem; color: var(--sun); }
  .scroll { overflow-x: auto; padding: 0 1rem; }
  .line { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 1rem; padding: 0.1rem 0; }
  code { white-space: pre; font-size: 0.86rem; }
  span { color: #a9c6bb; font-size: 0.82rem; }
  .typing { animation: type linear both; }
  @keyframes type { from { clip-path: inset(0 100% 0 0); } to { clip-path: inset(0 0 0 0); } }
</style>
