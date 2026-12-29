<script lang="ts">
  import { Draft } from '../lib/api.svelte'
  import { kid } from '../lib/kid.svelte'
  import type { KidProject } from '../lib/types'
  import Approval from './Approval.svelte'
  let { p }: { p: KidProject } = $props()
  // svelte-ignore state_referenced_locally
  const q = new Draft(`${p.id}:question`, p.question)
  let changed = $derived(q.v.trim() !== p.question)

  async function save() {
    if (changed && !(await kid.act('set_question', { text: q.v }))) return
    if (await kid.act('submit_question')) q.clear(p.question)
  }
</script>

<div class="card stack">
  <label>My question
    <textarea bind:value={q.v} maxlength="300" placeholder="Why…? How…? What would happen if…?"></textarea>
  </label>
  {#if !changed}<Approval a={p.question_approval} what="question" />{/if}
  {#if changed || p.question_approval.state === 'not_asked' || p.question_approval.state === 'changes_asked'}
    <div><button class="go" disabled={!q.v.trim() || !!kid.busy} onclick={save}>Send to my mentor</button></div>
  {/if}
  <details>
    <summary>What makes a good question?</summary>
    <ul class="soft stack tight">
      <li>It needs digging. One quick search can't answer it.</li>
      <li>It's small enough to finish in a few weeks.</li>
      <li>You'd want to know even if nobody asked you to.</li>
    </ul>
  </details>
</div>

<style>
  textarea { font-size: 1.2rem; }
  summary { cursor: pointer; min-height: 40px; display: list-item; padding-top: 0.4rem; font-weight: 650; }
</style>
