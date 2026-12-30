<script lang="ts">
  // What the game keeps track of, such as health. It comes from the blocks they use.
  import type { Memory, Play, Setting } from './types'

  let { memory: all, play, locked, onplay }: { memory: Memory[]; play: Play; locked: boolean; onplay: (p: Play) => void } = $props()
  let memory = $derived(all.filter((m) => m.used))
  const set = (key: string, more: Setting) => onplay({ ...play, memory: { ...play.memory, [key]: { ...play.memory[key], ...more } } })
</script>

{#if memory.length}
  <p class="small soft">Your game remembers these. They're called variables.</p>
  <ul class="stack tight">
    {#each memory as m (m.key)}
      <li>
        <strong>{m.part === 'game' ? '' : `${m.of}’s `}{m.label}</strong>
        <label class="small">starts at <input type="number" step="any" disabled={locked} value={m.start} onchange={(e) => { const n = e.currentTarget.valueAsNumber; if (Number.isFinite(n)) set(m.key, { start: n }) }} /></label>
        <label class="small"><input type="checkbox" disabled={locked} checked={m.show} onchange={(e) => set(m.key, { show: e.currentTarget.checked })} /> on screen</label>
      </li>
    {/each}
  </ul>
{:else}
  <p class="soft">Nothing yet. Use a block that changes a number, such as health or a score. It turns up here, and you can choose what it starts at.</p>
{/if}

<style>
  li { display: flex; flex-wrap: wrap; align-items: center; gap: 0.4rem 0.9rem; }
  strong { flex: 1 1 7rem; }
  label { display: flex; align-items: center; gap: 0.4rem; }
  input[type='number'] { width: 5.5rem; min-height: 40px; }
</style>
