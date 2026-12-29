<script lang="ts">
  import { Draft } from '../lib/api.svelte'
  import { kid } from '../lib/kid.svelte'
  import { percent } from '../lib/stages'
  import type { KidProject } from '../lib/types'
  import QuizResult from './QuizResult.svelte'
  let { p, pass }: { p: KidProject; pass: number } = $props()

  let last = $derived(p.quizzes.at(-1))
  let got = $derived(last ? percent(last) : null)
  let marking = $derived(!!last && !p.notes_hidden && got === null)
  let guess = $state(50)
  let answers = $derived(p.notes_hidden && last ? last.items.map((i) => new Draft(`${p.id}:quiz:${i.id}`)) : [])

  async function submit(e: SubmitEvent) {
    e.preventDefault()
    const mine = answers
    if (await kid.send('/quiz/submit', { answers: mine.map((a) => a.v) })) mine.forEach((a) => a.clear())
  }
</script>

{#if p.notes_hidden && last}
  <form class="stack" onsubmit={submit}>
    <p class="notice">Your notes are hidden. Answer from memory, in your own words. "I don't remember" is an honest answer, and it helps.</p>
    {#each last.items as item, i (item.id)}
      <label class="card">{i + 1}. {item.question}
        {#if answers[i]}<textarea bind:value={answers[i].v} maxlength="1200"></textarea>{/if}
      </label>
    {/each}
    <div><button class="go" disabled={!!kid.busy || answers.some((a) => !a.v.trim())}>{kid.busy ? 'Marking…' : 'Hand it in'}</button></div>
  </form>
{:else if marking}
  <div class="card stack">
    <h2>Handed in!</h2>
    <p>Your quiz hasn't been marked yet. Try again in a moment, or ask your mentor to mark it.</p>
    <div><button class="go" disabled={!!kid.busy} onclick={() => kid.send('/quiz/mark')}>{kid.busy ? 'Marking…' : 'Try marking again'}</button></div>
  </div>
{:else}
  {#if last && got !== null && got >= pass && !p.needs_new_quiz}
    <QuizResult quiz={last} />
  {:else}
    <div class="card stack">
      <h2>First, guess your score</h2>
      <p class="soft">Most people guess too high. Getting this guess right is a skill, and it tells you when you've studied enough.</p>
      <label><span>I think I'll get <strong class="big">{guess}%</strong></span>
        <input type="range" min="0" max="100" step="5" bind:value={guess} aria-valuetext="{guess} percent" /></label>
      <p>When you start, your notes, journal and coach are hidden until you hand it in.</p>
      <div><button class="go" disabled={!!kid.busy} onclick={() => kid.send('/quiz/start', { predicted: guess })}>{kid.busy ? 'Making your quiz…' : 'Hide my notes and start'}</button></div>
    </div>
  {/if}
{/if}

<style>.big { font-size: 1.6rem; }</style>
