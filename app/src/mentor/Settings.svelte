<script lang="ts">
  import { onMount } from 'svelte'
  import { api } from '../lib/api.svelte'
  import type { Settings } from '../lib/types'
  let s = $state<Settings | null>(null)
  let error = $state('')
  let info = $state('')
  let name = $state('')
  let password = $state('')

  const FIELDS: [string, string][] = [
    ['min_knows', 'Predict: things they already know'], ['min_guesses', 'Predict: guesses'],
    ['min_sources', 'Plan: sources'], ['min_notes', 'Investigate: notes'], ['min_claim_checks', 'Investigate: AI claims checked'],
    ['quiz_questions', 'Recall: quiz questions'], ['quiz_pass_percent', 'Recall: pass mark, in percent'],
    ['min_teaching_words', 'Teach: words of explaining'], ['min_followups', "Teach: Pip's questions answered"],
    ['min_prove_score', 'Prove: lowest passing score, 1 to 4'],
  ]
  onMount(async () => {
    try { s = await api('GET', '/mentor/settings') } catch (e) { error = (e as Error).message }
  })
  async function run(done: string, work: () => Promise<void>) {
    error = info = ''
    try { await work(); info = done } catch (e) { error = (e as Error).message }
  }
</script>

<h1>Settings</h1>
{#if error}<p class="alarm" role="alert">{error}</p>{/if}
{#if info}<p class="notice" role="status">{info}</p>{/if}
{#if s}
  <form class="card stack" onsubmit={(e) => { e.preventDefault(); void run('Saved. The new numbers apply to everyone now.', async () => { s = await api('PUT', '/mentor/settings', s) }) }}>
    <h2>What it takes to move on</h2>
    <div class="grid">{#each FIELDS as [k, label] (k)}<label>{label} <input type="number" min="0" max="300" required bind:value={s[k]} /></label>{/each}</div>
    <div><button class="go">Save</button></div>
  </form>
{/if}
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
