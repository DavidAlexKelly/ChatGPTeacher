<script lang="ts">
  import { api, Draft } from '../lib/api.svelte'
  import type { Kid, Note } from '../lib/types'
  import { when } from '../lib/when'

  let { notes, kid }: { notes: Note[]; kid: Kid | null } = $props()
  // svelte-ignore state_referenced_locally
  const text = new Draft(`note:${kid?.id ?? 'all'}`)
  let everyone = $state(false)
  let error = $state('')
  let busy = $state(false)

  // The list refreshes by itself: the server tells every open screen.
  async function run(work: () => Promise<unknown>) {
    if (busy) return
    busy = true
    error = ''
    try { await work() } catch (e) { error = (e as Error).message } finally { busy = false }
  }
  const add = (e: SubmitEvent) => {
    e.preventDefault()
    void run(async () => {
      await api('POST', '/mentor/notes', { kid_id: everyone || !kid ? null : kid.id, text: text.v })
      text.clear()
    })
  }
</script>

<section class="card stack">
  <form class="stack tight" onsubmit={add}>
    <label>{kid ? `Tell the AI teacher something about teaching ${kid.nickname}` : 'Tell the AI teacher something about everyone'}
      <textarea bind:value={text.v} maxlength="600" required placeholder="Focus more on loops. / We're doing space at school, so work it in. / Shorter explanations, please."></textarea>
    </label>
    {#if error}<p class="alarm" role="alert">{error}</p>{/if}
    <div class="row">
      <button class="go" disabled={busy || !text.v.trim()}>Add note</button>
      {#if kid}<label class="check"><input type="checkbox" bind:checked={everyone} /> For everyone, not just {kid.nickname}</label>{/if}
    </div>
    <p class="small soft">The AI uses it from its next reply. Leave out real names: notes are sent to the AI.</p>
  </form>
  <ul class="stack tight">
    {#each notes as n (n.id)}
      <li class={['item row between', { off: !n.active }]}>
        <div class="what"><span class="said">{n.text}</span><br /><span class="small soft">{kid && n.kid_id === null ? 'For everyone. ' : ''}{n.mentor}, {when(n.created)}. {n.used ? `Used in ${n.used} ${n.used === 1 ? 'reply' : 'replies'}` : 'Not used yet'}{n.active ? '' : '. Switched off'}</span></div>
        <button class="small" disabled={busy} onclick={() => run(() => api('POST', `/mentor/notes/${n.id}`, { active: !n.active }))}>{n.active ? 'Switch off' : 'Switch on'}</button>
      </li>
    {:else}<li class="soft">No notes yet.</li>{/each}
  </ul>
</section>

<style>
  .check { display: flex; align-items: center; gap: 0.5rem; font-weight: 400; min-height: 44px; }
  .check input { width: 1.3rem; height: 1.3rem; accent-color: var(--leaf); }
  .what { flex: 1 1 14rem; }
  .off .said { color: var(--soft); text-decoration: line-through; }
</style>
