<script lang="ts">
  // How the chosen part looks, and where it is.
  import Confirm from '../lib/Confirm.svelte'
  import { Draft } from '../lib/api.svelte'
  import { kid } from '../lib/kid.svelte'
  import type { Part, Place, Play } from './types'

  let { part, play, place, locked, onplay, onpick, onremove, hulls = $bindable(false) }: {
    /** Draws round what it bumps into. */ hulls?: boolean
    part: Part; play: Play; place: Place | null; locked: boolean
    onplay: (p: Play) => void; onpick: (place: string) => void; onremove: () => void
  } = $props()
  let look = $derived(play.looks[part.key] ?? {})
  let mine = $derived(play.places.filter((p) => p.part === part.key))
  let many = $derived(mine.length)

  // This box is made anew for each part.
  // svelte-ignore state_referenced_locally
  const text = new Draft(`maker:part:${part.id}:look`)
  let sending = $state(false)
  async function send(e?: Event) {
    e?.preventDefault()
    if (!text.v.trim() || part.changing || sending) return
    sending = true
    if (await kid.send(`/maker/change/${part.id}`, { text: text.v })) text.clear()
    sending = false
  }

  const restyle = (more: object) => onplay({ ...play, looks: { ...play.looks, [part.key]: { ...look, ...more } } })
  function another() {
    const from = place ?? mine[0] ?? { x: 0, y: 0, direction: 0 }
    const id = `s${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`
    const over = Math.max(1.5, (part.about?.size.wide ?? 1) + 0.5)
    onplay({ ...play, places: [...play.places, { ...from, id, part: part.key, x: from.x + over }] })
    onpick(id)
  }
  const move = (more: Partial<Place>) => onplay({ ...play, places: play.places.map((p) => (p === place ? { ...p, ...more } : p)) })
</script>

<div class="box">
  <p class="small">{part.about?.summary}</p>
  {#if part.about?.blocks.length}<p class="small soft">It can also: {part.about.blocks.map((b) => b.says.replace(/\[(\w+)\]/g, 'some $1')).join(', ')}. Those blocks are under Actions.</p>{/if}
  {#if many > 1 && !part.about?.ground}<p class="small">There are {many}. A block with {part.name} in it is about all of them. Inside an “if” or a “when”, it’s about the ones that made it true.</p>{/if}
  <form onsubmit={send}>
    <label for="look"><strong>How should {part.name} change?</strong></label>
    <textarea id="look" bind:value={text.v} maxlength="600" rows="2" placeholder="Give it wings and a longer tail. Only its body should bump into things."
      onkeydown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) void send(e) }}></textarea>
    <div class="send">
      {#if part.change}<p class="small" role="status">Changing it: {part.change}</p>
      {:else}<p class="small soft">Its looks, its shape, or what it bumps into. What it does is up to your blocks.</p>{/if}
      <button class="go" disabled={!text.v.trim() || part.changing || sending || !!kid.busy}>Change it</button>
    </div>
  </form>
  <div class="row">
    {#if part.undo}<button class="small" disabled={locked || part.changing || !!kid.busy} onclick={() => kid.send(`/maker/undo/${part.id}`)}>Swap with how it looked before</button>{/if}
    {#if !part.about?.ground}<button class="small" aria-pressed={hulls} disabled={locked} onclick={() => (hulls = !hulls)}>Show what it bumps into</button>{/if}
  </div>
  <div class="row">
    {#each Object.entries(part.about?.colours ?? {}) as [name, colour] (name)}
      <label class="small colour"><input type="color" disabled={locked} value={look.colours?.[name] ?? colour} onchange={(e) => restyle({ colours: { ...look.colours, [name]: e.currentTarget.value }, style: part.styled })} />{name}</label>
    {/each}
    <label class="small size">size <input type="range" disabled={locked} min="0.3" max="3" step="0.1" value={look.size ?? 1} onchange={(e) => restyle({ size: Number(e.currentTarget.value) })} /></label>
  </div>
  <div class="row">
    <button class="small" disabled={locked || play.places.length >= 80} onclick={another}>Add another</button>
    {#if place}
      {#if part.about?.turns !== 'never'}<button class="small" disabled={locked} onclick={() => move({ direction: part.about?.turns === 'flip' ? (place!.direction === 270 ? 90 : 270) : (place!.direction + 45) % 360 })}>Turn it</button>{/if}
      <button class="small" disabled={locked} onclick={() => { const id = place!.id; onplay({ ...play, places: play.places.filter((p) => p.id !== id) }) }}>Take {many > 1 ? 'this one' : 'it'} away</button>
    {/if}
    <Confirm kind="small" label="Throw out {part.name}" question="Throw out {part.name}? You can't get it back. Blocks about it stay, so you can change them." yes="Throw it out" onyes={onremove} />
  </div>
  <p class="small soft">Drag things in the picture to move them. {part.about?.ground ? '' : 'Drag the background to look around.'}</p>
</div>

<style>
  .box { display: grid; gap: 0.6rem; }
  form { display: grid; gap: 0.5rem; }
  textarea { resize: none; }
  .send { display: flex; align-items: center; justify-content: space-between; gap: 0.8rem; }
  .send button { flex: none; }
  button[aria-pressed='true'] { background: var(--ink); color: #fff; }
  .colour { display: flex; align-items: center; gap: 0.35rem; }
  input[type='color'] { width: 40px; min-height: 40px; height: 40px; padding: 2px; }
  .size { display: flex; align-items: center; gap: 0.4rem; flex: 1 1 8rem; }
</style>
