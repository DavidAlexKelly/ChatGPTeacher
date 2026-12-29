<script lang="ts">
  import { percent, STAGES, stageAt, SURE } from '../lib/stages'
  import type { KidDetail } from '../lib/types'
  let { p }: { p: KidDetail['projects'][number] } = $props()
  let w = $derived(p.work)
  const VERDICT = { true: 'True', partly_true: 'Partly true', false: 'Not true' }
</script>

<section class="card stack">
  <h2>{w.finished ? 'Finished' : `${STAGES[stageAt(w.stage)].name}: what's left`}</h2>
  {#if !w.finished}<ul>{#each p.needs as n (n.text)}<li>{n.done ? '✓' : '○'} {n.text}</li>{/each}</ul>{/if}
  <dl>
    <dt>Question</dt><dd>{w.question || 'Not written yet'}</dd>
    {#if w.knows.length}<dt>Thought they knew</dt><dd>{#each w.knows as k (k.text)}<p>{k.text} <span class="tag">{SURE[k.confidence]}</span></p>{/each}</dd>{/if}
    {#if w.guesses.length}<dt>Guessed</dt><dd>{#each w.guesses as k (k.text)}<p>{k.text} <span class="tag">{SURE[k.confidence]}</span></p>{/each}</dd>{/if}
    {#if w.plan.method}<dt>Plan</dt><dd><p>{w.plan.sources.join(', ')}</p><p class="said">{w.plan.method}</p></dd>{/if}
    {#if w.ladder.attempts.length}<dt>Tried so far</dt><dd>{#each w.ladder.attempts as a (a)}<p>{a}</p>{/each}</dd>{/if}
    {#if p.gaps.length}<dt>Open gaps</dt><dd>{#each p.gaps as g (g)}<p>{g}</p>{/each}</dd>{/if}
    {#if w.notes.length}<dt>Notes</dt><dd>{#each w.notes as n (n.id)}<p class="said">{n.text} <span class="soft small">{n.source}</span> {#if n.copied}<span class="tag wait">Reads like the AI</span>{/if}</p>{/each}</dd>{/if}
    {#if w.claims.length}<dt>Checked the AI</dt><dd>{#each w.claims as c (c.message_id)}<p>{VERDICT[c.verdict]}: {c.claim} <span class="soft small">{c.checked_in}</span></p>{/each}</dd>{/if}
    {#if w.quizzes.length}<dt>Quizzes</dt><dd>{#each w.quizzes as q, i (i)}<p>Guessed {q.predicted}%, got {percent(q) === null ? 'no mark yet' : `${percent(q)}%`}</p>{/each}</dd>{/if}
    {#if w.teaching.answered.length}<dt>Taught Pip</dt><dd>{#each w.teaching.answered as x, i (i)}<p><em>{x.question}</em><br />{x.answer}</p>{/each}</dd>{/if}
    {#if w.talk}<dt>Talk</dt><dd>Facts {w.talk.accuracy}, depth {w.talk.depth}, questions {w.talk.answering}, knows limits {w.talk.knows_limits} (each out of 4){#if w.talk.comment}<p class="said">{w.talk.comment}</p>{/if}</dd>{/if}
    {#if w.reflection.what_worked}<dt>Reflection</dt><dd><p>Helped: {w.reflection.what_worked}</p><p>Hard: {w.reflection.what_was_hard}</p><p>Next time: {w.reflection.next_time}</p></dd>{/if}
  </dl>
</section>

<style>
  dl { display: grid; grid-template-columns: 10rem minmax(0, 1fr); gap: 0.9rem 1rem; margin: 0; }
  dt { font-weight: 650; }
  dd { margin: 0; display: grid; gap: 0.5rem; overflow-wrap: anywhere; }
  @media (max-width: 640px) { dl { grid-template-columns: 1fr; gap: 0.3rem; } dd { margin-bottom: 0.7rem; } }
</style>
