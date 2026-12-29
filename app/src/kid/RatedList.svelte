<script lang="ts">
  import { Draft } from '../lib/api.svelte'
  import { kid } from '../lib/kid.svelte'
  import { SURE } from '../lib/stages'
  import type { KidProject, Rated } from '../lib/types'
  let { p, kind, list, title, hint }: { p: KidProject; kind: 'know' | 'guess'; list: Rated[]; title: string; hint: string } = $props()
  // svelte-ignore state_referenced_locally
  const text = new Draft(`${p.id}:${kind}`)
  let sure = $state(3)

  async function add(e: SubmitEvent) {
    e.preventDefault()
    if (await kid.act(`add_${kind}`, { text: text.v, confidence: sure })) text.clear()
  }
</script>

<section class="card stack">
  <h2>{title}</h2>
  {#if list.length}
    <ul class="stack tight">
      {#each list as r, i (r.text)}
        <li class="item row between"><span class="grow">{r.text}</span><span class="tag">{SURE[r.confidence]}</span><button class="link" onclick={() => kid.act(`remove_${kind}`, { index: i })}>Remove<span class="vh">: {r.text}</span></button></li>
      {/each}
    </ul>
  {/if}
  <form class="stack tight" onsubmit={add}>
    <input bind:value={text.v} maxlength="300" placeholder={hint} aria-label={title} />
    <label class="sure"><span>How sure are you? <strong>{SURE[sure]}</strong></span><input type="range" min="1" max="5" bind:value={sure} aria-valuetext={SURE[sure]} /></label>
    <div><button class="go" disabled={!text.v.trim() || !!kid.busy}>Add</button></div>
  </form>
</section>

<style>
  .grow { flex: 1 1 14rem; }
  .sure { font-weight: 400; max-width: 24rem; }
</style>
