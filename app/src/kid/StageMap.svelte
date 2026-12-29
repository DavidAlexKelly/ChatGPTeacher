<script lang="ts">
  import { STAGES, stageAt } from '../lib/stages'
  import type { Stage } from '../lib/types'
  let { stage }: { stage: Stage } = $props()
  let at = $derived(stageAt(stage))
</script>

<ol aria-label="Your eight steps">
  {#each STAGES as s, i (s.id)}
    <li class={{ done: i < at, here: i === at }} aria-current={i === at ? 'step' : undefined}>
      <span class="dot">{#if i < at}<svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true"><path d="M4 11l4 4 8-9" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" /></svg><span class="vh">Done:</span>{:else}{i + 1}{/if}</span>
      <span class="name">{s.name}</span>
    </li>
  {/each}
</ol>

<style>
  ol { display: grid; grid-template-columns: repeat(8, minmax(0, 1fr)); max-width: 78rem; margin: 0.6rem auto 0.2rem; }
  li { position: relative; display: grid; justify-items: center; gap: 0.15rem; font-size: 0.85rem; color: #b9cdc4; }
  li + li::before { content: ''; position: absolute; top: 16px; right: calc(50% + 17px); width: calc(100% - 34px); height: 4px; background: #37564e; }
  li.done::before, li.here::before { background: var(--sun) !important; }
  .dot { display: grid; place-items: center; width: 34px; height: 34px; border-radius: 50%; border: 3px solid #37564e; font-weight: 700; }
  .done .dot { background: var(--sun); border-color: var(--sun); color: var(--ink); }
  .here { color: #fff; font-weight: 700; }
  .here .dot { background: #fff; border-color: var(--sun); color: var(--ink); }
  @media (max-width: 640px) {
    li:not(.here) .name { display: none; }
    .name { white-space: nowrap; }
    ol { padding-bottom: 1.4rem; }
    .here .name { position: absolute; top: 36px; }
    li:first-child .name { left: 0; }
    li:last-child .name { right: 0; }
  }
</style>
