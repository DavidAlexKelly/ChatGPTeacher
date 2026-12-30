<script lang="ts">
  import type { KidMake } from '../lib/types'
  import { when } from '../lib/when'
  let { m, nickname }: { m: KidMake; nickname: string } = $props()
  const WHO = $derived({ child: nickname, helper: 'AI helper', app: 'App' })
</script>

<section class="card stack tight">
  <p class="small soft">The helper gives hints, never the answer. It can also have new parts made.</p>
  {#each m.talk as t (t.id)}
    <article class={['turn', t.who, t.status]}>
      <p class="small soft">{WHO[t.who]} · {when(t.created)}</p>
      <p class="said">{t.said.text}</p>
      {#if t.said.example.length}<pre>{t.said.example.join('\n')}</pre>{/if}
      {#if t.said.made}<p class="small"><strong>Asked for something new:</strong> {t.said.made}</p>{/if}
      {#if t.said.seen}<details class="small"><summary>What happened when they last played</summary><p class="said">{t.said.seen}</p></details>{/if}
      {#if t.status === 'blocked'}<p class="small"><strong>Blocked: the child never saw this.</strong> {t.reason}</p>{:else if t.status === 'flagged'}<p class="small"><strong>Raised a concern.</strong></p>{/if}
    </article>
  {:else}<p class="soft">They haven't asked for help.</p>{/each}
</section>

<style>
  .turn { border-left: 5px solid var(--line); padding-left: 0.8rem; display: grid; gap: 0.3rem; min-width: 0; }
  .helper { border-color: var(--leaf); }
  .child { border-color: var(--ink); }
  .app { border-color: var(--sun); }
  .blocked, .flagged { border-color: var(--alarm); background: var(--alarm-pale); padding-block: 0.5rem; }
  pre { margin: 0; overflow-x: auto; background: var(--paper); border-radius: 8px; padding: 0.6rem; font: inherit; font-size: 0.9rem; white-space: pre; }
</style>
