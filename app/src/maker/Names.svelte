<script lang="ts">
  // Making, renaming and removing the child's own blocks.
  import type { Named } from './types'

  let { names, used, onsave, onclose }: { names: Named[]; used: Set<string>; onsave: (n: Named[]) => void; onclose: () => void } = $props()
  // svelte-ignore state_referenced_locally
  let list = $state(names.map((n) => ({ ...n })))
  let fresh = $state('')
  let error = $state('')
  let dialog: HTMLDialogElement
  $effect(() => { dialog.showModal() })

  function save(e: SubmitEvent) {
    e.preventDefault()
    const all = [...list.map((n) => ({ ...n, name: n.name.trim() })), ...(fresh.trim() ? [{ id: `n${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`, name: fresh.trim() }] : [])]
    if (all.some((n) => !n.name)) { error = 'Every one needs a name.'; return }
    if (new Set(all.map((n) => n.name.toLowerCase())).size < all.length) { error = 'Two have the same name.'; return }
    onsave(all)
  }
</script>

<dialog bind:this={dialog} onclose={onclose} aria-label="Your own blocks">
  <form class="stack" onsubmit={save}>
    <h2>Your own blocks</h2>
    <!-- svelte-ignore a11y_autofocus -->
    <label>A new one <input bind:value={fresh} maxlength="24" autofocus placeholder="boost, celebrate…" /></label>
    {#if list.length}
      <ul class="stack tight">
        {#each list as n, i (n.id)}
          <li>
            <input aria-label="Name" bind:value={n.name} maxlength="24" />
            {#if used.has(n.id)}<span class="small soft">in use</span>
            {:else}<button type="button" class="small" onclick={() => list.splice(i, 1)}>Remove</button>{/if}
          </li>
        {/each}
      </ul>
    {/if}
    {#if error}<p class="alarm" role="alert">{error}</p>{/if}
    <div class="row"><button class="go">Done</button><button type="button" onclick={() => dialog.close()}>Cancel</button></div>
  </form>
</dialog>

<style>
  dialog { border: 0; border-radius: 20px; padding: 1.25rem; width: min(26rem, calc(100vw - 2rem)); max-height: 85vh; overflow-y: auto; color: inherit; }
  dialog::backdrop { background: #17302b80; }
  li { display: flex; gap: 0.5rem; align-items: center; }
  li input { flex: 1; }
</style>
