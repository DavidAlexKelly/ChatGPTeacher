<script lang="ts">
  // The one thing this kid needs from a mentor right now, if there is one.
  import { api } from '../lib/api.svelte'
  import { percent } from '../lib/stages'
  import type { KidDetail } from '../lib/types'
  let { id, p, busy, send }: { id: number; p: KidDetail['projects'][number]; busy: boolean; send: (path: string, body: unknown) => Promise<boolean> } = $props()

  let feedback = $state('')
  let scores = $state<Record<string, number>>({})
  let comment = $state('')
  let ideas = $state<string[]>([])
  let ideasError = $state('')
  let thinking = $state(false)

  let w = $derived(p.work)
  let approving = $derived(p.waiting.includes('question') ? 'question' : p.waiting.includes('plan') ? 'plan' : null)
  let quiz = $derived(w.quizzes.at(-1))
  let remark = $derived(!!quiz && quiz.items.every((i) => i.answer !== null) && (w.stage === 'recall' || (w.stage === 'investigate' && percent(quiz) !== null)))

  const RUBRIC = [
    ['accuracy', 'Got the facts right'], ['depth', 'Explained why, not just what'],
    ['answering', 'Handled live questions'], ['knows_limits', "Knew what they don't know"],
  ] as const
  const LEVELS = ['Not yet', 'Getting there', 'Good', 'Excellent']

  async function decide(ok: boolean) {
    if (await send('/decide', { what: approving, ok, feedback })) feedback = ''
  }
  async function suggest() {
    thinking = true
    ideasError = ''
    try {
      ideas = (await api<{ questions: string[] }>('POST', `/mentor/kids/${id}/talk-questions`)).questions
    } catch (e) {
      ideasError = (e as Error).message
    }
    thinking = false
  }
</script>

{#if approving}
  <section class="card stack now">
    <h2>{approving === 'question' ? 'Is this a good question?' : 'Is this plan ready?'}</h2>
    {#if approving === 'question'}<p class="big">{w.question}</p>
    {:else}
      <ul class="stack tight">{#each w.plan.sources as s (s)}<li class="item">{s}</li>{/each}</ul>
      <p class="said">{w.plan.method}</p>
      <p class="soft small">Improved {w.plan.revisions} {w.plan.revisions === 1 ? 'time' : 'times'} so far.</p>
    {/if}
    <label>What should change? <span class="soft small">Needed if you don't approve it</span> <textarea bind:value={feedback} maxlength="500"></textarea></label>
    <div class="row"><button class="go" disabled={busy} onclick={() => decide(true)}>Approve</button><button disabled={busy || !feedback.trim()} onclick={() => decide(false)}>Ask for changes</button></div>
  </section>
{:else if w.stage === 'prove'}
  <section class="card stack now">
    <h2>{w.talk ? 'Talk scored' : 'Time for their talk'}</h2>
    <p>Listen first, then ask questions they haven't prepared for. Their AI is switched off.</p>
    <div><button disabled={thinking} onclick={suggest}>{thinking ? 'Thinking…' : 'Suggest questions to ask'}</button></div>
    {#if ideasError}<p class="alarm" role="alert">{ideasError}</p>{/if}
    {#if ideas.length}<ol>{#each ideas as q (q)}<li>{q}</li>{/each}</ol>{/if}
    {#each RUBRIC as [k, name] (k)}
      <fieldset>
        <legend>{name}</legend>
        {#each LEVELS as l, i (l)}<label><input type="radio" name={k} value={i + 1} bind:group={scores[k]} /> {l}</label>{/each}
      </fieldset>
    {/each}
    <label>Something to tell them <textarea bind:value={comment} maxlength="500"></textarea></label>
    <div><button class="go" disabled={busy || RUBRIC.some(([k]) => !scores[k])} onclick={() => send('/score', { ...scores, comment })}>{w.talk ? 'Change score' : 'Save score'}</button></div>
  </section>
{:else if remark && quiz}
  <section class={['card stack', { now: percent(quiz) === null }]}>
    <h2>{percent(quiz) === null ? 'This quiz needs marking' : `Latest quiz: ${percent(quiz)}%, guessed ${quiz.predicted}%`}</h2>
    <p class="soft">Change any mark you disagree with. Yours always counts over the AI's.</p>
    {#each quiz.items as i (i.id)}
      <div class="item stack tight">
        <strong>{i.question}</strong>
        <p class="said">{i.answer}</p>
        <p class="small soft">A good answer covers: {i.key}</p>
        <div class="row" role="group" aria-label="Mark">
          {#each ['Missed', 'Partly', 'Got it'] as l, m (l)}<button class="small" aria-pressed={i.mark === m} disabled={busy} onclick={() => send('/mark', { item_id: i.id, mark: m, feedback: i.feedback })}>{l}</button>{/each}
          {#if i.marked_by_mentor}<span class="small soft">Marked by a mentor</span>{/if}
        </div>
      </div>
    {/each}
  </section>
{/if}

<style>
  .now { border: 3px solid var(--sun); }
  .big { font-size: 1.3rem; font-weight: 650; overflow-wrap: anywhere; }
  ol { list-style: decimal; padding-left: 1.4rem; }
  fieldset { border: 0; padding: 0; margin: 0; display: flex; flex-wrap: wrap; gap: 0 1.1rem; }
  legend { font-weight: 650; padding: 0; }
  fieldset label { display: flex; align-items: center; min-height: 44px; font-weight: 400; }
  input[type='radio'] { width: 22px; height: 22px; accent-color: var(--leaf); }
  button[aria-pressed='true'] { background: var(--ink); color: #fff; }
</style>
