<script lang="ts">
  // A game a child is making from blocks: what's in it, how it works, and playing it.
  import { api } from '../lib/api.svelte'
  import type { KidDetail, KidMake } from '../lib/types'
  import { memoryOf } from '../maker/engine'
  import type { Coded, Kit, Note, Play, Tool } from '../maker/types'
  import Stage from '../maker/Stage.svelte'

  let { m, nickname, usage }: { m: KidMake; nickname: string; usage: KidDetail['usage'] } = $props()
  let game = $state.raw<{ kit: Kit; play: Play; parts: Coded[]; tools: Tool[]; notes: Note[] } | null>(null)
  let error = $state('')
  let runs = $state(0)
  let stage = $state<ReturnType<typeof Stage>>()

  const DONE = { none: 'has never coded', little: 'has coded a little', lots: 'has coded a lot' }
  const STATUS = { writing: 'Being made', checking: 'Being tested', failed: "Couldn't be made", ready: '' }
  const FEATURE: Record<string, string> = { waiting: 'Being made', testing: 'Being tested', stuck: "Couldn't be made", flagged: 'Raised a concern' }
  const ALL = ['events', 'inputs', 'if', 'if and else', 'comparing', 'and, or, not', 'variables', 'sums', 'loops', 'timing', 'chance', 'functions']
  // Asking again and again without changing anything is a sign they need somebody.
  let stuck = $derived.by(() => {
    const asks = m.talk.filter((t) => t.who === 'child')
    const last = asks.at(-1)?.said.rev
    return asks.length > 2 && asks.slice(-3).every((t) => t.said.rev === last)
  })
  let tokens = $derived(usage.reduce((n, u) => ({ input: n.input + u.input, output: n.output + u.output }), { input: 0, output: 0 }))
  const k = (n: number) => (n < 1000 ? String(n) : `${Math.round(n / 1000)}k`)

  async function show() {
    error = ''
    try {
      const g = await api<{ kit: Kit; play: Partial<Play>; parts: Coded[]; tools: Tool[]; notes: Note[] }>('GET', `/mentor/makes/${m.id}`)
      game = { ...g, play: { places: [], placed: [], board: [], tricks: [], looks: {}, memory: {}, variables: [], done: [], levelled: 0, ...g.play } }
      runs++
    } catch (e) {
      error = (e as Error).message
    }
  }
</script>

<section class="card stack">
  <div>
    <h2>{m.title}</h2>
    <p class="said">{m.make.idea}</p>
    <p class="small soft">Made from blocks. {m.make.age} years old, {DONE[m.make.experience]}.</p>
  </div>
  {#if stuck}<p class="notice"><strong>{nickname} may be stuck.</strong> They've asked for help three times in a row without changing their blocks.</p>{/if}
  <div class="stack tight">
    <h3>Ideas they've used</h3>
    <ul class="row">{#each ALL as i (i)}<li class={['tag', { no: !m.ideas.includes(i) }]}>{i}{#if !m.ideas.includes(i)}<span class="vh"> (not yet)</span>{/if}</li>{/each}</ul>
  </div>
  <div class="stack tight">
    <h3>Things in it, made by the AI</h3>
    {#each m.parts as p (p.id)}
      <p class="item"><strong>{p.wish.icon} {p.wish.name}</strong> {p.about?.summary ?? p.wish.looks}{#if STATUS[p.status]} <span class="tag wait">{STATUS[p.status]}</span>{/if}{#if p.change}<br /><span class="small">Being changed: <span class="said">{p.change}</span></span>{/if}
        {#if p.about?.blocks.length}<br /><span class="small soft">It can also: {p.about.blocks.map((b) => b.says.replace(/[[\]]/g, '')).join('; ')}</span>{/if}</p>
    {:else}<p class="soft">They're still choosing.</p>{/each}
  </div>
</section>

<section class="card stack tight">
  <h2>What they asked for</h2>
  <p class="small soft">They describe a feature, and the AI gives them small blocks for its pieces. It never joins them up.</p>
  {#each m.asks as f (f.id)}
    <div class="item">
      <p><strong>{f.who === 'start' ? 'To start with' : f.who === 'mend' ? 'A block that broke' : f.who === 'helper' ? 'Through the helper' : 'They described'}</strong>{#if f.text}: <span class="said">{f.text.replace(/[[\]]/g, '')}</span>{/if}</p>
      {#if FEATURE[f.status]}<p class="small"><span class="tag wait">{FEATURE[f.status]}</span></p>{/if}
      {#if m.tools.some((t) => t.ask === f.id)}<p class="small soft">Blocks: {m.tools.filter((t) => t.ask === f.id).map((t) => t.says).join('; ')}</p>{/if}
    </div>
  {:else}<p class="soft">Nothing yet.</p>{/each}
</section>

{#if m.levels.length || m.level}
  <section class="card stack tight">
    <h2>Levels</h2>
    <p class="small soft">They describe one, and the AI lays it out with their own things in it.{#if m.level} Now it has {m.level}.{/if}</p>
    {#each m.levels as l (l.id)}
      <p class="item"><strong>{l.who === 'helper' ? 'Through the helper' : 'They described'}</strong>: <span class="said">{l.text}</span>{#if FEATURE[l.status]} <span class="tag wait">{FEATURE[l.status]}</span>{/if}</p>
    {/each}
  </section>
{/if}

<section class="card stack tight">
  <h2>Their blocks</h2>
  {#if m.blocks}<pre>{m.blocks}</pre>{:else}<p class="soft">They haven't joined any blocks yet.</p>{/if}
</section>

{#if m.make.kit && m.parts.some((p) => p.about)}
  <section class="card stack tight">
    <div class="row between"><h2>Play it</h2><div class="row">{#if game}<button class="small" onclick={() => stage?.go()}>▶ Play</button>{/if}<button class="small" onclick={show}>{game ? 'Get the newest' : 'Open it'}</button></div></div>
    {#if error}<p class="alarm" role="alert">{error}</p>{/if}
    {#if game}<div class="frame">{#key runs}<Stage bind:this={stage} kit={game.kit} play={game.play} tools={game.tools} notes={game.notes} memory={memoryOf(game.play, game.parts, game.tools, game.notes)} parts={game.parts} />{/key}</div>{/if}
  </section>
{/if}
{#if tokens.input}<p class="small soft">AI use so far, all projects: {k(tokens.input)} tokens in, {k(tokens.output)} out.</p>{/if}

<style>
  pre { margin: 0; overflow-x: auto; background: var(--paper); border-radius: var(--round); padding: 0.9rem 1rem; font: inherit; white-space: pre; }
  .no { background: none; box-shadow: inset 0 0 0 1px var(--line); color: var(--soft); font-weight: 400; }
  .frame { height: min(34rem, 70vh); border: 2px solid var(--line); border-radius: var(--round); overflow: hidden; }
</style>
