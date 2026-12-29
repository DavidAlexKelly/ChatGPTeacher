<script lang="ts">
  import { api, inApp } from '../lib/api.svelte'
  import Confirm from '../lib/Confirm.svelte'
  import { STAGES, stageAt, when } from '../lib/stages'
  import type { FullMessage, KidDetail, Stage } from '../lib/types'
  import Todo from './Todo.svelte'
  import WorkView from './WorkView.svelte'

  let { id, version, onclose }: { id: number; version: number; onclose: () => void } = $props()
  let d = $state<KidDetail | null>(null)
  let error = $state('')
  let info = $state('')
  let busy = $state(false)
  let tab = $state<'work' | 'chat' | 'journal' | 'log'>('work')
  let which = $state(0)
  let note = $state('')
  let backTo = $state('')
  let reason = $state('')

  let p = $derived(d?.projects[which])
  let current = $derived(d?.projects[0])
  let open = $derived(d?.flags.filter((f) => !f.resolved) ?? [])

  $effect(() => {
    void version
    api<KidDetail>('GET', `/mentor/kids/${id}`).then((x) => (d = x)).catch((e) => (error = e.message))
  })

  /** Every mentor action answers with the kid's fresh details. */
  async function send(path: string, body: unknown): Promise<boolean> {
    if (busy) return false
    busy = true
    error = info = ''
    try {
      const r = await api<KidDetail | { code: string }>('POST', `/mentor/kids/${id}${path}`, body)
      if ('code' in r) info = `New login code: ${r.code}. Write it down. It isn't shown again.`
      else d = r
      return true
    } catch (e) {
      error = (e as Error).message
      return false
    } finally {
      busy = false
    }
  }

  async function move() {
    if (await send('/move', { from: current?.work.stage, back_to: backTo || null, reason })) reason = backTo = ''
  }
  async function resume() {
    if (await send('/pause', { paused: false, note })) note = ''
  }
  async function remove() {
    try {
      await api('DELETE', `/mentor/kids/${id}`)
      onclose()
    } catch (e) {
      error = (e as Error).message
    }
  }
  async function exportAll() {
    if (!d) return
    const name = `${d.kid.nickname.replace(/[^\p{L}\p{N}_-]/gu, '_')}-learning-club.json`
    const text = JSON.stringify(d, null, 2)
    try {
      if (inApp) {
        const { invoke } = await import('@tauri-apps/api/core')
        info = `Saved to ${await invoke<string>('save_export', { name, contents: text })}`
      } else {
        const a = document.createElement('a')
        a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }))
        a.download = name
        a.click()
        setTimeout(() => URL.revokeObjectURL(a.href), 10_000)
      }
    } catch (e) {
      error = `Couldn't save the file: ${e}`
    }
  }

  const STATUS: Record<FullMessage['status'], string> = {
    shown: '', fallback: 'Pre-written question, because no safe AI reply was available', blocked: 'Blocked: the kid never saw this', flagged: 'Raised a concern',
  }
  const stageName = (s: Stage) => STAGES[stageAt(s)].name
</script>

<div class="row between">
  <button class="small" onclick={onclose}>← All kids</button>
  <div class="row">
    <button class="small" onclick={() => send('/code', {})}>New login code</button>
    <button class="small" disabled={!d} onclick={exportAll}>Export</button>
    {#if d && !d.kid.paused}<button class="small" onclick={() => send('/pause', { paused: true })}>Pause</button>{/if}
  </div>
</div>
{#if error}<p class="alarm" role="alert">{error}</p>{/if}
{#if info}<p class="notice" role="status">{info}</p>{/if}

{#if d}
  <h1>{d.kid.nickname}</h1>

  {#if d.kid.paused}
    <section class={['card stack', { alarmed: open.length > 0 }]}>
      {#if open.length}
        <h2>Talk to {d.kid.nickname} now, in person</h2>
        {#each open as f (f.id)}<div class="item"><strong>{f.reason}</strong> <span class="soft small">{when(f.created)}</span><p class="said">“{f.excerpt}”</p></div>{/each}
        <p>The app has paused for them. It can be a false alarm, but check every time and follow your club's procedure.</p>
        <label>What did you do? <textarea bind:value={note} maxlength="600"></textarea></label>
      {:else}<h2>Paused</h2>{/if}
      <div><button class="go" disabled={busy || (open.length > 0 && !note.trim())} onclick={resume}>Resume</button></div>
    </section>
  {/if}

  {#if current && !current.work.finished}<Todo {id} p={current} {busy} {send} />{/if}

  <div class="tabs row" role="group" aria-label="Show">
    {#each [['work', 'Work'], ['chat', 'Chat'], ['journal', 'Journal'], ['log', 'Log']] as const as [t, n] (t)}<button class="small" aria-pressed={tab === t} onclick={() => (tab = t)}>{n}</button>{/each}
    {#if d.projects.length > 1 && (tab === 'work' || tab === 'chat')}
      <select bind:value={which} aria-label="Project">{#each d.projects as x, i (x.id)}<option value={i}>Project {x.work.number}</option>{/each}</select>
    {/if}
  </div>

  {#if tab === 'work'}
    {#if p}<WorkView {p} />{:else}<p class="card">No project yet.</p>{/if}
  {:else if tab === 'chat'}
    <section class="card stack tight">
      {#each p?.messages ?? [] as m, i (m.id)}
        {#if m.stage !== p?.messages[i - 1]?.stage}<h3 class="stage">{stageName(m.stage)}</h3>{/if}
        <div class="msg {m.role} {m.status}">
          <p class="small soft">{m.role === 'kid' ? d.kid.nickname : 'AI'}{m.kind === 'attempt' ? ', what they tried' : ''} · {when(m.created)}</p>
          <p class="said">{m.text}</p>
          {#if STATUS[m.status]}<p class="small"><strong>{STATUS[m.status]}.</strong> {m.reason}</p>{/if}
        </div>
      {:else}<p class="soft">No messages yet.</p>{/each}
    </section>
  {:else if tab === 'journal'}
    {#each d.journal as e (e.id)}<article class="card stack tight"><p class="small soft">{when(e.created)}</p><p class="said">{e.text}</p></article>{:else}<p class="card soft">Nothing written yet.</p>{/each}
  {:else}
    <section class="card stack tight">
      {#each d.flags as f (f.id)}<div class="item"><strong>Concern: {f.reason}</strong> <span class="small soft">{when(f.created)}{f.resolved ? `, closed ${when(f.resolved)}` : ', still open'}</span><p class="said">“{f.excerpt}”</p></div>{/each}
      {#each d.log as l, i (i)}<p><strong>{l.what}</strong> <span class="small soft">{l.mentor}, {when(l.created)}</span>{#if l.detail}<br />{l.detail}{/if}</p>{/each}
      {#if !d.log.length && !d.flags.length}<p class="soft">Nothing here yet.</p>{/if}
    </section>
  {/if}

  {#if current && !current.work.finished}
    <section class="card stack">
      <h2>Move {d.kid.nickname} yourself</h2>
      <p class="soft">For when the rules don't fit. Sending someone back means they prove the later steps again.</p>
      <div class="grid">
        <label>Where to
          <select bind:value={backTo}>
            <option value="">On from {stageName(current.work.stage)}, without finishing it</option>
            {#each STAGES.slice(0, stageAt(current.work.stage)) as s (s.id)}<option value={s.id}>Back to {s.name}</option>{/each}
          </select>
        </label>
        <label>Why? <input bind:value={reason} maxlength="300" /></label>
      </div>
      <div><button disabled={busy || !reason.trim()} onclick={move}>Move them</button></div>
    </section>
  {/if}
  <div><Confirm kind="danger" label="Delete {d.kid.nickname}" question="Delete {d.kid.nickname} and everything they've written? This can't be undone." yes="Delete for good" onyes={remove} /></div>
{:else if !error}<p role="status">Loading…</p>{/if}

<style>
  .alarmed { border: 3px solid var(--alarm); }
  .tabs button[aria-pressed='true'] { background: var(--ink); color: #fff; }
  .tabs select { width: auto; min-height: 40px; padding-block: 0.2rem; }
  .stage { margin-top: 0.8rem; border-bottom: 2px solid var(--line); }
  .msg { border-left: 5px solid var(--line); padding-left: 0.8rem; }
  .msg.coach { border-color: var(--leaf); }
  .msg.blocked, .msg.flagged { border-color: var(--alarm); background: var(--alarm-pale); padding-block: 0.4rem; }
  .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(16rem, 1fr)); gap: 0.75rem; }
</style>
