<script lang="ts">
  import { kid } from '../lib/kid.svelte'
  import type { Make } from './types'

  let { m }: { m: Make } = $props()
  // svelte-ignore state_referenced_locally
  let list = $state((m.kit?.parts ?? []).map((p) => ({ ...p, on: true, own: false })))
  let picked = $derived(list.filter((p) => p.on && p.name.trim()))

  async function make(e: SubmitEvent) {
    e.preventDefault()
    await kid.send('/maker/choose', { make: m.id, parts: picked.map((p) => ({ name: p.name.trim(), looks: p.looks.trim() })) })
  }
</script>

<main>
  <form class="stack" onsubmit={make}>
    <div>
      <h1>What do you want in it?</h1>
      <p class="soft">These get made for you. They won't do anything until you say so, so the game is yours to make. You can ask for more later.</p>
    </div>
    <ul class="stack tight">
      {#each list as p, i (i)}
        <li class={['card', { off: !p.on }]}>
          <span class="icon" aria-hidden="true">{p.icon}</span>
          <div class="stack tight">
            <input aria-label="Name" bind:value={p.name} maxlength="24" disabled={!p.on} placeholder="What is it?" required={p.on} />
            <textarea aria-label="What {p.name || 'it'} looks like" bind:value={p.looks} maxlength="300" disabled={!p.on} placeholder="What does it look like?"></textarea>
          </div>
          <button type="button" class="small" onclick={() => { if (p.own) list.splice(i, 1); else p.on = !p.on }}>{p.on ? 'Leave out' : 'Put back'}</button>
        </li>
      {/each}
    </ul>
    {#if list.length < 6}<button type="button" class="add" onclick={() => list.push({ name: '', icon: '✨', looks: '', on: true, own: true })}>+ Something else</button>{/if}
    <button class="go" disabled={!picked.length || picked.length > 6 || !!kid.busy}>{kid.busy ? 'One moment…' : `Make ${picked.length === 1 ? 'this' : `these ${picked.length}`}`}</button>
  </form>
</main>

<style>
  main { max-width: 44rem; width: 100%; margin: 0 auto; padding: 2rem 1.25rem 4rem; overflow-y: auto; }
  h1 { margin-bottom: 0.4rem; }
  li { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; gap: 0.9rem; align-items: start; padding: 1rem; }
  li.off { opacity: 0.55; }
  .icon { font-size: 2rem; line-height: 46px; }
  li input { font-weight: 650; }
  textarea { min-height: 3.6rem; }
  .add { justify-self: start; border-style: dashed; }
  @media (max-width: 520px) { li { grid-template-columns: auto minmax(0, 1fr); } li button { grid-column: 2; justify-self: start; } }
</style>
