<script lang="ts">
  import { untrack } from 'svelte'
  import { engine, ready, readyNotes, safely, type Engine, type Told } from './engine'
  import type { Coded, Kit, Memory, Note, Play, Tool } from './types'

  let { kit, play, tools, notes, memory, parts, part = '', place = '', playing = $bindable(false), hear }: {
    kit: Pick<Kit, 'view' | 'sky' | 'ground'>; play: Play; tools: Tool[]; notes: Note[]; memory: Memory[]; parts: Coded[]; part?: string; place?: string; playing?: boolean
    hear?: (t: Told) => void
  } = $props()
  let frame: HTMLIFrameElement
  let on: Engine | null = null
  let open = $state(false)
  /** They pressed Play before it was open. */
  let early = false
  let watched: [boolean, Memory | null] = [false, null]
  const given = new Map<string, string>()

  const now = () => ({ memory: $state.snapshot(memory), tools: ready(tools), notes: readyNotes(notes) })
  // Its colours and what it bumps into are in `about`, not in the code.
  const all_of = (p: Coded) => JSON.stringify([p.about, p.code])
  const give = (p: Coded) => {
    given.set(p.key, all_of(p))
    try { return [safely(p)] } catch { return [] }
  }
  $effect(() => {
    const e = engine(frame, (t) => {
      if (t.type === 'hello') e.tell('open', { kit: $state.snapshot(kit), play, ...now(), part, parts: parts.flatMap(give) })
      else if (t.type === 'open') { open = true; if (early) { early = false; e.tell('go') } if (watched[0]) e.tell('watch', { on: true, draft: watched[1] }) }
      else if (t.type === 'pulse') playing = t.mode === 'playing' || t.mode === 'over'
      else if (t.type === 'stopped') playing = false
      hear?.(t)
    })
    on = e
    return () => { on = null; e.stop() }
  })
  $effect(() => {
    const all = parts
    if (open) untrack(() => { for (const p of all) if (given.get(p.key) !== all_of(p)) for (const g of give(p)) on?.tell('part', { part: g }) })
  })
  $effect(() => { const more = { play, ...now() }; if (open) untrack(() => on?.tell('play', more)) })
  $effect(() => { if (open) on?.tell('look', { part, place }) })

  export function go() {
    frame.focus()
    playing = true
    if (open) on?.tell('go')
    else early = true
  }
  export function still() {
    playing = early = false
    on?.tell('still')
  }
  /** Lets them hear a sound they're choosing. */
  export const sound = (name: string) => on?.tell('sound', { name })
  export const tryOut = (block: string) => on?.tell('try', { block })
  /** Starts or stops hearing what variables are worth. `draft` is one being changed. */
  export const watch = (on_: boolean, draft: Memory | null = null) => { watched = [on_, draft]; if (open) on?.tell('watch', { on: on_, draft }) }
  /** All of the level at once, until they pick something. */
  export const whole = (on_: boolean) => on?.tell('whole', { on: on_ })
  /** Draws round what counts as touching each thing. */
  export const hulls = (on_: boolean) => on?.tell('hulls', { on: on_ })
  export const zoom = (by: number) => on?.tell('zoom', { by })
</script>

<div>
  <iframe bind:this={frame} title="Your game" sandbox="allow-scripts allow-pointer-lock" allow="autoplay"></iframe>
  {#if !open}<p role="status">Opening your game…</p>{/if}
</div>

<style>
  div { position: relative; width: 100%; height: 100%; min-height: 0; border-radius: inherit; }
  iframe { position: absolute; inset: 0; width: 100%; height: 100%; border: 0; border-radius: inherit; background: var(--paper); }
  p { position: absolute; inset: 0; display: grid; place-content: center; background: var(--paper); border-radius: inherit; }
</style>
