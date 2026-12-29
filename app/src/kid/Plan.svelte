<script lang="ts">
  import { Draft } from '../lib/api.svelte'
  import { kid } from '../lib/kid.svelte'
  import type { KidProject } from '../lib/types'
  import Approval from './Approval.svelte'
  let { p }: { p: KidProject } = $props()
  // One source per line keeps the draft simple; the server gets a list.
  // svelte-ignore state_referenced_locally
  const sources = new Draft(`${p.id}:sources`, p.plan.sources.join('\n'))
  // svelte-ignore state_referenced_locally
  const method = new Draft(`${p.id}:method`, p.plan.method)
  let list = $derived(sources.v.split('\n').map((s) => s.trim()).filter(Boolean))
  let changed = $derived(list.join('\n') !== p.plan.sources.join('\n') || method.v.trim() !== p.plan.method)
  let saved = $derived(!!p.plan.method)

  async function save() {
    if (await kid.act('save_plan', { sources: list, method: method.v })) {
      sources.clear(p.plan.sources.join('\n'))
      method.clear(p.plan.method)
    }
  }
</script>

<div class="card stack">
  <label><span>Where will you look? <span class="soft small">One on each line</span></span>
    <textarea bind:value={sources.v} maxlength="600" placeholder={'A book from the library\nMy aunt, who is a nurse'}></textarea>
  </label>
  <label>What will you do with them?
    <textarea bind:value={method.v} maxlength="900" placeholder="First I'll… then I'll… To remember it I'll…"></textarea>
  </label>
  {#if !changed}<Approval a={p.plan.approval} what="plan" />{/if}
  {#if saved && !changed && p.plan.revisions === 0}
    <p class="notice">First version saved. Now tell the coach about it, and make at least one thing better.</p>
  {/if}
  <div class="row">
    {#if changed}<button class="go" disabled={!!kid.busy || !list.length || !method.v.trim()} onclick={save}>{saved ? 'Save better plan' : 'Save plan'}</button>
    {:else if saved && p.plan.revisions > 0 && p.plan.approval.state !== 'waiting' && p.plan.approval.state !== 'approved'}
      <button class="go" disabled={!!kid.busy} onclick={() => kid.act('submit_plan')}>Send to my mentor</button>
    {/if}
    {#if p.plan.revisions}<span class="soft small">Improved {p.plan.revisions} {p.plan.revisions === 1 ? 'time' : 'times'}</span>{/if}
  </div>
</div>
