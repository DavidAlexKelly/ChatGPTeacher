<script lang="ts">
  import { api } from '../lib/api.svelte'
  import { kid } from '../lib/kid.svelte'
  let { onskip }: { onskip: () => void } = $props()
  let card = $derived(kid.s?.cards[0])
  let answer = $state('')
  let key = $state('')
  let error = $state('')

  async function show(e: SubmitEvent) {
    e.preventDefault()
    error = ''
    try {
      key = (await api<{ key: string }>('POST', '/kid/review/answer', { card_id: card?.id, answer })).key
    } catch (e) {
      error = (e as Error).message
      void kid.refresh()
    }
  }
  async function mark(remembered: boolean) {
    if (await kid.send('/review/mark', { card_id: card?.id, remembered })) answer = key = ''
  }
</script>

{#if card}
  <div class="stack">
    <div><h1>Do you still remember?</h1><p class="soft">These are from earlier. Remembering something just as it starts to fade is what makes it stick.</p></div>
    <form class="card stack" onsubmit={show}>
      <h2>{card.question}</h2>
      <label>What I remember <textarea bind:value={answer} readonly={!!key} maxlength="1200"></textarea></label>
      {#if error}<p class="alarm" role="alert">{error}</p>{/if}
      {#if key}
        <div class="item"><p class="small soft">Your note said</p><p class="said">{key}</p></div>
        <p>Be honest. Did you have the main idea?</p>
        <div class="row"><button type="button" class="go" disabled={!!kid.busy} onclick={() => mark(true)}>Yes, I had it</button><button type="button" disabled={!!kid.busy} onclick={() => mark(false)}>Not really</button></div>
      {:else}
        <div class="row"><button class="go" disabled={!answer.trim()}>Show my note</button><button type="button" class="link" onclick={onskip}>Skip for now</button></div>
      {/if}
    </form>
    <p class="soft small">{kid.s?.cards.length} to go</p>
  </div>
{/if}
