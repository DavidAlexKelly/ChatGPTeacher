<script lang="ts">
  import { onMount } from 'svelte'
  import { api, listen, logOut } from '../lib/api.svelte'
  import { STAGES, stageAt, when } from '../lib/stages'
  import type { OverviewRow, Waiting } from '../lib/types'
  import KidDetail from './KidDetail.svelte'
  import Settings from './Settings.svelte'

  let rows = $state<OverviewRow[] | null>(null)
  let error = $state('')
  let open = $state<number | null>(null)
  let settings = $state(false)
  /** Goes up on every change, so an open kid refreshes too. */
  let version = $state(0)
  let nickname = $state('')
  let made = $state<{ nickname: string; code: string } | null>(null)

  const NEEDS: Record<Waiting, string> = { question: 'Question to approve', plan: 'Plan to approve', quiz: 'Quiz to mark', talk: 'Ready for their talk' }

  async function refresh() {
    try {
      rows = (await api<{ kids: OverviewRow[] }>('GET', '/mentor/kids')).kids
      version++
    } catch (e) {
      error = (e as Error).message
    }
  }
  onMount(() => {
    void refresh()
    return listen(() => void refresh())
  })

  // Concerns first, then anything waiting for a mentor.
  let sorted = $derived(
    [...(rows ?? [])].sort((a, b) => b.open_flags - a.open_flags || (b.project?.waiting.length ?? 0) - (a.project?.waiting.length ?? 0) || a.kid.nickname.localeCompare(b.kid.nickname)),
  )

  async function add(e: SubmitEvent) {
    e.preventDefault()
    error = ''
    try {
      const r = await api<{ code: string }>('POST', '/mentor/kids', { nickname })
      made = { nickname: nickname.trim(), code: r.code }
      nickname = ''
      await refresh()
    } catch (e) {
      error = (e as Error).message
    }
  }
</script>

<header class="top">
  <strong>Learning Club mentor</strong>
  <nav>
    <button class="small" aria-current={!settings ? 'page' : undefined} onclick={() => { settings = false; open = null }}>Kids</button>
    <button class="small" aria-current={settings ? 'page' : undefined} onclick={() => (settings = true)}>Settings</button>
    <button class="small" onclick={() => logOut()}>Log out</button>
  </nav>
</header>

<main class="stack">
  {#if error}<div class="alarm row between" role="alert"><span>{error}</span><button class="small" onclick={() => (error = '')}>OK</button></div>{/if}
  {#if settings}
    <Settings />
  {:else if open !== null}
    {#key open}<KidDetail id={open} {version} onclose={() => (open = null)} />{/key}
  {:else}
    <h1>Kids</h1>
    {#if rows && !rows.length}<p class="card">No kids yet. Add the first one below and you'll get a login code to give them.</p>{/if}
    <ul class="stack tight">
      {#each sorted as { kid: k, project: p, open_flags } (k.id)}
        <li>
          <button class={['kid', { urgent: open_flags > 0 }]} onclick={() => (open = k.id)}>
            <span class="who"><strong>{k.nickname}</strong><span class="small soft">{k.last_seen ? `Seen ${when(k.last_seen)}` : 'Not logged in yet'}</span></span>
            <span class="what">
              {#if p}
                <span class="bar" aria-hidden="true">{#each STAGES as s, i (s.id)}<i class={{ on: p.finished || i < stageAt(p.stage), now: !p.finished && i === stageAt(p.stage) }}></i>{/each}</span>
                <span>{p.finished ? 'Finished' : STAGES[stageAt(p.stage)].name}, project {p.number}</span>
                <span class="small soft q">{p.question || 'No question yet'}</span>
              {:else}<span class="soft">Hasn't started a project</span>{/if}
            </span>
            <span class="tags">
              {#if open_flags}<span class="tag bad">Talk to them now</span>{:else if k.paused}<span class="tag wait">Paused</span>{/if}
              {#each p?.waiting ?? [] as w (w)}<span class="tag wait">{NEEDS[w]}</span>{/each}
              {#if p && !p.finished && p.failed_quizzes > 1}<span class="tag">{p.failed_quizzes} quizzes below the pass mark</span>{/if}
              {#if p && !p.finished && p.tries > 2}<span class="tag">Stuck: {p.tries} tries at one thing</span>{/if}
            </span>
          </button>
        </li>
      {/each}
    </ul>
    <form class="card row" onsubmit={add}>
      <label class="grow">Add a kid <input bind:value={nickname} maxlength="20" placeholder="Nickname, not a full name" required /></label>
      <button class="go">Add</button>
    </form>
    {#if made}
      <div class="notice row between" role="status"><span>Login code for <strong>{made.nickname}</strong>: <strong class="code">{made.code}</strong><br /><span class="small">Write it down. It isn't shown again.</span></span><button class="small" onclick={() => (made = null)}>Done</button></div>
    {/if}
  {/if}
</main>

<style>
  .top { background: var(--ink); color: #fff; padding: max(0.6rem, env(safe-area-inset-top)) 1rem 0.6rem; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0.5rem; }
  nav { display: flex; gap: 0.25rem; }
  nav button { background: transparent; border-color: transparent; color: #fff; }
  nav button:hover { background: #2b4a43 !important; }
  nav button[aria-current] { background: #fff !important; color: var(--ink); }
  .top :focus-visible { outline-color: var(--sun); }
  main { max-width: 66rem; margin: 0 auto; padding: 1.25rem 1rem 3rem; }
  .kid { width: 100%; display: grid; grid-template-columns: 10rem minmax(0, 1fr) minmax(0, 14rem); gap: 1rem; align-items: center; text-align: left; border-radius: 20px; border-color: transparent; padding: 0.9rem 1.2rem; font-weight: 400; }
  .urgent { border-color: var(--alarm); }
  .who, .what { display: grid; min-width: 0; }
  .q { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .tags { display: flex; flex-wrap: wrap; gap: 0.3rem; justify-content: flex-end; }
  .bar { display: flex; gap: 3px; margin-bottom: 0.3rem; }
  .bar i { flex: 1; max-width: 3rem; height: 8px; border-radius: 4px; background: var(--line); }
  .bar .on { background: var(--leaf); }
  .bar .now { background: var(--sun); }
  .grow { flex: 1 1 14rem; }
  form.row { align-items: flex-end; }
  .code { font-size: 1.4rem; letter-spacing: 0.1em; }
  @media (max-width: 700px) { .kid { grid-template-columns: 1fr; gap: 0.5rem; } .tags { justify-content: flex-start; } }
</style>
