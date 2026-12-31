<script lang="ts">
  // Where a child describes a level, and gets one with their own things in it.
  import { tick } from 'svelte'
  import Confirm from '../lib/Confirm.svelte'
  import { Draft } from '../lib/api.svelte'
  import { kid } from '../lib/kid.svelte'
  import type { Make, Play } from './types'

  let { m, play, locked, onplay, onwhole }: {
    m: Make; play: Play; locked: boolean
    onplay: (p: Play) => void; /** They'd like to see all of it. */ onwhole: () => void
  } = $props()
  // svelte-ignore state_referenced_locally
  const text = new Draft(`maker:${m.id}:level`)
  let input: HTMLTextAreaElement
  let sending = $state(false)
  let last = $derived(m.level)
  let busy = $derived(last?.status === 'waiting')
  export const focus = () => input?.focus()

  async function send(e?: Event) {
    e?.preventDefault()
    if (!text.v.trim() || busy || sending) return
    sending = true
    if (await kid.send('/maker/level', { make: m.id, text: text.v })) text.clear()
    sending = false
  }
  // The answer is what they're waiting to see.
  let answer = $state<HTMLElement>()
  let was = ''
  $effect(() => {
    const now = `${last?.id}:${last?.status}:${(last?.id ?? 0) > play.levelled}`
    if (was && now !== was) void tick().then(() => answer?.scrollIntoView({ block: 'nearest' }))
    was = now
  })
  function swap() {
    if (!play.before) return
    onplay({ ...play, level: play.before.level ?? undefined, places: play.before.places, before: { level: play.level ?? null, places: play.places } })
  }
  const clear = () => onplay({ ...play, level: undefined, before: { level: play.level ?? null, places: play.places } })
  const SOME = {
    '3d': 'A valley with a river and a bridge, and a castle on the hill',
    side: 'Hills, then a lake with platforms over it, and stairs up to a tower',
    top: 'A walled garden with a pond in the middle and a room in each corner',
  }
</script>

<form onsubmit={send}>
  <label for="level"><strong>{play.level ? 'What should change? Or describe a new level.' : 'What should your level be like?'}</strong></label>
  <textarea id="level" bind:this={input} bind:value={text.v} maxlength="600" rows="2" placeholder={play.level ? 'Make it longer, with a snowy bit at the end' : SOME[m.kit?.view ?? 'top']}
    onkeydown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) void send(e) }}></textarea>
  <div class="send"><p class="small soft">It uses the things you have. The rest is land and scenery.</p><button class="go" disabled={!text.v.trim() || busy || sending || !!kid.busy}>Make the level</button></div>
</form>
{#if last}
  <div class="last" bind:this={answer}>
    <p class="theirs">{last.text}</p>
    {#if busy}<p role="status">Laying out your level…</p>
    {:else if last.status === 'ready'}<p role="status">{last.id > play.levelled ? 'It’s ready. It goes in when you stop playing.' : last.say}</p>
    {:else if last.status === 'stuck'}<p role="status">I couldn't make that one, so your game is just as it was. Try saying it another way.</p>
    {:else}<p role="status">Let's try a different idea.</p>{/if}
    {#if last.status === 'stuck'}<button class="small" onclick={() => { text.v = last!.text; input.focus() }}>Change it</button>{/if}
  </div>
{/if}
<div class="row">
  {#if play.level}<button class="small" disabled={locked} onclick={onwhole}>See all of it</button>{/if}
  {#if play.before}<button class="small" disabled={locked} onclick={swap}>Swap with the one before</button>{/if}
  {#if play.level}<Confirm kind="small" label="Clear the land" question="Take away the land and scenery? Your own things stay. You can swap back after." yes="Clear it" onyes={clear} />{/if}
</div>

<style>
  form { display: grid; gap: 0.5rem; margin-bottom: 0.9rem; }
  textarea { resize: none; }
  .send { display: flex; align-items: center; justify-content: space-between; gap: 0.8rem; }
  .send button { flex: none; }
  .last { display: grid; gap: 0.45rem; justify-items: start; background: var(--paper); border-radius: var(--round); padding: 0.7rem 0.9rem; margin-bottom: 0.8rem; }
  .theirs { font-weight: 650; overflow-wrap: anywhere; }
</style>
