<script lang="ts">
  import { Draft } from '../lib/api.svelte'
  import { kid } from '../lib/kid.svelte'
  import { when } from '../lib/stages'
  const text = new Draft('journal')
  async function save(e: SubmitEvent) {
    e.preventDefault()
    if (await kid.send('/journal', { text: text.v })) text.clear()
  }
</script>

<div class="stack">
  <div><h1>My journal</h1><p class="soft">What clicked today? What's still fuzzy? Only you write here. Your mentor can read it.</p></div>
  <form class="card stack" onsubmit={save}>
    <textarea bind:value={text.v} maxlength="1800" aria-label="New journal entry" placeholder="Today I…"></textarea>
    <div><button class="go" disabled={!text.v.trim() || !!kid.busy}>Add to journal</button></div>
  </form>
  {#each kid.s?.journal ?? [] as e (e.id)}
    <article class="card stack tight"><p class="soft small">{when(e.created)}</p><p class="said">{e.text}</p></article>
  {/each}
</div>
