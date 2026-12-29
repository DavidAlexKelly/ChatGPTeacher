<script lang="ts">
  import { Draft } from '../lib/api.svelte'
  import { kid } from '../lib/kid.svelte'
  import type { KidProject, Note, Verdict } from '../lib/types'
  let { p }: { p: KidProject } = $props()

  // svelte-ignore state_referenced_locally
  const note = new Draft(`${p.id}:note`)
  let source = $state('')
  let other = $state('')
  let gap = $state<number | null>(null)
  let editing = $state<Note | null>(null)
  let edited = $state('')

  let picked = $derived(source || p.plan.sources[0] || 'other')
  let gapItem = $derived(p.gaps.find((g) => g.id === gap))

  async function add(e: SubmitEvent) {
    e.preventDefault()
    const from = picked === 'other' ? other : picked
    if (await kid.act('add_note', { text: note.v, source: from, gap: gapItem?.id ?? null })) {
      note.clear()
      gap = null
    }
  }
  async function saveEdit() {
    if (editing && (await kid.act('edit_note', { id: editing.id, text: edited }))) editing = null
  }

  // Checking something the AI said.
  let claims = $derived(p.messages.filter((m) => m.checkable && !p.claims.some((c) => c.message_id === m.id)))
  let checking = $state<number | null>(null)
  let claim = $state('')
  let checkedIn = $state('')
  let verdict = $state<Verdict | ''>('')
  const VERDICTS: [Verdict, string][] = [['true', 'True'], ['partly_true', 'Partly true'], ['false', 'Not true']]
  async function saveCheck(e: SubmitEvent) {
    e.preventDefault()
    if (await kid.act('check_claim', { message_id: checking, claim, checked_in: checkedIn, verdict })) {
      checking = null
      claim = checkedIn = verdict = ''
    }
  }
</script>

{#if p.gaps.length}
  <section class="card stack gaps">
    <h2>Your quiz found some gaps</h2>
    <p>That's what quizzes are for. Look each one up again and write a new note about it.</p>
    <ul class="stack tight">
      {#each p.gaps as g (g.id)}
        <li class="item stack tight">
          <strong>{g.question}</strong>
          {#if g.feedback}<span class="soft">{g.feedback}</span>{/if}
          <div><button class="small" aria-pressed={gap === g.id} onclick={() => { gap = g.id; document.getElementById('note')?.focus() }}>Write a note for this</button></div>
        </li>
      {/each}
    </ul>
  </section>
{/if}

<section class="card stack">
  <h2>My notes</h2>
  <form class="stack tight" onsubmit={add}>
    {#if gapItem}<p class="notice small">For the gap: {gapItem.question} <button type="button" class="link" onclick={() => (gap = null)}>Cancel</button></p>{/if}
    <textarea id="note" bind:value={note.v} maxlength="1200" aria-label="New note" placeholder="Close the book, then write what you found out in your own words."></textarea>
    <div class="from">
      <label>Where did you find it?
        <select value={picked} onchange={(e) => (source = e.currentTarget.value)}>
          {#each p.plan.sources as s (s)}<option>{s}</option>{/each}
          <option value="other">Somewhere else</option>
        </select>
      </label>
      {#if picked === 'other'}<label>Where? <input bind:value={other} maxlength="200" /></label>{/if}
    </div>
    <div><button class="go" disabled={!note.v.trim() || !!kid.busy}>Add note</button></div>
  </form>
  <ul class="stack tight">
    {#each [...p.notes].reverse() as n (n.id)}
      <li class="item stack tight">
        {#if editing?.id === n.id}
          <textarea bind:value={edited} aria-label="Edit note" maxlength="1200"></textarea>
          <div class="row"><button class="small go" disabled={!!kid.busy} onclick={saveEdit}>Save</button><button class="small" onclick={() => (editing = null)}>Cancel</button></div>
        {:else}
          <p class="said">{n.text}</p>
          {#if n.copied}<p class="notice small">This sounds a lot like the AI. Say it the way you'd tell a friend, and it'll count.</p>{/if}
          <div class="row between small"><span class="soft">From: {n.source}</span><span><button class="link" onclick={() => { editing = n; edited = n.text }}>Edit</button><button class="link" onclick={() => kid.act('remove_note', { id: n.id })}>Remove</button></span></div>
        {/if}
      </li>
    {/each}
  </ul>
</section>

<section class="card stack">
  <h2>Check the AI</h2>
  <p class="soft">AI can sound sure and still be wrong. Pick something it told you and look it up somewhere else.</p>
  {#each p.claims as c (c.message_id)}
    <p class="item"><strong>{VERDICTS.find((v) => v[0] === c.verdict)?.[1]}:</strong> {c.claim} <span class="soft small">Checked in {c.checked_in}</span></p>
  {/each}
  {#if checking !== null}
    <form class="stack tight" onsubmit={saveCheck}>
      <label>What did it claim? <textarea bind:value={claim} maxlength="400"></textarea></label>
      <label>Where did you check? <input bind:value={checkedIn} maxlength="200" /></label>
      <fieldset class="row">
        <legend>So, is it true?</legend>
        {#each VERDICTS as [v, name] (v)}<label class="pick"><input type="radio" name="verdict" value={v} bind:group={verdict} /> {name}</label>{/each}
      </fieldset>
      <div class="row"><button class="go" disabled={!verdict || !claim.trim() || !checkedIn.trim() || !!kid.busy}>Save check</button><button type="button" onclick={() => (checking = null)}>Cancel</button></div>
    </form>
  {:else if claims.length}
    <label>Something it told me
      <select onchange={(e) => { checking = Number(e.currentTarget.value); claim = '' }}>
        <option value="">Choose one…</option>
        {#each claims as m (m.id)}<option value={m.id}>{m.text.length > 90 ? `${m.text.slice(0, 90)}…` : m.text}</option>{/each}
      </select>
    </label>
  {:else}
    <p class="soft small">Chat with the coach first, then come back here.</p>
  {/if}
</section>

<style>
  .gaps { background: var(--sun-pale); }
  .gaps .item { background: #fff; }
  .from { display: grid; grid-template-columns: repeat(auto-fit, minmax(14rem, 1fr)); gap: 0.75rem; }
  .from label { font-weight: 400; }
  fieldset { border: 0; padding: 0; margin: 0; }
  legend { font-weight: 650; padding: 0; margin-bottom: 0.3rem; }
  .pick { display: flex; align-items: center; min-height: 44px; font-weight: 400; margin-right: 0.8rem; }
  .pick input { width: 22px; height: 22px; accent-color: var(--leaf); }
</style>
