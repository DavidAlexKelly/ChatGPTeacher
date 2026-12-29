<script lang="ts">
  import { untrack } from 'svelte'
  import { api } from '../lib/api.svelte'
  import Confirm from '../lib/Confirm.svelte'
  import { kid } from '../lib/kid.svelte'
  import Sandbox from '../lib/Sandbox.svelte'
  import type { Course } from '../lib/types'
  import { when } from '../lib/when'
  import Source from './Source.svelte'
  import Writing from './Writing.svelte'

  let { c, onlearn }: { c: Course; onlearn: () => void } = $props()
  let tab = $state<'play' | 'code' | 'saves' | 'watch'>('play')
  let html = $state('')
  let loaded = $state(0)
  let runs = $state(0)
  let error = $state('')
  let broke = $state('')
  let won = $state<number | null>(null)

  /** For the middle of a sentence, unless it starts with something like HTML. */
  const low = (t: string) => (/^.[a-z ]/.test(t) ? t[0].toLowerCase() + t.slice(1) : t)
  let save = $derived(c.saves.find((s) => s.id === c.version))
  let step = $derived(c.steps.find((s) => s.id === save?.step))
  let current = $derived(c.steps.find((s) => s.id === c.current))

  $effect(() => {
    const id = c.version
    if (!id || id === loaded) return
    api<{ html: string }>('GET', `/kid/build/${id}`)
      .then((r) => { if (c.version === id) { html = r.html; loaded = id; broke = error = '' } })
      .catch((e) => (error = e.message))
  })

  // Watch it being made, then open it like a present.
  let making = $derived(c.making?.id ?? 0)
  $effect(() => {
    if (making) untrack(() => { tab = 'watch'; won = null })
    else untrack(() => { if (tab === 'watch') tab = 'play' })
  })
  // svelte-ignore state_referenced_locally
  let had = c.saves.length
  $effect(() => {
    const n = c.saves.length
    untrack(() => {
      if (n > had) { won = c.saves.at(-1)!.id; tab = 'play' }
      had = n
    })
  })
</script>

<div class="card project">
  <div class="tabs" role="group" aria-label="Show">
    {#if c.making}<button class="small" aria-pressed={tab === 'watch'} onclick={() => (tab = 'watch')}>Being built</button>{/if}
    <button class="small" aria-pressed={tab === 'play'} onclick={() => (tab = 'play')}>Play</button>
    <button class="small" aria-pressed={tab === 'code'} disabled={!html} onclick={() => (tab = 'code')}>Code</button>
    <button class="small" aria-pressed={tab === 'saves'} disabled={!c.saves.length} onclick={() => (tab = 'saves')}>Save points</button>
    {#if tab === 'play' && html}<button class="small again" onclick={() => { broke = ''; runs++ }}>Restart</button>{/if}
  </div>
  {#if error}<p class="alarm" role="alert">{error}</p>{/if}

  <div class="stage">
    {#if tab === 'watch' && c.making}
      <Writing making={c.making} piece={c.steps.find((s) => s.id === c.making?.step)?.piece ?? ''} />
    {:else if tab === 'code' && html}
      <Source {html} idea={save?.idea ?? ''} concept={step?.concept ?? ''} />
    {:else if tab === 'saves'}
      <ul class="stack tight saves">
        {#each [...c.saves].reverse() as s (s.id)}
          <li class={['item', { on: s.id === c.version }]}>
            <div><strong>{s.summary}</strong><br /><span class="small soft">{when(s.created)}</span></div>
            {#if s.id === c.version}<span class="tag">On screen now</span>
            {:else}<Confirm kind="small" label="Go back to this" question="Put this one back on screen? The others stay saved." yes="Go back to it" onyes={async () => { if (await kid.send(`/restore/${s.id}`)) tab = 'play' }} />{/if}
          </li>
        {/each}
      </ul>
    {:else if html}
      {#key `${loaded}:${runs}`}<Sandbox {html} title="Your project" onproblem={(p) => (broke = p)} />{/key}
      {#if won}
        <div class="won" role="dialog" aria-label="Your new piece is ready">
          <div class="stars" aria-hidden="true">{#each { length: 14 } as _, i (i)}<i style:--a="{i * 26}deg" style:--d="{(i % 4) * 0.08}s">★</i>{/each}</div>
          <p class="small">{save?.kind === 'change' ? 'Your change is in' : 'You earned it'}</p>
          <h2>{save?.kind === 'change' ? save.summary : step?.piece}</h2>
          {#if save?.kind !== 'change' && step}<p>because you understand <strong>{low(step.concept)}</strong></p>{/if}
          <!-- svelte-ignore a11y_autofocus -->
          <button class="sun" autofocus onclick={() => { won = null; runs++ }}>Try it out</button>
        </div>
      {/if}
    {:else if c.version}
      <p class="empty" role="status">Opening your project…</p>
    {:else}
      <div class="empty">
        <div class="box" aria-hidden="true">🎁</div>
        {#if current}
          <h2>{current.piece}</h2>
          <p>appears here when you've got the hang of <strong>{low(current.concept)}</strong>.</p>
          <button class="to-lesson" onclick={onlearn}>Go to the lesson</button>
        {:else}<p>Your project appears here, piece by piece.</p>{/if}
      </div>
    {/if}
  </div>
  {#if broke && tab === 'play' && !won}
    <p class="notice small row between" role="status"><span>Something in your project went wrong. Tell your teacher what you were doing, and they can fix it.</span><button class="small" onclick={() => (broke = '')}>OK</button></p>
  {/if}
</div>

<style>
  .project { height: 100%; display: flex; flex-direction: column; gap: 0.6rem; padding: 0.9rem; }
  .tabs { display: flex; flex-wrap: wrap; gap: 0.35rem; }
  .tabs button { border-color: transparent; background: var(--paper); }
  .tabs button[aria-pressed='true'] { background: var(--ink); color: #fff; }
  .tabs .again { margin-left: auto; background: none; border-color: var(--line); }
  .stage { position: relative; flex: 1; min-height: 0; border-radius: var(--round); overflow: hidden; background: var(--paper); }
  .saves { height: 100%; overflow-y: auto; padding: 0.75rem; }
  .saves li { background: var(--card); display: flex; flex-wrap: wrap; gap: 0.5rem; align-items: center; justify-content: space-between; }
  .saves li.on { box-shadow: inset 0 0 0 2px var(--leaf); }
  .empty { height: 100%; display: grid; place-content: center; justify-items: center; text-align: center; gap: 0.5rem; padding: 1.5rem; }
  .box { font-size: 4.5rem; animation: wiggle 5s infinite; }
  @keyframes wiggle { 0%, 88%, 100% { transform: none; } 91%, 96% { transform: rotate(-7deg); } 94% { transform: rotate(7deg); } }
  .to-lesson { display: none; margin-top: 0.75rem; }
  .won { position: absolute; inset: 0; display: grid; place-content: center; justify-items: center; gap: 0.6rem; text-align: center; padding: 1.5rem; background: var(--ink); color: #fff; animation: open 0.35s ease-out; }
  .won h2 { font-size: 1.9rem; line-height: 1.15; text-wrap: balance; }
  .won button { margin-top: 0.75rem; color: var(--ink); font-size: 1.1rem; }
  .stars { position: absolute; left: 50%; top: 45%; color: var(--sun); font-size: 1.6rem; pointer-events: none; }
  .stars i { position: absolute; font-style: normal; animation: fly 1.3s var(--d) ease-out both; }
  @keyframes fly { from { transform: rotate(var(--a)) translateX(0) scale(0.2); opacity: 1; } to { transform: rotate(var(--a)) translateX(min(45vw, 22rem)) scale(1.2); opacity: 0; } }
  @keyframes open { from { opacity: 0; transform: scale(0.94); } }
  @media (max-width: 860px) { .to-lesson { display: inline-block; } }
  @media (prefers-reduced-motion: reduce) { .stars { display: none; } }
</style>
