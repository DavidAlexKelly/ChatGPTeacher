<script lang="ts">
  import { onMount } from 'svelte'
  import { clearDrafts, hasDrafts, listen, logOut } from '../lib/api.svelte'
  import Confirm from '../lib/Confirm.svelte'
  import { kid } from '../lib/kid.svelte'
  import { STAGES, stageAt } from '../lib/stages'
  import Chat from './Chat.svelte'
  import Choose from './Choose.svelte'
  import Investigate from './Investigate.svelte'
  import Journal from './Journal.svelte'
  import Needs from './Needs.svelte'
  import Plan from './Plan.svelte'
  import Predict from './Predict.svelte'
  import Progress from './Progress.svelte'
  import Prove from './Prove.svelte'
  import Recall from './Recall.svelte'
  import Reflect from './Reflect.svelte'
  import Review from './Review.svelte'
  import StageMap from './StageMap.svelte'

  let tab = $state<'project' | 'journal' | 'progress'>('project')
  /** On narrow screens the work and the coach take turns. */
  let pane = $state<'work' | 'coach'>('work')
  let unread = $state(false)
  let skipReview = $state(false)

  onMount(() => {
    void kid.refresh()
    const stop = listen(() => void kid.refresh())
    return () => { stop(); kid.reset() }
  })

  let s = $derived(kid.s)
  let p = $derived(s?.project ?? null)
  let info = $derived(p ? STAGES[stageAt(p.stage)] : null)
  let quizOpen = $derived(!!p?.notes_hidden)
  let talking = $derived(!!p?.chat_open && p.stage !== 'teach')

  // A new stage starts at the top, with the work in front.
  let lastStage = ''
  $effect(() => {
    const now = p ? `${p.id}${p.stage}` : ''
    if (lastStage && now !== lastStage) {
      pane = 'work'
      tab = 'project'
      scrollTo({ top: 0 })
    }
    lastStage = now
  })
  let lastSeen = 0
  $effect(() => {
    const last = p?.messages.at(-1)
    if (last && last.id > lastSeen && last.role === 'coach' && lastSeen && pane === 'work') unread = true
    lastSeen = last?.id ?? lastSeen
  })

  const leave = () => { clearDrafts(); logOut() }
</script>

{#if !s}
  <p class="wait" role="status">{kid.error || 'Opening your notebook…'}</p>
{:else if s.kid.paused}
  <main class="paused">
    <h1>Let's take a break</h1>
    <p>Your mentor has been told and would like to talk with you. You're not in trouble.</p>
    <p>If you feel unsafe right now, tell the nearest adult you trust.</p>
    <button onclick={leave}>Log out</button>
  </main>
{:else}
  <header class="top">
    <div class="bar">
      <strong>{s.kid.nickname}'s notebook</strong>
      <nav aria-label="Notebook">
        {#each [['project', 'Project'], ['journal', 'Journal'], ['progress', 'Progress']] as const as [id, name] (id)}
          <button class="small" aria-current={tab === id ? 'page' : undefined} disabled={quizOpen && id !== 'project'} onclick={() => (tab = id)}>{name}</button>
        {/each}
      </nav>
      <div class="out">
        <Confirm kind="small" label="Log out" needed={hasDrafts} question="You have writing that isn't saved yet. Log out and lose it?" yes="Log out" onyes={leave} />
      </div>
    </div>
    {#if p && !p.finished}<StageMap stage={p.stage} />{/if}
  </header>

  {#if kid.error}
    <div class="error alarm row between" role="alert"><span>{kid.error}</span><button class="small" onclick={() => (kid.error = '')}>OK</button></div>
  {/if}

  {#if tab === 'journal'}
    <main class="single"><Journal /></main>
  {:else if tab === 'progress'}
    <main class="single"><Progress /></main>
  {:else if s.cards.length && !skipReview && !quizOpen}
    <main class="single"><Review onskip={() => (skipReview = true)} /></main>
  {:else if !p || p.finished}
    <main class="single">
      <div class="card stack start">
        {#if p}
          <h1>You finished it!</h1>
          <p>You went from a guess to teaching, presenting and defending your answer to <strong>{p.question}</strong></p>
          {#if p.reflection.next_time}<p class="notice"><strong>Your note to yourself:</strong> <span class="said">{p.reflection.next_time}</span></p>{/if}
          <p class="soft">Your next project comes with fewer hints, because you know the steps now.</p>
        {:else}
          <h1>Ready to get good at learning?</h1>
          <p>Pick anything you're curious about. You'll go through eight steps, and by the end you'll be able to explain it to a room full of people.</p>
          <p class="soft">There's an AI coach to help. It won't give you the answers, because then it would be the one learning.</p>
        {/if}
        <button class="go" disabled={!!kid.busy} onclick={() => kid.send('/project')}>Start {p ? 'a new' : 'my first'} project</button>
      </div>
    </main>
  {:else if info}
    {#if talking}
      <div class="switch" role="group" aria-label="Show">
        <button aria-pressed={pane === 'work'} onclick={() => (pane = 'work')}>My work</button>
        <button aria-pressed={pane === 'coach'} onclick={() => { pane = 'coach'; unread = false }}>Coach{#if unread}<span class="dot"><span class="vh"> has replied</span></span>{/if}</button>
      </div>
    {/if}
    <main class={{ split: talking || p.stage === 'teach', teach: p.stage === 'teach' }} data-pane={talking ? pane : 'both'}>
      <section class="work stack" aria-label="My work">
        <div>
          <h1>{info.title}</h1>
          <p class="soft">{info.blurb}</p>
        </div>
        {#if p.question && p.stage !== 'choose'}<p class="question"><span class="small">Your question</span><br />{p.question}</p>{/if}
        {#key `${p.id}${p.stage}`}
          {#if p.stage === 'choose'}<Choose {p} />
          {:else if p.stage === 'predict'}<Predict {p} />
          {:else if p.stage === 'plan'}<Plan {p} />
          {:else if p.stage === 'investigate'}<Investigate {p} />
          {:else if p.stage === 'recall'}<Recall {p} pass={s.pass_percent} />
          {:else if p.stage === 'prove'}<Prove {p} />
          {:else if p.stage === 'reflect'}<Reflect {p} history={s.quiz_history.filter((q) => q.project === p.number)} />
          {/if}
        {/key}
        {#if !quizOpen}<Needs {p} />{/if}
      </section>
      {#if p.chat_open}<aside aria-label={p.stage === 'teach' ? 'Pip' : 'Coach'}>{#key p.stage}<Chat {p} />{/key}</aside>{/if}
    </main>
  {/if}
{/if}

<style>
  .wait { padding: 30vh 1rem; text-align: center; }
  .paused { min-height: 100vh; min-height: 100dvh; display: grid; align-content: center; justify-items: start; gap: 1rem; max-width: 32rem; margin: 0 auto; padding: 1.5rem; font-size: 1.15rem; }
  .top { background: var(--ink); color: #fff; padding: max(0.6rem, env(safe-area-inset-top)) 1rem 0.6rem; }
  .bar { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem 1rem; max-width: 78rem; margin: 0 auto; }
  nav { display: flex; gap: 0.25rem; margin-left: auto; }
  nav button { background: transparent; border-color: transparent; color: #fff; }
  nav button:hover:not(:disabled) { background: #2b4a43; }
  nav button[aria-current] { background: #fff; color: var(--ink); }
  .out :global(button) { color: var(--ink); }
  .out { color: var(--ink); }
  .top :focus-visible { outline-color: var(--sun); }
  .error { max-width: 76rem; margin: 1rem auto 0; width: calc(100% - 2rem); }
  main { max-width: 78rem; margin: 0 auto; padding: 1.25rem 1rem 3rem; }
  main.single { max-width: 46rem; }
  main:not(.split, .single, .paused) { max-width: 50rem; }
  .split { display: grid; grid-template-columns: minmax(0, 1fr) minmax(20rem, 25rem); gap: 1.5rem; align-items: start; }
  .teach { grid-template-columns: minmax(0, 2fr) minmax(0, 3fr); }
  aside { position: sticky; top: 1rem; }
  .start { justify-items: start; padding: 2rem; }
  .question { border-left: 6px solid var(--sun); padding-left: 0.9rem; font-size: 1.1rem; font-weight: 650; overflow-wrap: anywhere; }
  .question .small { font-weight: 400; color: var(--soft); }
  .switch { display: none; }
  .dot { display: inline-block; width: 0.7rem; height: 0.7rem; border-radius: 50%; background: var(--sun); margin-left: 0.4rem; border: 2px solid var(--ink); }
  @media (max-width: 899px) {
    .split, .teach { grid-template-columns: minmax(0, 1fr); }
    aside { position: static; }
    .switch { display: grid; grid-template-columns: 1fr 1fr; gap: 0.5rem; padding: 1rem 1rem 0; }
    .switch button { border-color: var(--line); }
    .switch button[aria-pressed='true'] { background: var(--leaf); border-color: var(--leaf); color: #fff; }
    .teach aside { order: -1; }
    main[data-pane='work'] aside, main[data-pane='coach'] .work { display: none; }
  }
  @media (max-width: 560px) {
    .bar strong { flex: 1; }
    nav { order: 1; width: 100%; margin: 0; justify-content: space-between; }
  }
</style>
