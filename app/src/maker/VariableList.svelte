<script lang="ts">
  // What the game keeps track of, and what it is right now.
  import type { Live, Memory, Play, Setting } from './types'
  import { HOLDS, named, tidy } from './variables'

  let { memory: all, play, live, locked, onplay, onopen }: { memory: Memory[]; play: Play; live: Live; locked: boolean; onplay: (p: Play) => void; /** A variable's key, or `new`. */ onopen: (key: string) => void } = $props()
  let memory = $derived(all.filter((m) => m.mine || m.used))
  function set(m: Memory, more: Setting) {
    if (m.mine) onplay({ ...play, variables: play.variables.map((v) => (`${v.of}.${v.id}` === m.key ? { ...v, ...more } : v)) })
    else onplay({ ...play, memory: { ...play.memory, [m.key]: { ...play.memory[m.key], ...more } } })
  }
</script>

<div class="row between top"><p class="small soft">A variable is something your game remembers, such as health or a score.</p><button class="small go" onclick={() => onopen('new')}>+ Make a variable</button></div>
{#if memory.length}
  <ul class="stack tight">
    {#each memory as m (m.key)}
      <li class="item">
        <button class="link name" onclick={() => onopen(m.key)}>{named(m)}</button>
        <span class="small soft">{m.steps ? 'worked out' : HOLDS[m.type].name.toLowerCase()}</span>
        <output class="small" aria-label={`${named(m)} now`}>{tidy(live.now[m.key])}</output>
        {#if !m.steps && m.type === 'number'}
          <label class="small">starts at <input type="number" step="any" disabled={locked} value={m.start} onchange={(e) => { const n = e.currentTarget.valueAsNumber; if (Number.isFinite(n)) set(m, { start: n }) }} /></label>
        {/if}
        <label class="small"><input type="checkbox" disabled={locked} checked={m.show} onchange={(e) => set(m, { show: e.currentTarget.checked })} /> on screen</label>
      </li>
    {/each}
  </ul>
{:else}
  <p class="soft">Nothing yet. Make one, or use a block that counts something, such as health.</p>
{/if}

<style>
  .top { margin-bottom: 0.6rem; }
  .top p { flex: 1 1 12rem; }
  li { display: flex; flex-wrap: wrap; align-items: center; gap: 0.2rem 0.8rem; padding: 0.3rem 0.8rem; }
  .name { font-weight: 650; padding-left: 0; }
  output { margin-left: auto; font-weight: 650; background: var(--card); border-radius: 99px; padding: 0.1rem 0.7rem; }
  label { display: flex; align-items: center; gap: 0.4rem; }
  input[type='number'] { width: 5.5rem; min-height: 40px; }
</style>
