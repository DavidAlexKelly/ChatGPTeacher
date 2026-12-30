<script lang="ts">
  import { onMount, untrack } from 'svelte'
  import { clearDrafts, hasDrafts, listen, logOut } from '../lib/api.svelte'
  import Confirm from '../lib/Confirm.svelte'
  import { kid } from '../lib/kid.svelte'
  import New from './New.svelte'
  import Path from './Path.svelte'
  import Project from './Project.svelte'
  import Talk from './Talk.svelte'
  import Tester from './Tester.svelte'

  /** The lesson has the screen to itself until there's something to see. Then
   *  the project sits beside it, or takes turns with it on a narrow screen. */
  let pane = $state<'lesson' | 'project'>('lesson')
  let byHand = $state(false)
  /** Changing the project needs the room for the logic and the game together. */
  let wide = $state(false)
  let news = $state<'' | 'lesson' | 'project'>('')
  let starting = $state(false)

  onMount(() => {
    void kid.refresh()
    const stop = listen(() => void kid.refresh())
    return () => { stop(); kid.reset() }
  })

  let s = $derived(kid.s)
  let c = $derived(s?.course ?? null)
  /** Which kind of game is open. */
  let maker = $derived(s?.open === 'maker' ? s.make : null)
  let making = $derived(c?.making ? c.making.id : 0)
  let lastTurn = $derived(c?.turns.at(-1))

  // A build starting is worth watching, so bring the project forward.
  $effect(() => {
    if (making) untrack(() => show('project'))
  })
  $effect(() => {
    if (lastTurn?.type === 'lesson') untrack(() => { if (pane === 'project' && !making) news = 'lesson' })
  })
  // Back to learning: once they answer, the lesson gets its space back. Unless
  // they opened the project themselves.
  let learning = $derived(c?.steps.find((s) => s.id === c.current)?.state === 'learning')
  let answers = $derived(c?.turns.filter((t) => t.type === 'lesson' && t.blocks.at(-1)?.answer).length ?? 0)
  $effect(() => {
    if (answers) untrack(() => { if (pane === 'project' && learning && !making && !byHand) show('lesson') })
  })
  let width = $state(0)
  let has = $derived(!!c && (!!c.version || !!c.making))
  function show(p: 'lesson' | 'project', hand = false) {
    pane = p
    byHand = hand
    if (news === p) news = ''
  }

  const leave = () => { clearDrafts(); logOut() }
  async function open(id: string) {
    if (id === 'new') starting = true
    else if (await kid.send(id.startsWith('m') ? `/maker/open/${id.slice(1)}` : `/open/${id.slice(1)}`)) { starting = false; show('lesson') }
  }
</script>

<svelte:window bind:innerWidth={width} />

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
  <div class={{ shell: (c || maker) && !starting }}>
    <header>
      <div class="bar">
        <strong class="who">{s.kid.nickname}</strong>
        {#if s.projects.length || s.makes.length}
          <select aria-label="Project" value={starting ? 'new' : maker ? `m${maker.id}` : `c${c?.id}`} onchange={(e) => void open(e.currentTarget.value)}>
            {#each s.projects as p (p.id)}<option value={`c${p.id}`}>{p.title}{p.finished ? ' ✓' : ''}</option>{/each}
            {#each s.makes as p (p.id)}<option value={`m${p.id}`}>🧩 {p.title}</option>{/each}
            <option value="new">+ New project</option>
          </select>
        {/if}
        {#if has && !starting && !maker}
          <button class="small show" aria-pressed={pane === 'project'} onclick={() => show(pane === 'project' ? 'lesson' : 'project', true)}>{pane === 'project' ? 'Hide my project' : 'Show my project'}{#if news === 'project'}<span class="dot"></span>{/if}</button>
        {/if}
        <div class="out"><Confirm kind="small" label="Log out" needed={hasDrafts} question="You have writing you haven't sent. Log out and lose it?" yes="Log out" onyes={leave} /></div>
      </div>
      {#if c?.steps.length && !starting && !maker}<Path {c} />{/if}
    </header>

    {#if kid.error}
      <div class="error alarm row between" role="alert"><span>{kid.error}</span><button class="small" onclick={() => (kid.error = '')}>OK</button></div>
    {/if}

    {#if starting || (!c && !maker)}
      <New first={!s.projects.length && !s.makes.length} onstart={() => { starting = false; show('lesson') }} />
    {:else if maker}
      <!-- The block editor is big, so it only loads for those who use it. -->
      {#await import('../maker/Maker.svelte')}<p class="wait" role="status">Getting the blocks out…</p>
      {:then { default: Maker }}{#key maker.id}<Maker m={maker} />{/key}
      {:catch}<p class="wait" role="alert">The blocks didn't load. Check the Wi-Fi, then open this page again.</p>{/await}
    {:else if c}
      {#if has}
      <div class="switch" role="group" aria-label="Show">
        {#each [['lesson', 'Lesson'], ['project', 'My project']] as const as [id, name] (id)}
          <button aria-pressed={pane === id} onclick={() => show(id, true)}>{name}{#if news === id}<span class="dot"><span class="vh"> has something new</span></span>{/if}</button>
        {/each}
      </div>
      {/if}
      {#key c.id}
        <main data-pane={pane} class={{ wide }}>
          <section class="lesson" aria-label="Lesson"><Talk {c} shown={pane === 'lesson' || (width > 860 && !wide)} /></section>
          {#if has}<section class="project" aria-label="My project"><Project {c} bind:wide /></section>{/if}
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
  .show { margin-left: auto; color: var(--ink); flex: none; }
  .show + .out { margin-left: 0; }
  main { flex: 1; min-height: 0; display: grid; grid-template-columns: minmax(20rem, 5fr) minmax(0, 7fr); gap: 1rem; padding: 1rem max(1rem, env(safe-area-inset-right)) max(1rem, env(safe-area-inset-bottom)) max(1rem, env(safe-area-inset-left)); }
  section { min-height: 0; min-width: 0; }
  main[data-pane='lesson'] { grid-template-columns: minmax(0, 54rem); justify-content: center; font-size: 1.08rem; }
  main[data-pane='lesson'] .project { display: none; }
  main.wide[data-pane='project'] { grid-template-columns: minmax(0, 1fr); }
  main.wide[data-pane='project'] .lesson { display: none; }
  .switch { display: none; }
  .dot { display: inline-block; width: 0.7rem; height: 0.7rem; border-radius: 50%; background: var(--sun); margin-left: 0.4rem; border: 2px solid var(--ink); }
  @media (max-width: 860px) {
    main, main[data-pane='lesson'] { grid-template-columns: minmax(0, 1fr); padding-top: 0.75rem; font-size: inherit; }
    .show { display: none; }
    .show + .out { margin-left: auto; }
    .switch { display: grid; grid-template-columns: 1fr 1fr; gap: 0.5rem; padding: 0.75rem 1rem 0; }
    .switch button { border-color: var(--line); }
    .switch button[aria-pressed='true'] { background: var(--leaf); border-color: var(--leaf); color: #fff; }
    main[data-pane='project'] .lesson { display: none; }
  }
</style>
