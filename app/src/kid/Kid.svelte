<script lang="ts">
  import { onMount, untrack } from 'svelte'
  import { clearDrafts, hasDrafts, listen, logOut } from '../lib/api.svelte'
  import Confirm from '../lib/Confirm.svelte'
  import { kid } from '../lib/kid.svelte'
  import Brief from './Brief.svelte'
  import Path from './Path.svelte'
  import Project from './Project.svelte'
  import Talk from './Talk.svelte'
  import Tester from './Tester.svelte'

  /** On narrow screens the lesson and the project take turns. */
  let pane = $state<'lesson' | 'project'>('lesson')
  let news = $state<'' | 'lesson' | 'project'>('')
  let starting = $state(false)

  onMount(() => {
    void kid.refresh()
    const stop = listen(() => void kid.refresh())
    return () => { stop(); kid.reset() }
  })

  let s = $derived(kid.s)
  let c = $derived(s?.course ?? null)
  let making = $derived(c?.making ? c.making.id : 0)
  let lastTurn = $derived(c?.turns.at(-1))

  // A build starting is worth watching, so bring the project forward.
  $effect(() => {
    if (making) untrack(() => show('project'))
  })
  $effect(() => {
    if (lastTurn?.type === 'lesson') untrack(() => { if (pane === 'project' && !making) news = 'lesson' })
  })
  function show(p: 'lesson' | 'project') {
    pane = p
    if (news === p) news = ''
  }

  const leave = () => { clearDrafts(); logOut() }
  async function open(id: string) {
    if (id === 'new') starting = true
    else if (await kid.send(`/open/${id}`)) { starting = false; show('lesson') }
  }
</script>

{#if !s}
  <p class="wait" role="status">{kid.error || 'Opening your workshop…'}</p>
{:else if s.kid.paused}
  <main class="paused">
    <h1>Let's take a break</h1>
    <p>Your mentor has been told and would like to talk with you. You're not in trouble.</p>
    <p>If you feel unsafe right now, tell the nearest adult you trust.</p>
    <button onclick={leave}>Log out</button>
  </main>
{:else}
  <div class={{ shell: c && !starting }}>
    <header>
      <div class="bar">
        <strong class="who">{s.kid.nickname}</strong>
        {#if s.projects.length}
          <select aria-label="Project" value={starting ? 'new' : String(c?.id)} onchange={(e) => void open(e.currentTarget.value)}>
            {#each s.projects as p (p.id)}<option value={String(p.id)}>{p.title}{p.finished ? ' ✓' : ''}</option>{/each}
            <option value="new">+ New project</option>
          </select>
        {/if}
        <div class="out"><Confirm kind="small" label="Log out" needed={hasDrafts} question="You have writing you haven't sent. Log out and lose it?" yes="Log out" onyes={leave} /></div>
      </div>
      {#if c?.steps.length && !starting}<Path {c} />{/if}
    </header>

    {#if kid.error}
      <div class="error alarm row between" role="alert"><span>{kid.error}</span><button class="small" onclick={() => (kid.error = '')}>OK</button></div>
    {/if}

    {#if !c || starting}
      <Brief first={!s.projects.length} onstart={() => { starting = false; show('lesson') }} />
    {:else}
      <div class="switch" role="group" aria-label="Show">
        {#each [['lesson', 'Lesson'], ['project', 'My project']] as const as [id, name] (id)}
          <button aria-pressed={pane === id} onclick={() => show(id)}>{name}{#if news === id}<span class="dot"><span class="vh"> has something new</span></span>{/if}</button>
        {/each}
      </div>
      {#key c.id}
        <main data-pane={pane}>
          <section class="lesson" aria-label="Lesson"><Talk {c} /></section>
          <section class="project" aria-label="My project"><Project {c} onlearn={() => show('lesson')} /></section>
        </main>
        <Tester {c} />
      {/key}
    {/if}
  </div>
{/if}

<style>
  .wait { padding: 30vh 1rem; text-align: center; }
  .paused { min-height: 100vh; min-height: 100dvh; display: grid; align-content: center; justify-items: start; gap: 1rem; max-width: 32rem; margin: 0 auto; padding: 1.5rem; font-size: 1.15rem; }
  .shell { height: 100vh; height: 100dvh; display: flex; flex-direction: column; background: var(--paper); }
  header { background: var(--ink); color: #fff; padding: max(0.6rem, env(safe-area-inset-top)) max(1rem, env(safe-area-inset-right)) 0.6rem max(1rem, env(safe-area-inset-left)); }
  header :focus-visible { outline-color: var(--sun); }
  .bar { display: flex; align-items: center; gap: 0.75rem; }
  .who { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 9rem; flex: none; }
  select { flex: 0 1 20rem; min-width: 0; width: auto; min-height: 40px; padding: 0.2rem 0.6rem; background: #2b4a43; border-color: #4d6b63; color: #fff; border-radius: 999px; font-weight: 650; }
  .out { margin-left: auto; color: var(--ink); flex: none; }
  .error { margin: 0.75rem 1rem 0; }
  main { flex: 1; min-height: 0; display: grid; grid-template-columns: minmax(20rem, 5fr) minmax(0, 7fr); gap: 1rem; padding: 1rem max(1rem, env(safe-area-inset-right)) max(1rem, env(safe-area-inset-bottom)) max(1rem, env(safe-area-inset-left)); }
  section { min-height: 0; min-width: 0; }
  .switch { display: none; }
  .dot { display: inline-block; width: 0.7rem; height: 0.7rem; border-radius: 50%; background: var(--sun); margin-left: 0.4rem; border: 2px solid var(--ink); }
  @media (max-width: 860px) {
    main { grid-template-columns: minmax(0, 1fr); padding-top: 0.75rem; }
    .switch { display: grid; grid-template-columns: 1fr 1fr; gap: 0.5rem; padding: 0.75rem 1rem 0; }
    .switch button { border-color: var(--line); }
    .switch button[aria-pressed='true'] { background: var(--leaf); border-color: var(--leaf); color: #fff; }
    main[data-pane='lesson'] .project, main[data-pane='project'] .lesson { display: none; }
  }
</style>
