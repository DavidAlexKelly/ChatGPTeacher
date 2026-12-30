<script lang="ts">
  // One gap in a step. It takes something typed, a variable, or what an earlier step gave.
  import type { Gap, Memory, Step } from './types'
  import { each, fits, gives, leads, named, takes, typeOf } from './variables'

  let { step, gap, label, before, all, mine, of, parts, onset }: {
    step: Step; gap: string; label: string; /** The steps above this one. */ before: Step[]; all: Memory[]
    /** The variable being worked out: its key, and what it belongs to. */ mine: string; of: string
    parts: { key: string; name: string }[]; onset: (g: Gap) => void
  } = $props()
  let value = $derived(step.in[gap])
  let type = $derived(takes(step, gap))
  let options = $derived(typeOf(step).in![gap].options ?? [])
  let steps = $derived(before.map((s, i) => ({ s, n: i + 1 })).filter(({ s }) => fits(gives(s), type)))
  // Only what couldn't send it round in a circle.
  let vars = $derived((type === 'each' ? each(all) : all.filter((m) => fits(m.type, type))).filter((m) => m.key !== mine && !leads(m.key, mine, all)))
  let typed = $derived(typeof value !== 'object' && ['number', 'words', 'any'].includes(type))
  let now = $derived(typeof value === 'object' ? ('var' in value ? `var:${value.var}` : `step:${value.step}`) : typed ? 'typed' : type === 'ask' ? (value ? 'yes' : 'no') : String(value))
  const call = (m: Memory) => (m.part !== 'game' && m.part === of ? `its ${m.label}` : named(m))
  let shown = $derived([
    ...(['number', 'words', 'any'].includes(type) ? ['typed'] : type === 'ask' ? ['yes', 'no'] : type === 'thing' ? parts.map((p) => p.key) : type === 'pick' ? options.map((o) => o[0]) : []),
    ...(type === 'each' ? vars.map((m) => m.key) : [...steps.map(({ s }) => `step:${s.id}`), ...vars.map((m) => `var:${m.key}`)]),
  ])
  function pick(v: string) {
    if (v === 'typed') onset(type === 'number' ? 0 : '')
    else if (type === 'ask' && (v === 'yes' || v === 'no')) onset(v === 'yes')
    else if (v.startsWith('step:')) onset({ step: v.slice(5) })
    else if (v.startsWith('var:')) onset({ var: v.slice(4) })
    else onset(v)
  }
</script>

<span class={['gap', { typed, used: typeof value === 'object' || type === 'each' }]}>
  {#if typed}
    {#if type === 'number'}<input type="number" step="any" aria-label={label} {value} onchange={(e) => { const n = e.currentTarget.valueAsNumber; if (Number.isFinite(n)) onset(n); else e.currentTarget.value = String(value) }} />
    {:else}<input aria-label={label} maxlength="120" {value} oninput={(e) => onset(e.currentTarget.value)} />{/if}
  {/if}
  <select aria-label={typed ? `${label}: use something else` : label} value={now} onchange={(e) => pick(e.currentTarget.value)}>
    {#if !shown.includes(now)}<option value={now}>{type === 'each' || type === 'thing' ? 'Choose…' : '(gone)'}</option>{/if}
    {#if type === 'thing'}{#each parts as p (p.key)}<option value={p.key}>{p.name}</option>{/each}
    {:else if type === 'pick'}{#each options as [v, words] (v)}<option value={v}>{words}</option>{/each}
    {:else if type === 'each'}{#each vars as m (m.key)}<option value={m.key}>{named(m)}</option>{/each}
    {:else}
      {#if type === 'ask'}<option value="yes">yes</option><option value="no">no</option>{:else}<option value="typed">Type it in</option>{/if}
      {#if steps.length}<optgroup label="Steps above">{#each steps as { s, n } (s.id)}<option value={`step:${s.id}`}>Step {n}</option>{/each}</optgroup>{/if}
      {#if vars.length}<optgroup label="Variables">{#each vars as m (m.key)}<option value={`var:${m.key}`}>{call(m)}</option>{/each}</optgroup>{/if}
    {/if}
  </select>
</span>

<style>
  .gap { display: inline-flex; vertical-align: middle; max-width: 100%; border: 2px solid var(--line); border-radius: 12px; background: var(--card); overflow: hidden; }
  .gap:focus-within { border-color: var(--leaf); }
  .used { background: var(--leaf-pale); border-color: var(--leaf); }
  input:not([type='checkbox']) { width: 5.5rem; min-height: 40px; border: 0; border-radius: 0; padding: 0.2rem 0.6rem; background: none; }
  input:not([type='number']) { width: 8rem; }
  select { width: auto; field-sizing: content; max-width: 13rem; min-height: 40px; border: 0; border-radius: 0; padding: 0.2rem 0.5rem; background: none; font-weight: 650; }
  /* Next to something typed, there's only the arrow. */
  .typed select { appearance: none; field-sizing: fixed; width: 1.9rem; padding: 0; border-left: 2px solid var(--line); color: transparent; background: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='8'%3E%3Cpath d='M1 1l5 5 5-5' fill='none' stroke='%2317302b' stroke-width='2'/%3E%3C/svg%3E") center no-repeat; }
  option, optgroup { color: var(--ink); background: var(--card); }
</style>
