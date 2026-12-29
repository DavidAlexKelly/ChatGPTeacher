<script lang="ts">
  import { Draft } from '../lib/api.svelte'
  import { kid } from '../lib/kid.svelte'
  import type { Block, QuestionType } from '../lib/types'
  import Words from './Words.svelte'

  const NAMES: Record<QuestionType, string> = {
    none: '', words: 'What does it mean?', data_type: 'What type is it?', predict: 'What will it do?', gap: 'Fill the gap', bug: 'Spot the bug',
    order: 'Put it in order', effect: 'What would change?', scenario: 'What if…', explain: 'In your own words', decision: 'You decide',
  }

  let { b, turn, open }: { b: Block; turn: number; open: boolean } = $props()
  // svelte-ignore state_referenced_locally
  const text = new Draft(`answer:${turn}`)
  /** For order and match: which option is in each place. */
  // svelte-ignore state_referenced_locally
  let places = $state<(number | null)[]>((b.options ?? []).map(() => null))
  let options = $derived(b.options ?? [])
  let next = $derived(places.indexOf(null))
  let sent = $state(-1)
  let can = $derived(open && !kid.busy)

  async function answer(picks: number[], written = '') {
    if (await kid.send('/answer', { turn, picks, text: written })) text.clear()
    sent = -1
  }
  const put = (i: number) => { if (next >= 0) places[next] = i }
</script>

<div class={['q', { open }]}>
  {#if b.question && NAMES[b.question]}<p class="type">{NAMES[b.question]}</p>{/if}
  <p class="ask said"><Words t={b.text} /></p>
  {#if b.kind === 'choose'}
    <div class="stack tight" role="group" aria-label={b.text}>
      {#each options as o, i (i)}
        {const mine = $derived(b.answer?.given[0] === o)}
        <button class={['option', { mine, right: mine && b.answer?.correct, wrong: mine && b.answer?.correct === false, sent: sent === i }]} disabled={!can} onclick={() => { sent = i; void answer([i]) }}><Words t={o} /></button>
      {/each}
    </div>
  {:else if b.kind === 'write'}
    {#if b.answer}<p class="given said">{b.answer.given[0]}</p>
    {:else if open}
      <form class="stack tight" onsubmit={(e) => { e.preventDefault(); void answer([], text.v) }}>
        <textarea bind:value={text.v} maxlength="2000" aria-label="Your answer" placeholder="In your own words…"></textarea>
        <div><button class="go" disabled={!can || !text.v.trim()}>That's my answer</button></div>
      </form>
    {/if}
  {:else if b.answer}
    <ol class="given">{#each b.answer.given as g, i (i)}<li>{b.kind === 'order' ? `${i + 1}. ` : ''}<Words t={g} /></li>{/each}</ol>
  {:else if open}
    <ol class="places">
      {#each places as p, i (i)}
        <li class={{ next: i === next }}>
          <span class="label"><Words t={b.kind === 'match' ? (b.left?.[i] ?? '') : String(i + 1)} /></span>
          {#if p === null}<span class="gap">{i === next ? 'Tap one below' : ''}</span>
          {:else}<button class="small chip" aria-label="Take back: {options[p]}" onclick={() => (places[i] = null)}><Words t={options[p]} /></button>{/if}
        </li>
      {/each}
    </ol>
    {#if next < 0}
      <div><button class="go" disabled={!can} onclick={() => answer(places as number[])}>Check it</button></div>
    {:else}
      <div class="row">
        <!-- Used ones keep their place, so the rest don't move under a finger. -->
        {#each options as o, i (i)}<button class={['small chip', { used: places.includes(i) }]} disabled={!can || places.includes(i)} onclick={() => put(i)}><Words t={o} /></button>{/each}
      </div>
    {/if}
  {/if}
  {#if b.answer}
    {#if b.answer.correct !== null}<p class={['mark', b.answer.correct ? 'yes' : 'no']}><strong>{b.answer.correct ? 'Yes!' : 'Not quite.'}</strong> <Words t={b.answer.reply} /></p>
    {:else if b.answer.reply}<p class="mark yes"><Words t={b.answer.reply} /></p>{/if}
  {/if}
</div>

<style>
  .q { border: 2px solid var(--line); border-radius: 18px; padding: 0.9rem; display: grid; gap: 0.7rem; }
  .q.open { border-color: var(--sun); box-shadow: 0 0 0 3px var(--sun-pale); }
  .type { justify-self: start; padding: 0.1rem 0.7rem; border-radius: 999px; background: var(--sun-pale); font-size: 0.82rem; font-weight: 650; }
  .ask { font-weight: 650; font-size: 1.05rem; }
  .option { width: 100%; border-radius: var(--round); border-color: var(--line); text-align: left; font-weight: 500; line-height: 1.35; padding-block: 0.6rem; }
  .option.sent, .option.mine { border-color: var(--ink); opacity: 1; font-weight: 650; }
  .option.right { background: var(--leaf); border-color: var(--leaf); color: #fff; }
  .option.wrong { background: var(--alarm-pale); border-color: var(--alarm); }
  .places { display: grid; gap: 0.4rem; }
  .places li { display: grid; grid-template-columns: minmax(2rem, auto) 1fr; gap: 0.7rem; align-items: center; min-height: 48px; padding: 0.2rem 0.6rem; border-radius: var(--round); background: var(--paper); }
  .places .next { box-shadow: inset 0 0 0 2px var(--sun); }
  .label { font-weight: 650; overflow-wrap: anywhere; }
  .gap { color: var(--soft); }
  .chip { border-radius: 12px; text-align: left; font-weight: 500; line-height: 1.25; }
  .used { visibility: hidden; }
  .given { background: var(--paper); border-radius: var(--round); padding: 0.6rem 0.9rem; }
  .mark { border-radius: var(--round); padding: 0.6rem 0.9rem; }
  .yes { background: var(--leaf-pale); }
  .no { background: var(--sun-pale); }
</style>
