<script lang="ts">
  import { api } from '../lib/api.svelte'
  import type { Note } from '../lib/types'
  import Notes from './Notes.svelte'

  let { version }: { version: number } = $props()
  let notes = $state<Note[]>([])
  let error = $state('')
  let info = $state('')
  let name = $state('')
  let password = $state('')

  $effect(() => {
    void version
    api<{ notes: Note[] }>('GET', '/mentor/notes').then((r) => (notes = r.notes)).catch((e) => (error = e.message))
  })
  async function run(done: string, work: () => Promise<void>) {
    error = info = ''
    try { await work(); info = done } catch (e) { error = (e as Error).message }
  }
</script>

<h1>Everyone</h1>
<Notes {notes} kid={null} />
{#if error}<p class="alarm" role="alert">{error}</p>{/if}
{#if info}<p class="notice" role="status">{info}</p>{/if}
<form class="card stack" onsubmit={(e) => { e.preventDefault(); void run(`${name} can log in now.`, async () => { await api('POST', '/mentor/mentors', { name, password }); name = password = '' }) }}>
  <h2>Add another mentor</h2>
  <div class="grid">
    <label>Name <input bind:value={name} required maxlength="40" autocomplete="off" /></label>
    <label>Password, 10 characters or more <input type="password" bind:value={password} required minlength="10" autocomplete="new-password" /></label>
  </div>
  <div><button>Add mentor</button></div>
</form>

<style>
  .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(15rem, 1fr)); gap: 0.9rem; align-items: end; }
  label { font-weight: 400; }
</style>
