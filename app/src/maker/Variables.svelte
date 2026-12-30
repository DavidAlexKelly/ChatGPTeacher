<script lang="ts">
  // Where a child makes and changes variables. One can be set by blocks, or
  // worked out in steps, each of which can use what the steps above it gave.
  import { onMount, tick, untrack } from 'svelte'
  import Confirm from '../lib/Confirm.svelte'
  import Gap from './Gap.svelte'
  import type { Gap as GapValue, Holds, Live, Memory, Play, Setting, Step, Tool, Variable } from './types'
  import { GROUPS, HOLDS, LETTERS, MOST_STEPS, MOST_VARIABLES, STEPS, another, blank, fits, gives, keyOf, named, newId, newStep, plain, problem, saysOf, takes, tidy, typeOf, usesOf } from './variables'

  let { memory, play, parts, tools, live, first, onplay, onwatch, onclose }: {
    memory: Memory[]; play: Play; parts: { key: string; name: string }[]; tools: Tool[]; live: Live
    /** The one to open, by its key, or `new`. */ first: string
    onplay: (p: Play) => void; /** The one being changed, so the game can say what its steps give. */ onwatch: (m: Memory | null) => void; onclose: () => void
  } = $props()

  /** The one that's open, by its key. */
  let open = $state('')
  let draft = $state<Variable>(fresh())
  /** Kept to one side when they switch to "Set by blocks", so nothing they made is lost. */
  let steps = $state<Step[]>([])
  let how = $state<'blocks' | 'steps'>('blocks')
  let was = ''
  let error = $state('')
  let search = $state('')
  let adding = $state(false)
  let input = $state<HTMLInputElement>()
  let end = $state<HTMLElement>()

  function fresh(): Variable { return { id: '', name: '', type: 'number', of: 'game', start: 0, show: true } }
  const now = (): Variable => {
    const { id, name, type, of, start, show } = $state.snapshot(draft) as Variable
    return { id, name: name.trim(), type, of, start, show, ...(how === 'steps' && { steps: $state.snapshot(steps) as Step[] }) }
  }
  function load(key: string) {
    const v = play.variables.find((v) => keyOf(v) === key)
    open = key === 'new' || memory.some((m) => m.key === key) ? key : ''
    draft = structuredClone(v ?? fresh())
    steps = structuredClone(v?.steps ?? [])
    // A step may have gained a gap since it was made.
    for (const s of steps) for (const k of Object.keys(typeOf(s).in ?? {})) s.in[k] ??= plain(s, k, parts, memory)
    how = v?.steps ? 'steps' : 'blocks'
    was = JSON.stringify(now())
    error = ''
    adding = false
    if (open === 'new') void tick().then(() => input?.focus())
  }
  onMount(() => {
    load(first || memory.find((m) => m.mine)?.key || memory.find((m) => m.used)?.key || 'new')
    return () => onwatch(null)
  })

  let theirs = $derived(memory.find((m) => m.key === open && !m.mine) ?? null)
  let found = $derived(memory.filter((m) => (m.mine || m.used) && named(m).toLowerCase().includes(search.trim().toLowerCase())))
  let uses = $derived.by(() => { const m = memory.find((m) => m.key === open); return m ? usesOf(m, play, tools, memory) : { blocks: 0, changes: 0, others: [] } })
  let inUse = $derived(uses.blocks + uses.others.length > 0)
  let used = $derived([...(uses.blocks ? [`${uses.blocks} ${uses.blocks === 1 ? 'block' : 'blocks'}`] : []), ...uses.others.map(named)].join(', '))
  let owner = $derived(parts.find((p) => p.key === draft.of)?.name ?? '')

  // The game works the steps out as they change.
  $effect(() => {
    const v = { ...draft, steps: how === 'steps' ? $state.snapshot(steps) as Step[] : undefined }
    const m: Memory | null = open && !theirs ? { key: keyOf(v), part: v.of, of: owner, name: v.id || 'new', label: v.name, type: v.type, start: v.start, show: v.show, used: true, mine: true, ...(v.steps && { steps: v.steps }) } : null
    untrack(() => onwatch(m))
  })

  /** Keeps what's open. False if it isn't ready to be. */
  function keep(): boolean {
    if (!open || theirs || JSON.stringify(now()) === was) return true
    const v = now()
    error = how === 'steps' && uses.changes ? `${uses.changes === 1 ? 'A block changes' : `${uses.changes} blocks change`} this one, so it can’t be worked out too. Take ${uses.changes === 1 ? 'it' : 'them'} out first.` : problem(v, memory, parts)
    if (error) return false
    const old = v.id
    if (!old) v.id = newId(v.name, memory, play)
    onplay({ ...play, variables: old ? play.variables.map((o) => (o.id === old ? v : o)) : [...play.variables, v] })
    draft.id = v.id
    open = keyOf(v)
    was = JSON.stringify(now())
    return true
  }
  export const go = (key: string) => { if (key !== open && (open === 'new' && !draft.name.trim() && !steps.length || keep())) load(key) }
  const done = () => { if (keep()) onclose() }
  function remove() {
    onplay({ ...play, variables: play.variables.filter((v) => v.id !== draft.id) })
    onclose()
  }
  const setting = (m: Memory, more: Setting) => onplay({ ...play, memory: { ...play.memory, [m.key]: { ...play.memory[m.key], ...more } } })

  function retype(type: Holds) {
    draft.type = type
    draft.start = blank(type)
    // An if at the end gives whatever the variable holds.
    const last = steps.at(-1)
    if (last?.as) give(last, type)
  }
  function give(s: Step, as: Holds) {
    s.as = as
    for (const k of ['then', 'else']) if (!okay(s, k)) s.in[k] = plain(s, k, parts, memory)
  }
  /** Whether what's in a gap still fits it. */
  function okay(s: Step, k: string) {
    const g = s.in[k]
    const type = takes(s, k)
    if (typeof g !== 'object') return typeof g === typeof blank(type as Holds)
    const from = 'step' in g ? steps.find((x) => x.id === g.step) : memory.find((m) => m.key === g.var)
    return !!from && fits('op' in from ? gives(from) : from.type, type)
  }
  /** After a step goes or changes, gaps that used it start again. */
  function mend() {
    for (const s of steps) for (const [k, g] of Object.entries(s.in)) if (typeof g === 'object' && 'step' in g && !okay(s, k)) s.in[k] = plain(s, k, parts, memory)
  }
  function add(op: string) {
    steps.push(newStep(op, $state.snapshot(steps) as Step[], draft.type, parts, memory.filter((m) => m.key !== open)))
    adding = false
    error = ''
    void tick().then(() => end?.scrollIntoView({ block: 'nearest' }))
  }
  const pieces = (s: Step) => saysOf(s).split(/(\[\w+\])/).filter(Boolean).map((p) => (p.startsWith('[') ? { gap: p.slice(1, -1), words: '' } : { gap: '', words: p }))
  const LABELS: Record<string, string> = { a: 'first gap', b: 'second gap', c: 'third gap', d: 'fourth gap', e: 'fifth gap', f: 'sixth gap', places: 'decimal places', how: 'how to compare', what: 'which property', sign: 'how to compare', way: 'which way', low: 'lowest', high: 'highest', test: 'check', then: 'then', else: 'or else', thing: 'which thing', each: 'which variable' }
</script>

<div class="panel" role="region" aria-label="Variables">
  <nav aria-label="All variables">
    <button class="small new" aria-pressed={open === 'new'} disabled={play.variables.length >= MOST_VARIABLES} onclick={() => go('new')}>+ New variable</button>
    {#if memory.filter((m) => m.mine || m.used).length > 6}<input type="search" aria-label="Search" placeholder="Search…" bind:value={search} />{/if}
    {#each [['Made by you', found.filter((m) => m.mine)], ['From your blocks', found.filter((m) => !m.mine)]] as const as [title, list] (title)}
      {#if list.length}
        <h3>{title}</h3>
        <ul>
          {#each list as m (m.key)}
            <li><button aria-pressed={open === m.key} onclick={() => go(m.key)}><span class={['sign', m.type]} aria-hidden="true">{m.steps ? 'ƒ' : HOLDS[m.type].sign}</span><span class="who">{named(m)}</span><span class="now">{tidy(live.now[m.key])}</span></button></li>
          {/each}
        </ul>
      {/if}
    {/each}
  </nav>

  <div class="edit">
    {#if theirs}
      <h2>{named(theirs)}</h2>
      <p class="soft">A number that your blocks keep track of. It came with them, so its name stays the same.</p>
      <div class="fields">
        <label>Starts at <input type="number" step="any" value={theirs.start} onchange={(e) => { const n = e.currentTarget.valueAsNumber; if (Number.isFinite(n)) setting(theirs!, { start: n }) }} /></label>
        <label class="tick"><input type="checkbox" checked={theirs.show} onchange={(e) => setting(theirs!, { show: e.currentTarget.checked })} /> Show it on screen</label>
      </div>
      <p class="small soft">Now: <strong>{tidy(live.now[theirs.key])}</strong>{#if used} · Used in {used}{/if}</p>
      <div class="row foot"><button class="go" onclick={onclose}>Done</button></div>
    {:else if open}
      <div class="fields">
        <label class="grow">Name <input bind:this={input} bind:value={draft.name} maxlength="24" placeholder="Score, danger, level…" oninput={() => (error = '')} onkeydown={(e) => { if (e.key === 'Enter' && !e.isComposing) done() }} /></label>
        <label>Holds <select value={draft.type} disabled={inUse} onchange={(e) => retype(e.currentTarget.value as Holds)}>{#each Object.entries(HOLDS) as [k, h] (k)}<option value={k}>{h.name}</option>{/each}</select></label>
        <label>Belongs to <select bind:value={draft.of} disabled={inUse}><option value="game">The whole game</option>{#each parts as p (p.key)}<option value={p.key}>Each {p.name}</option>{/each}</select></label>
      </div>
      {#if draft.of !== 'game'}<p class="small soft">Every {owner} has its own.</p>{/if}
      {#if inUse}<p class="small soft">It’s in use, so what it holds and who it belongs to stay the same.</p>{/if}

      <div class="how" role="group" aria-label="Where its value comes from">
        <button aria-pressed={how === 'blocks'} onclick={() => { how = 'blocks'; error = '' }}><strong>Set by blocks</strong><span class="small">Your blocks change it as you play</span></button>
        <button aria-pressed={how === 'steps'} onclick={() => { how = 'steps'; error = ''; if (!steps.length) adding = true }}><strong>Worked out</strong><span class="small">It works itself out, all the time</span></button>
      </div>

      {#if how === 'blocks'}
        <div class="fields">
          <label class="grow">Starts {draft.type === 'number' ? 'at' : 'as'}
            {#if draft.type === 'number'}<input type="number" step="any" value={draft.start} onchange={(e) => { const n = e.currentTarget.valueAsNumber; if (Number.isFinite(n)) draft.start = n }} />
            {:else if draft.type === 'words'}<input maxlength="120" value={draft.start} oninput={(e) => (draft.start = e.currentTarget.value)} />
            {:else}<select value={draft.start ? 'yes' : 'no'} onchange={(e) => (draft.start = e.currentTarget.value === 'yes')}><option>yes</option><option>no</option></select>{/if}
          </label>
        </div>
      {:else}
        {#if steps.length}<ol class="steps">
          {#each steps as s, i (s.id)}
            <li>
              <div class="head"><span class="n">{i + 1}</span><strong>{typeOf(s).name}</strong>
                {#if s.as}<label class="small gives">gives <select value={s.as} onchange={(e) => { give(s, e.currentTarget.value as Holds); mend() }}>{#each Object.entries(HOLDS) as [k, h] (k)}<option value={k}>{h.name.toLowerCase()}</option>{/each}</select></label>{/if}
                <button class="small off" aria-label={`Take out step ${i + 1}`} onclick={() => { steps.splice(i, 1); mend() }}>✕</button></div>
              <div class="says">
                {#each pieces(s) as { gap, words }, n (n)}
                  {#if gap}
                    <Gap step={s} {gap} label={`Step ${i + 1}, ${LABELS[gap] ?? gap}`} before={steps.slice(0, i)} all={memory} mine={open} of={draft.of} {parts} onset={(g: GapValue) => { s.in[gap] = g; error = '' }} />
                  {:else}<span>{words}</span>{/if}
                {/each}
                {#if another(s)}<button class="small extra" aria-label={`Step ${i + 1}: add another`} title="Add another" onclick={() => { const k = another(s)!; s.in[k] = plain(s, k, parts, memory) }}>+</button>{/if}
                {#if 'c' in s.in}<button class="small extra" aria-label={`Step ${i + 1}: take the last one off`} title="Take the last one off" onclick={() => { delete s.in[LETTERS.filter((k) => k in s.in).at(-1)!] }}>−</button>{/if}
                <output class={['gave', gives(s)]} aria-label={`Step ${i + 1} gives`}>= {tidy(live.steps[i])}</output>
              </div>
            </li>
          {/each}
        </ol>{/if}
        {#if adding}
          <div class="choose" role="group" aria-label="Steps to add">
            {#each GROUPS as g (g)}
              <div><h3>{g}</h3><div class="row">{#each STEPS.filter((s) => s.group === g && !s.hidden) as s (s.op)}<button class="small" title={s.tip} onclick={() => add(s.op)}>{s.name}</button>{/each}</div></div>
            {/each}
            {#if steps.length}<button class="link" onclick={() => (adding = false)}>Not now</button>{/if}
          </div>
        {:else if steps.length < MOST_STEPS}<button class="small add" onclick={() => (adding = true)}>+ Add a step</button>{/if}
        {#if steps.length}<p class="result" bind:this={end}>{draft.name.trim() || 'It'} is <output aria-label="Result">{tidy(live.result)}</output> <span class="small soft">The last step is its value.</span></p>{/if}
      {/if}

      <label class="tick"><input type="checkbox" bind:checked={draft.show} /> Show it on screen</label>
      {#if used}<p class="small soft">Used in {used}</p>{/if}
      {#if error}<p class="alarm" role="alert">{error}</p>{/if}
      <div class="row foot">
        <button class="go" onclick={done}>Done</button><button onclick={onclose}>Cancel</button>
        {#if draft.id && !inUse}<span class="last"><Confirm kind="small" label="Delete it" question={`Delete ${draft.name || 'it'}?`} yes="Delete" onyes={remove} /></span>{/if}
      </div>
    {/if}
  </div>
</div>

<style>
  .panel { position: absolute; inset: 0; z-index: 80; display: grid; grid-template-columns: 13.5rem minmax(0, 1fr); background: var(--card); border-radius: inherit; overflow: hidden; }
  nav { background: var(--paper); padding: 0.7rem; overflow-y: auto; display: flex; flex-direction: column; gap: 0.5rem; }
  nav h3 { font-size: 0.85rem; color: var(--soft); margin-top: 0.4rem; }
  nav ul { display: grid; gap: 0.3rem; }
  nav li button { width: 100%; display: flex; align-items: center; gap: 0.5rem; border: 0; border-radius: 10px; padding: 0.3rem 0.5rem; min-height: 42px; text-align: left; font-size: 0.9rem; }
  nav li button[aria-pressed='true'], .new[aria-pressed='true'] { background: var(--ink); color: #fff; }
  .new { flex: none; border-color: var(--line); }
  .sign { flex: none; min-width: 2rem; text-align: center; border-radius: 6px; padding: 0.1rem 0.25rem; font-size: 0.72rem; color: #fff; background: #5a4fbf; }
  .sign.words { background: #0f6b57; }
  .sign.ask { background: #1f6fb2; }
  .who { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
  .now { max-width: 45%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 400; }
  .edit { scroll-padding-bottom: 5.5rem; padding: 1rem; overflow-y: auto; display: grid; gap: 0.8rem; align-content: start; }
  .fields { display: flex; flex-wrap: wrap; gap: 0.7rem; align-items: end; }
  .fields label { flex: 0 1 11.7rem; }
  .fields .grow { flex: 1 1 10rem; }
  .tick { display: flex; align-items: center; gap: 0.6rem; min-height: 40px; }
  .tick input { width: 1.3rem; height: 1.3rem; accent-color: var(--leaf); }
  .how { display: grid; grid-template-columns: 1fr 1fr; gap: 0.5rem; }
  .how button { display: grid; border-color: var(--line); border-radius: var(--round); text-align: left; padding: 0.5rem 0.9rem; font-weight: 400; }
  .how button[aria-pressed='true'] { border-color: var(--leaf); background: var(--leaf-pale); }
  .steps { display: grid; gap: 0.6rem; }
  .steps li { background: var(--paper); border-radius: var(--round); padding: 0.6rem 0.8rem; }
  .head { display: flex; align-items: center; gap: 0.6rem; }
  .n { width: 1.7rem; height: 1.7rem; display: grid; place-content: center; border-radius: 50%; background: var(--ink); color: #fff; font-size: 0.85rem; font-weight: 650; }
  .off { margin-left: auto; border-color: transparent; background: none; }
  .gives { display: flex; align-items: center; gap: 0.4rem; font-weight: 400; }
  .gives select { width: auto; min-height: 40px; padding: 0.1rem 0.4rem; }
  .says { display: flex; flex-wrap: wrap; align-items: center; gap: 0.4rem 0.5rem; margin-top: 0.4rem; }
  .extra { width: 40px; padding: 0; border: 2px dashed var(--line); }
  .gave { margin-left: auto; padding: 0.2rem 0.8rem; border-radius: 99px; background: var(--card); font-weight: 650; max-width: 100%; overflow-wrap: anywhere; }
  .choose { display: grid; gap: 0.6rem; border: 2px dashed var(--line); border-radius: var(--round); padding: 0.8rem; }
  .choose .row { gap: 0.4rem; margin-top: 0.2rem; }
  .choose button.small { border-color: var(--line); }
  .add { justify-self: start; border: 2px dashed var(--line); }
  .result { background: var(--sun-pale); border-radius: var(--round); padding: 0.6rem 0.9rem; font-weight: 650; }
  .result .small { font-weight: 400; margin-left: 0.4rem; }
  .foot { position: sticky; bottom: -1rem; background: var(--card); padding: 0.6rem 0 1rem; margin-bottom: -1rem; }
  .last { margin-left: auto; }
  @media (max-width: 899px) {
    .panel { position: fixed; border-radius: 0; padding: env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left); grid-template-columns: minmax(0, 1fr); grid-template-rows: auto minmax(0, 1fr); }
    nav { max-height: 9rem; }
    .fields label { flex: 1 1 8rem; }
  }
</style>
