<script lang="ts">
  import { api, inApp } from '../lib/api.svelte'
  import Confirm from '../lib/Confirm.svelte'
  import type { KidDetail } from '../lib/types'
  import { when } from '../lib/when'
  import Conversation from './Conversation.svelte'
  import Notes from './Notes.svelte'
  import Progress from './Progress.svelte'

  let { id, version, onclose }: { id: number; version: number; onclose: () => void } = $props()
  let d = $state<KidDetail | null>(null)
  let error = $state('')
  let info = $state('')
  let busy = $state(false)
  let tab = $state<'progress' | 'talk' | 'notes' | 'safety'>('progress')
  let which = $state(0)
  let note = $state('')

  let p = $derived(d?.projects[which] ?? d?.projects[0])
  let open = $derived(d?.flags.filter((f) => !f.resolved) ?? [])
  let notesOn = $derived(d?.notes.filter((n) => n.active).length ?? 0)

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
    error = info = ''
    const name = `${d.kid.nickname.replace(/[^\p{L}\p{N}_-]/gu, '_')}-learning-club.json`
    try {
      const text = JSON.stringify(await api('GET', `/mentor/kids/${id}/export`), null, 2)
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

  <div class="tabs row" role="group" aria-label="Show">
    {#each [['progress', 'Progress'], ['talk', 'Conversation'], ['notes', `Notes to the teacher${notesOn ? ` (${notesOn})` : ''}`], ['safety', 'Safety']] as const as [t, n] (t)}<button class="small" aria-pressed={tab === t} onclick={() => (tab = t)}>{n}</button>{/each}
    {#if d.projects.length > 1 && (tab === 'progress' || tab === 'talk')}
      <select bind:value={which} aria-label="Project">{#each d.projects as x, i (x.id)}<option value={i}>{x.course.title || x.course.brief.idea}</option>{/each}</select>
    {/if}
  </div>

  {#if tab === 'progress'}
    {#if p}{#key p.id}<Progress {p} nickname={d.kid.nickname} usage={d.usage} />{/key}{:else}<p class="card">No project yet.</p>{/if}
  {:else if tab === 'talk'}
    {#if p}<Conversation {p} nickname={d.kid.nickname} notes={d.notes} />{:else}<p class="card">No messages yet.</p>{/if}
  {:else if tab === 'notes'}
    <Notes notes={d.notes} kid={d.kid} />
  {:else}
    <section class="card stack tight">
      {#each d.flags as f (f.id)}<div class="item"><strong>Concern: {f.reason}</strong> <span class="small soft">{when(f.created)}{f.resolved ? `, closed ${when(f.resolved)}` : ', still open'}</span><p class="said">“{f.excerpt}”</p></div>{/each}
      {#each d.log as l, i (i)}<p><strong>{l.what}</strong> <span class="small soft">{l.mentor}, {when(l.created)}</span>{#if l.detail}<br />{l.detail}{/if}</p>{/each}
      {#if !d.log.length && !d.flags.length}<p class="soft">Nothing here yet.</p>{/if}
      <p class="small soft">Messages are checked by a word list and by an AI. Both miss things, and neither replaces an adult in the room.</p>
    </section>
  {/if}
  <div><Confirm kind="danger" label="Delete {d.kid.nickname}" question="Delete {d.kid.nickname} and everything they've written and made? This can't be undone." yes="Delete for good" onyes={remove} /></div>
{:else if !error}<p role="status">Loading…</p>{/if}

<style>
  .alarmed { border: 3px solid var(--alarm); }
  .tabs button[aria-pressed='true'] { background: var(--ink); color: #fff; }
  .tabs select { width: auto; min-height: 40px; padding-block: 0.2rem; }
</style>
