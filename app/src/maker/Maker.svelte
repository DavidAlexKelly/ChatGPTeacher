<script lang="ts">
  import { onMount, untrack } from 'svelte'
  import { api, ApiError } from '../lib/api.svelte'
  import Confirm from '../lib/Confirm.svelte'
  import { kid } from '../lib/kid.svelte'
  import { when } from '../lib/when'
  import BlockTester from './BlockTester.svelte'
  import Choose from './Choose.svelte'
  import { asCode } from './code'
  import Editor from './Editor.svelte'
  import { memoryOf, type Told } from './engine'
  import { every } from './every'
  import { mendSigns } from './signs'
  import Features from './Features.svelte'
  import Helper from './Helper.svelte'
  import Level from './Level.svelte'
  import Names from './Names.svelte'
  import PartBox from './PartBox.svelte'
  import PartTester from './PartTester.svelte'
  import Stage from './Stage.svelte'
  import VariableList from './VariableList.svelte'
  import Variables from './Variables.svelte'
  import type { Coded, Live, Make, Memory, Named, Play, Seen, Stack } from './types'
  import { named } from './variables'

  let { m }: { m: Make } = $props()
  // This is made anew for each game, so its number never changes.
  // svelte-ignore state_referenced_locally
  const id = m.id
  const DRAFT = `club:draft:maker:${id}:play`

  let play = $state.raw<Play | null>(null)
  /** Goes up when `play` came from anywhere but the block editor. */
  let loads = $state(0)
  let part = $state('')
  let place = $state('')
  let playing = $state(false)
  let error = $state('')
  let pane = $state<'blocks' | 'game' | 'help'>('blocks')
  let below = $state<'part' | 'blocks' | 'level' | 'ideas' | 'variables' | 'help' | 'saves'>('blocks')
  let code = $state(false)
  let naming = $state(false)
  let width = $state(1200)
  let narrow = $derived(width < 900)
  let stage = $state<ReturnType<typeof Stage>>()
  let editor = $state<ReturnType<typeof Editor>>()
  let helper = $state<ReturnType<typeof Helper>>()
  let features = $state<ReturnType<typeof Features>>()
  let level = $state<ReturnType<typeof Level>>()
  let hulls = $state(false)

  // ---- keeping it ----

  let rev = 0
  let unsaved = $state(false)
  let timer: ReturnType<typeof setTimeout> | undefined
  let saving: Promise<void> | null = null

  async function load() {
    try {
      const r = await api<{ play: Partial<Play>; rev: number }>('GET', `/kid/maker/play/${id}`)
      const blank: Play = { places: [], placed: [], board: [], tricks: [], looks: {}, memory: {}, variables: [], done: [], levelled: 0 }
      let next: Play = { ...blank, ...r.play }
      rev = r.rev
      // Changes that never reached the server, from before a crash or lost Wi-Fi.
      try {
        const d = JSON.parse(localStorage.getItem(DRAFT) ?? 'null')
        if (d?.rev === rev && d.play?.board) { next = { ...blank, ...d.play }; soon() } else localStorage.removeItem(DRAFT)
      } catch { localStorage.removeItem(DRAFT) }
      mendSigns(next)
      play = next
      loads++
    } catch (e) {
      error = (e as Error).message
      if (!play) setTimeout(load, 3000)
    }
  }
  onMount(() => {
    void load()
    return () => { void flush() }
  })

  function soon(ms = 600) {
    unsaved = true
    clearTimeout(timer)
    timer = setTimeout(() => void save(), ms)
  }
  function save(): Promise<void> {
    clearTimeout(timer)
    timer = undefined
    saving ??= (async () => {
      const sent = play
      if (!sent) return
      try {
        rev = (await api<{ rev: number }>('POST', '/kid/maker/save', { make: id, rev, play: sent })).rev
        error = ''
        if (play === sent) { unsaved = false; localStorage.removeItem(DRAFT) }
        else soon()
      } catch (e) {
        error = (e as Error).message
        const why = e instanceof ApiError ? e.code : 0
        if (why === 409) { unsaved = false; localStorage.removeItem(DRAFT); await load() }
        else if (why === 0 || why >= 500) soon(3000)
        else if (why === 423) await kid.refresh()
      }
    })().finally(() => { saving = null })
    return saving
  }
  /** Everything they've done, saved. */
  async function flush() {
    editor?.flush()
    if (saving) await saving
    if (unsaved) await save()
  }
  function change(next: Play) {
    play = next
    localStorage.setItem(DRAFT, JSON.stringify({ rev, play: next }))
    soon()
  }
  // Somebody changed it on another device, or went back to a save point.
  $effect(() => {
    const newest = m.rev
    untrack(() => { if (play && newest > rev && !unsaved && !saving) void load() })
  })

  // ---- parts ----

  let coded = $state.raw<Coded[]>([])
  const versions = new Map<number, number>()
  $effect(() => {
    const parts = m.parts
    untrack(() => {
      if (coded.some((c) => !parts.some((p) => p.key === c.key))) coded = coded.filter((c) => parts.some((p) => p.key === c.key))
      for (const p of parts) {
        if (!p.version || versions.get(p.id) === p.version) continue
        versions.set(p.id, p.version)
        api<{ made: Pick<Coded, 'about' | 'code'> | null }>('GET', `/kid/maker/part/${p.id}`)
          .then((r) => { if (r.made) coded = [...coded.filter((c) => c.key !== p.key), { ...r.made, key: p.key, name: p.name }].sort((a, b) => Number(a.key.slice(1)) - Number(b.key.slice(1))) })
          .catch(() => versions.delete(p.id))
      }
    })
  })
  // A part that has just arrived is put in the game. After that it's theirs to move.
  $effect(() => {
    const [now, parts] = [play, m.parts]
    if (!now) return
    untrack(() => {
      const fresh = parts.filter((p) => p.about && !now.placed.includes(p.key))
      if (!fresh.length) return
      change({
        ...now,
        placed: [...now.placed, ...fresh.map((p) => p.key)],
        places: [...now.places, ...fresh.flatMap((p) => p.places.map((at, n) => ({ ...at, id: `${p.key}-${n}`, part: p.key })))],
      })
      if (!part) part = fresh[0].key
    })
  })
  // Colours picked for an older look would hide the new one.
  $effect(() => {
    const [now, parts] = [play, m.parts]
    if (!now) return
    untrack(() => {
      const old = parts.filter((p) => now.looks[p.key]?.colours && p.styled > (now.looks[p.key].style ?? 0))
      if (old.length) change({ ...now, looks: { ...now.looks, ...Object.fromEntries(old.map((p) => [p.key, { size: now.looks[p.key].size }])) } })
    })
  })
  // A new level goes in once. The one before is kept, in case they liked it more.
  $effect(() => {
    // A plain copy, as it's sent on to the game.
    const [now, next] = [play, $state.snapshot(m.level) as typeof m.level]
    if (!now || playing || next?.status !== 'ready' || !next.level || next.id <= now.levelled) return
    untrack(() => {
      const laid = next.places ?? []
      // Something that came while it was being made isn't in it, so it stays put.
      const rest = now.places.filter((p) => !laid.some((l) => l.part === p.part) && !next.left_out?.includes(p.part))
      change({ ...now, level: next.level, levelled: next.id, places: [...laid, ...rest].slice(0, 80), before: { level: now.level ?? null, places: now.places } })
      place = ''
      setTimeout(() => stage?.whole(true))
    })
  })
  $effect(() => { stage?.hulls(hulls && below === 'part') })
  $effect(() => {
    if (part && m.parts.some((p) => p.key === part && p.about)) return
    const first = m.parts.find((p) => p.about)?.key ?? ''
    untrack(() => { part = first })
  })
  let chosen = $derived(m.parts.find((p) => p.key === part) ?? null)
  let spot = $derived(play?.places.find((p) => p.id === place && p.part === part) ?? play?.places.find((p) => p.part === part) ?? null)
  let news = $derived(m.asks.filter((f) => f.status === 'done' && f.who !== 'start' && f.who !== 'mend' && (f.already.length || m.tools.some((t) => t.ask === f.id))).at(-1) ?? null)
  let memory = $derived(play ? memoryOf(play, m.parts, m.tools, m.notes) : [])
  // Nobody counts the health of a floor.
  let vars = $derived(memory.filter((v) => v.mine || v.part === 'game' || !m.parts.find((p) => p.key === v.part)?.about?.ground)
    .map((v) => ({ key: v.key, part: v.part, name: v.name, label: v.label, text: named(v), type: v.type, fixed: !!v.steps, mine: v.mine })))
  let around = $derived({ tools: m.tools, news, vars, tricks: play?.tricks ?? [], parts: m.parts.filter((p) => p.about).map((p) => ({ key: p.key, name: p.name, about: p.about })) })
  // Only when it really changes, so drawers don't jump about with every refresh.
  let same: typeof around | null = null
  let steady = $derived.by(() => { if (JSON.stringify(around) !== JSON.stringify(same)) same = $state.snapshot(around) as typeof around; return same })
  let stamp = $derived(`${loads}|${JSON.stringify([steady?.tricks, steady?.parts.map((p) => [p.key, p.name]), steady?.vars.filter((v) => v.mine).map((v) => [v.key, v.label, v.type, v.fixed])])}`)

  function pick(key: string) {
    if (!playing) stage?.still()
    part = key
    place = ''
    below = 'part'
  }
  /** The server takes it out of the game too, and the newer game then loads. */
  async function remove(p: number) {
    await flush()
    await kid.send(`/maker/remove/${p}`)
  }

  // ---- playing ----

  let seen: Seen = { judged: {}, vars: {}, trouble: [] }
  let broken = $state('')
  /** The block that went wrong, if it was one of the AI's. */
  let mends = $state('')
  function hear(t: Told) {
    if (t.type === 'stopped') editor?.glow([])
    else if (t.type === 'pulse') {
      editor?.glow(t.glow)
      if (t.mode !== 'trying') seen = { ...seen, judged: t.judged, vars: t.vars }
    } else if (t.type === 'values') live = { now: t.now, steps: t.steps, result: t.result }
    else if (t.type === 'picked') { if (t.part !== part) pick(t.part); place = t.place }
    else if (t.type === 'placed' && play) change({ ...play, places: play.places.map((p) => (p.id === t.id ? { ...p, x: t.x, y: t.y } : p)) })
    else if (t.type === 'trouble') {
      seen.trouble = [...seen.trouble, t.text].slice(-5)
      const op = play?.board.flatMap((s) => [...every(s.blocks)]).find((b) => b.id === t.block)?.op
      const tool = m.tools.find((b) => b.op === op)
      if (tool) {
        broken = `the block “${tool.says.replace(/\[\w+\]/g, '…')}”`
        mends = tool.op
        void api('POST', '/kid/maker/broken', { make: id, op: tool.op, error: t.text }).then(() => kid.refresh(), () => {})
      } else {
        broken = m.parts.find((p) => p.key === (t.part || op?.split('.')[0]))?.name ?? 'the game'
        mends = ''
      }
    }
  }

  async function mend() {
    const op = mends
    broken = mends = ''
    below = 'blocks'
    await kid.send('/maker/broken', { make: id, op, mend: true })
  }
  function toggle() {
    if (playing) { stage?.still(); editor?.glow([]); return }
    broken = mends = ''
    if (narrow) pane = 'game'
    // The newest blocks reach the game before it starts.
    editor?.flush()
    seen = { judged: {}, vars: {}, trouble: [] }
    setTimeout(() => stage?.go())
  }

  // ---- variables ----

  /** The one that's open: its key, `new`, or nothing when it's shut. */
  let variable = $state<string | null>(null)
  let panel = $state<ReturnType<typeof Variables>>()
  let live = $state.raw<Live>({ now: {}, steps: [], result: null })
  let draft = $state.raw<Memory | null>(null)
  function vary(key: string) {
    editor?.flush()
    code = false
    pane = 'blocks'
    if (variable !== null) panel?.go(key)
    else variable = key
  }
  $effect(() => { if (stage) stage.watch(variable !== null || below === 'variables', draft) })

  // ---- names, ideas, code ----

  let used = $derived(new Set(play ? play.board.flatMap((s) => [...every(s.blocks)]).flatMap((b) => [b.with?.trick].filter((v): v is string => typeof v === 'string')) : []))
  function name(tricks: Named[]) {
    naming = false
    if (play) change({ ...play, tricks })
  }
  const edit = (board: Stack[]) => { if (play) change({ ...play, board }) }
  const tick = (i: number) => { if (play) change({ ...play, done: play.done.includes(i) ? play.done.filter((d) => d !== i) : [...play.done, i] }) }
  let ops = $derived(new Set(play ? play.board.flatMap((s) => [...every(s.blocks)]).map((b) => b.op) : []))
  function describe() {
    variable = null
    below = 'blocks'
    pane = 'help'
    setTimeout(() => features?.focus())
  }
  function lay() {
    below = 'level'
    pane = 'help'
    setTimeout(() => level?.focus())
  }
  function shown() {
    pane = 'blocks'
    code = false
    variable = null
    setTimeout(() => editor?.pull('New'))
  }
  function say(text: string) {
    below = 'help'
    pane = 'help'
    setTimeout(() => helper?.ask(text))
  }
  let kept = $state(false)
  async function keep() {
    await flush()
    if (await kid.send('/maker/keep', { make: id })) { kept = true; setTimeout(() => (kept = false), 1800) }
  }
  const STATUS = { writing: 'being made', checking: 'being tested', failed: "didn't work", ready: '' }
</script>

<svelte:window bind:innerWidth={width} />

{#if m.stage === 'thinking'}
  <main class="middle" role="status"><div class="dots" aria-hidden="true"><i></i><i></i><i></i></div><p>Working out which parts your game needs…</p></main>
{:else if m.stage === 'stuck'}
  <main class="middle"><p>I couldn't think of parts for that one.</p><p class="soft">“{m.idea}”</p><button class="go" onclick={() => kid.send('/maker/think', { make: id })} disabled={!!kid.busy}>Try again</button><p class="small soft">Or start a new game with a different idea.</p></main>
{:else if m.stage === 'choosing'}
  <Choose {m} />
{:else if !play || !m.kit}
  <main class="middle" role="status">Opening your game…</main>
{:else}
  <div class="switch" role="group" aria-label="Show">
    {#each [['blocks', 'Blocks'], ['game', 'Game'], ['help', 'New blocks and help']] as const as [p, label] (p)}<button aria-pressed={pane === p} onclick={() => { pane = p; if (p === 'help' && below === 'part') below = 'blocks' }}>{label}</button>{/each}
  </div>
  {#if error}<p class="alarm oops" role="alert">{error}</p>{/if}
  <main data-pane={pane}>
    <section class="card left" aria-label="Blocks">
      <div class="parts" role="group" aria-label="Parts">
        {#each m.parts as p (p.key)}
          {#if p.about}
            <button class="small" aria-pressed={part === p.key} onclick={() => pick(p.key)}><span aria-hidden="true">{p.icon}</span> {p.name}{#if p.changing}<span class="busy" title={p.change ? 'Changing how it looks' : 'Learning something new'}><span class="vh"> {p.change ? 'changing how it looks' : 'learning something new'}</span></span>{/if}</button>
          {:else if p.status === 'failed'}
            <span class="tag bad">{p.name} didn't work</span><button class="small" onclick={() => kid.send(`/maker/again/${p.id}`)} disabled={!!kid.busy}>Try again</button><button class="small" onclick={() => remove(p.id)}>Forget it</button>
          {:else}<span class="tag coming" role="status"><span aria-hidden="true">{p.icon}</span> {p.name} {STATUS[p.status]}<span class="busy"></span></span>{/if}
        {/each}
        <button class="small add" onclick={() => say('I want ')}>+ Ask for a new thing</button>
      </div>
      <div class="tools row">
        <button class="small feature" onclick={describe}>+ Describe a feature</button>
        <button class="small feature" onclick={lay}>+ Describe a level</button>
        <button class="small" onclick={() => editor?.undo(false)} disabled={code || variable !== null}>Undo</button>
        <button class="small" onclick={() => editor?.undo(true)} disabled={code || variable !== null}>Redo</button>
        <button class="small" aria-pressed={code} onclick={() => { editor?.flush(); variable = null; code = !code }}>{code ? 'Back to blocks' : 'Show as code'}</button>
        <span class="small soft saved" role="status">{unsaved ? 'Saving…' : 'Saved'}</span>
      </div>
      <div class="work">
        {#if steady}
          <Editor bind:this={editor} around={steady} {stamp} {narrow} stacks={play.board} onchange={edit}
            ontry={(b) => { if (!playing) stage?.tryOut(b) }} onsound={(n) => { if (!playing) stage?.sound(n) }} onnames={() => (naming = true)} onvariables={(make) => vary(make ? 'new' : '')} onfeature={describe} />
          {#if !play.board.length && !code && variable === null}
            <p class="hint">Drag in a block from <strong>When</strong>, then put one from <strong>Actions</strong> inside it. Press Play to see it work.</p>
          {/if}
        {/if}
        {#if variable !== null}
          <Variables bind:this={panel} {memory} {play} parts={around.parts} tools={m.tools} {live} first={variable} onplay={(p) => change(p)} onwatch={(d) => (draft = d)} onclose={() => (variable = null)} />
        {/if}
        {#if code}
          <div class="code"><p class="small soft">These are the same blocks, written as JavaScript.</p><pre>{asCode(play, m.tools, m.notes, m.parts)}</pre></div>
        {/if}
      </div>
    </section>

    <section class={['right', { talking: ['help', 'blocks', 'level', 'part'].includes(below) }]} aria-label="Game">
      <div class="card game">
        <div class="row">
          <button class={playing ? '' : 'sun'} onclick={toggle}>{playing ? '■ Stop' : '▶ Play'}</button>
          {#if !playing}<button class="small zoom" aria-label="Closer" onclick={() => stage?.zoom(0.8)}>+</button><button class="small zoom" aria-label="Further away" onclick={() => stage?.zoom(1.25)}>−</button>{/if}
          <button class="small keep" onclick={keep} disabled={!!kid.busy}>{kept ? 'Kept ✓' : 'Keep a save point'}</button>
        </div>
        <div class="stage"><Stage bind:this={stage} kit={m.kit} {play} tools={m.tools} notes={m.notes} {memory} parts={coded} {part} {place} bind:playing {hear} />
        </div>
        {#if broken}<p class="notice small row between" role="status"><span>Something inside {broken} went wrong. It isn't your fault. {mends ? '' : 'Ask the helper to fix it.'}</span><span class="row">{#if mends}<button class="small go" onclick={mend}>Mend it</button>{/if}<button class="small" onclick={() => (broken = '')}>OK</button></span></p>{/if}
      </div>
      <div class="card below">
        <div class="tabs" role="group" aria-label="More">
          <button class="small" aria-pressed={below === 'blocks'} onclick={() => (below = 'blocks')}>New blocks</button>
          <button class="small" aria-pressed={below === 'level'} onclick={() => (below = 'level')}>Level</button>
          {#if chosen?.about}<button class="small part" aria-pressed={below === 'part'} onclick={() => (below = 'part')}>{chosen.name}</button>{/if}
          <button class="small" aria-pressed={below === 'ideas'} onclick={() => (below = 'ideas')}>Ideas</button>
          <button class="small" aria-pressed={below === 'variables'} onclick={() => (below = 'variables')}>Variables</button>
          <button class="small" aria-pressed={below === 'help'} onclick={() => (below = 'help')}>Help</button>
          <button class="small" aria-pressed={below === 'saves'} onclick={() => (below = 'saves')}>Save points</button>
        </div>
        <div class="inside">
          {#if below === 'part' && chosen?.about}
            {#key chosen.key}<PartBox part={chosen} bind:hulls {play} place={spot} locked={playing} onplay={(p) => change(p)} onpick={(p) => (place = p)} onremove={() => remove(chosen!.id)} />{/key}
          {:else if below === 'level'}<Level bind:this={level} {m} {play} locked={playing} onplay={(p) => change(p)} onwhole={() => { if (narrow) pane = 'game'; stage?.whole(true) }} />
          {:else if below === 'blocks'}<Features bind:this={features} {m} used={ops} onshow={shown} />
          {:else if below === 'variables'}<VariableList {memory} {play} {live} locked={playing} onplay={(p) => change(p)} onopen={vary} />
          {:else if below === 'help'}<Helper bind:this={helper} {m} seen={() => seen} before={flush} />
          {:else if below === 'saves'}
            <ul class="stack tight">
              {#each [...m.saves].reverse() as s (s.id)}
                <li class="item row between">{when(s.created)}<Confirm kind="small" label="Go back to this" question="Go back to how it was then? Keep a save point first if you like it now." yes="Go back" onyes={async () => { await flush(); if (await kid.send(`/maker/restore/${s.id}`)) await load() }} /></li>
              {:else}<li class="soft">Everything saves by itself. Keep a save point before you try something wild, and you can always come back to it.</li>{/each}
            </ul>
          {:else}
            <p class="small soft">Things you could try. Or do something completely different.</p>
            <ul class="stack tight ideas">
              {#each m.kit.ideas as idea, i (i)}<li><label><input type="checkbox" checked={play.done.includes(i)} onchange={() => tick(i)} /><span>{idea}</span></label></li>{/each}
            </ul>
          {/if}
        </div>
      </div>
    </section>
  </main>
  {#if naming}
    <Names names={play.tricks} {used} onsave={name} onclose={() => (naming = false)} />
  {/if}
{/if}
{#if m.kit}<PartTester {m} />{#if play && coded.length}<BlockTester {m} {play} parts={coded} />{/if}{/if}

<style>
  main:not(.middle) { flex: 1; min-height: 0; display: grid; grid-template-columns: minmax(0, 8fr) minmax(19rem, 5fr); gap: 0.8rem; padding: 0.8rem max(0.8rem, env(safe-area-inset-right)) max(0.8rem, env(safe-area-inset-bottom)) max(0.8rem, env(safe-area-inset-left)); }
  .middle { flex: 1; display: grid; align-content: center; justify-items: center; gap: 0.9rem; padding: 1.5rem; text-align: center; font-size: 1.15rem; }
  .oops { margin: 0.75rem 1rem 0; }
  section { min-width: 0; min-height: 0; }
  .left { display: flex; flex-direction: column; gap: 0.5rem; padding: 0.7rem; }
  .parts, .tabs { display: flex; flex-wrap: wrap; gap: 0.35rem; align-items: center; }
  .parts button, .tabs button { border-color: transparent; background: var(--paper); }
  .parts button[aria-pressed='true'], .tabs button[aria-pressed='true'] { background: var(--ink); color: #fff; }
  .parts .add { background: none; border: 2px dashed var(--line); }
  .coming { padding: 0.45rem 0.8rem; background: var(--sun-pale); }
  .busy { display: inline-block; width: 0.7rem; height: 0.7rem; margin-left: 0.4rem; border-radius: 50%; border: 2px solid var(--ink); border-top-color: transparent; animation: spin 0.9s linear infinite; vertical-align: -1px; }
  @keyframes spin { to { transform: rotate(1turn); } }
  .tools button { border-color: var(--line); }
  .tools .feature { background: var(--sun); border-color: var(--sun); }
  .saved { margin-left: auto; }
  .work { position: relative; flex: 1; min-height: 12rem; border: 2px solid var(--line); border-radius: var(--round); }
  .hint { position: absolute; right: 1rem; top: 1rem; width: min(19rem, 45%); pointer-events: none; background: var(--sun-pale); border-radius: var(--round); padding: 0.75rem 1rem; }
  .code { position: absolute; inset: 0; background: var(--card); border-radius: inherit; padding: 1rem; overflow: auto; z-index: 80; }
  .code pre { margin: 0.6rem 0 0; font-size: 0.95rem; line-height: 1.6; }
  .right { display: grid; grid-template-rows: minmax(0, 3fr) minmax(0, 2fr); gap: 0.8rem; }
  .talking { grid-template-rows: minmax(0, 1fr) minmax(0, 1fr); }
  .game { display: flex; flex-direction: column; gap: 0.5rem; padding: 0.7rem; min-height: 0; }
  .zoom { width: 40px; padding: 0; border-color: var(--line); }
  .keep { margin-left: auto; border-color: var(--line); }
  .stage { flex: 1; min-height: 0; border-radius: var(--round); }
  .below { display: flex; flex-direction: column; gap: 0.6rem; padding: 0.7rem; min-height: 0; }
  .inside { flex: 1; min-height: 0; overflow-y: auto; }
  .ideas label { display: flex; gap: 0.7rem; align-items: center; font-weight: 400; background: var(--paper); border-radius: var(--round); padding: 0.5rem 0.9rem; min-height: 46px; cursor: pointer; }
  .ideas input { width: 1.3rem; height: 1.3rem; flex: none; accent-color: var(--leaf); }
  .switch { display: none; }
  .dots { display: flex; gap: 0.5rem; }
  .dots i { width: 0.9rem; height: 0.9rem; border-radius: 50%; background: var(--leaf); animation: hop 0.9s infinite alternate ease-in-out; }
  .dots i:nth-child(2) { animation-delay: 0.2s; }
  .dots i:nth-child(3) { animation-delay: 0.4s; }
  @keyframes hop { to { transform: translateY(-0.7rem); } }
  @media (max-width: 899px) {
    .switch { display: grid; grid-template-columns: 1fr 1fr 1.4fr; gap: 0.4rem; padding: 0.6rem 0.8rem 0; }
    .switch button { border-color: var(--line); padding: 0.3rem; }
    .switch button[aria-pressed='true'] { background: var(--leaf); border-color: var(--leaf); color: #fff; }
    main:not(.middle) { grid-template-columns: minmax(0, 1fr); }
    main[data-pane='blocks'] .right, main[data-pane='game'] .left, main[data-pane='help'] .left, main[data-pane='help'] .game { display: none; }
    main[data-pane='help'] .right { grid-template-rows: minmax(0, 1fr); }
    main[data-pane='help'] .part { display: none; }
    .hint { left: auto; width: 55%; font-size: 0.9rem; }
  }
</style>
