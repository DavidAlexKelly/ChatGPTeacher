<script lang="ts">
  import { kid } from '../lib/kid.svelte'
  import { STAGES, stageAt } from '../lib/stages'
  import type { KidProject } from '../lib/types'
  let { p }: { p: KidProject } = $props()
  let next = $derived(STAGES[stageAt(p.stage) + 1])
</script>

<section class={['card stack', { ready: p.ready }]} aria-label="To move on">
  <h2>{p.ready ? "You're ready to move on" : 'To move on'}</h2>
  <ul class="stack tight">
    {#each p.needs as n (n.text)}
      <li class={{ done: n.done }}>
        <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><circle cx="12" cy="12" r="10" />{#if n.done}<path d="M7 12.5l3.5 3.5L17 9" />{/if}</svg>
        <span>{n.text}<span class="vh">{n.done ? ' (done)' : ' (still to do)'}</span></span>
      </li>
    {/each}
  </ul>
  <div><button class="sun" disabled={!p.ready || !!kid.busy} onclick={() => kid.send('/advance', { from: p.stage })}>{next ? `Go to ${next.name}` : 'Finish my project'}</button></div>
</section>

<style>
  .ready { background: var(--leaf-pale); }
  li { display: flex; gap: 0.6rem; align-items: flex-start; }
  svg { flex: none; fill: none; stroke: var(--soft); stroke-width: 2; }
  .done svg { fill: var(--leaf); stroke: var(--leaf); }
  .done path { stroke: #fff; stroke-width: 2.6; stroke-linecap: round; stroke-linejoin: round; }
  .done { color: var(--soft); }
</style>
