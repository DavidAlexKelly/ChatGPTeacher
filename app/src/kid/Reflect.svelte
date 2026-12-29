<script lang="ts">
  import { Draft } from '../lib/api.svelte'
  import { kid } from '../lib/kid.svelte'
  import { SURE } from '../lib/stages'
  import type { KidProject, KidState } from '../lib/types'
  import ScoreChart from './ScoreChart.svelte'
  let { p, history }: { p: KidProject; history: KidState['quiz_history'] } = $props()
  // svelte-ignore state_referenced_locally
  const r = p.reflection
  // svelte-ignore state_referenced_locally
  const worked = new Draft(`${p.id}:worked`, r.what_worked)
  // svelte-ignore state_referenced_locally
  const hard = new Draft(`${p.id}:hard`, r.what_was_hard)
  // svelte-ignore state_referenced_locally
  const next = new Draft(`${p.id}:next`, r.next_time)
  let changed = $derived(worked.v.trim() !== p.reflection.what_worked || hard.v.trim() !== p.reflection.what_was_hard || next.v.trim() !== p.reflection.next_time)

  async function save() {
    if (await kid.act('save_reflection', { what_worked: worked.v, what_was_hard: hard.v, next_time: next.v })) {
      worked.clear(p.reflection.what_worked)
      hard.clear(p.reflection.what_was_hard)
      next.clear(p.reflection.next_time)
    }
  }
</script>

<section class="card stack">
  <h2>Look back at what you guessed</h2>
  <ul class="stack tight">
    {#each p.guesses as g (g.text)}<li class="item">{g.text} <span class="tag">{SURE[g.confidence]}</span></li>{/each}
  </ul>
  {#if history.length}<ScoreChart {history} />{/if}
</section>
<div class="card stack">
  <label>What helped you learn this? <textarea bind:value={worked.v} maxlength="600"></textarea></label>
  <label>What was hard? <textarea bind:value={hard.v} maxlength="600"></textarea></label>
  <label>One thing I'll do differently next time <textarea bind:value={next.v} maxlength="600" placeholder="On day one, I'll…"></textarea></label>
  <div><button class="go" disabled={!changed || !!kid.busy} onclick={save}>{changed ? 'Save' : 'Saved'}</button></div>
</div>
