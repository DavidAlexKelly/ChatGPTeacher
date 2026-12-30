<script lang="ts">
  import { applied, coloured, read, type Part, type Row } from '../lib/logic'
  import type { Tweak } from '../lib/types'

  let { html, idea, concept, changes, locked, onchange }: {
    html: string; idea: string; concept: string; changes: Tweak[]; locked: boolean; onchange: (t: Tweak[]) => void
  } = $props()
  type Spot = Extract<Part, { old: string }>
  let logic = $derived(read(html, idea))
  let before = $derived(html.split('\n'))
  let now = $derived(applied(html, changes).split('\n'))

  const at = (p: Spot) => changes.find((c) => c.start === p.start && c.end === p.end)
  const code = (p: Spot) => at(p)?.new ?? p.old
  const inside = (text: string) => (/^["']/.test(text) ? text.slice(1, -1) : text.replace(/^\((.*)\)$/, '$1'))
  function set(p: Spot, next: string) {
    const rest = changes.filter((c) => c.start !== p.start || c.end !== p.end)
    onchange(next === p.old ? rest : [...rest, { start: p.start, end: p.end, new: next }])
  }
  function setNumber(p: Spot, n: number) {
    if (!Number.isFinite(n)) return
    const tidy = String(+Math.max(-999999, Math.min(999999, n)).toFixed(4))
    if (/e/.test(tidy)) return
    set(p, n < 0 && tidy !== p.old ? `(${tidy})` : tidy)
  }
  /** Small numbers move in small steps. */
  const step = (p: Spot) => { const d = p.old.split('.')[1]?.length ?? 0; return d ? (d === 1 ? 0.1 : 0.05) : 1 }
  // The same marks the server refuses, taken out while they type.
  const setText = (p: Spot, words: string) => {
    const quote = p.old[0]
    set(p, quote + words.replace(/["'`\\<>&\n\r]/g, '').slice(0, 60) + quote)
  }
  const label = (r: Row, p: Spot) => {
    const names = r.parts.filter((x) => x.t === 'name').map((x) => x.text)
    return p.t === 'pick' ? `Choose for ${names[0] ?? 'this'}` : `Value for ${names[0] ?? 'this'}`
  }
</script>

{#snippet parts(r: Row)}
  <p class="say">
    {#each r.parts as p, i (i)}
      {#if p.t === 'word'}<span>{p.text}</span>
      {:else if p.t === 'name'}<b class="name">{p.text}</b>
      {:else if p.t === 'code'}<code>{p.text}</code>
      {:else}
        {const v = $derived(inside(code(p)))}
        <span class={['spot', { mine: !!at(p) }]}>
          {#if p.t === 'number'}
            <button class="step" aria-label="Less" disabled={locked} onclick={() => setNumber(p, +v - step(p))}>−</button>
            <input class="number" type="text" inputmode="decimal" aria-label={label(r, p)} disabled={locked} value={v} size={Math.max(2, v.length)}
              onchange={(e) => { const n = e.currentTarget.value.trim(); if (n && Number.isFinite(+n)) setNumber(p, +n); e.currentTarget.value = inside(code(p)) }} />
            <button class="step" aria-label="More" disabled={locked} onclick={() => setNumber(p, +v + step(p))}>+</button>
          {:else if p.t === 'colour'}
            <input type="color" aria-label={label(r, p)} disabled={locked} value={v} onchange={(e) => setText(p, e.currentTarget.value)} />
          {:else if p.t === 'text'}
            <input class="text" type="text" maxlength="60" aria-label={label(r, p)} disabled={locked} value={v} size={Math.min(24, Math.max(4, v.length + 1))}
              onchange={(e) => { setText(p, e.currentTarget.value); e.currentTarget.value = inside(code(p)) }} />
          {:else}
            <select aria-label={label(r, p)} disabled={locked} value={v} onchange={(e) => set(p, e.currentTarget.value)}>
              {#each p.options as [value, name] (value)}<option {value}>{name}</option>{/each}
            </select>
          {/if}
        </span>
      {/if}
    {/each}
  </p>
  {#each r.inside as b (b.label)}
    <div class="path">
      <span class="when">{b.label}</span>
      <div>{#each b.rows as x, i (i)}{@render parts(x)}{/each}{#if b.more}<p class="soft small">…and the parts I look after</p>{/if}</div>
    </div>
  {/each}
{/snippet}

{#snippet lines(all: number[])}
  <pre>{#each all as i (i)}<span class={{ changed: now[i] !== before[i] }}>{#each coloured(now[i].replace(/^\s+/, (s) => s.slice(Math.min(...all.map((x) => before[x].search(/\S|$/)))))) as [kind, text], j (j)}<i class={kind}>{text}</i>{/each}{'\n'}</span>{/each}</pre>
{/snippet}

{#snippet card(r: Row)}
  <li class="card">
    {#if r.note}<p class="soft small">{r.note}</p>{/if}
    <div class="logic">{@render parts(r)}</div>
    {@render lines(r.lines)}
  </li>
{/snippet}

<div class="wrap">
  <div class="top row between">
    <p>{#if concept}This is where <strong>{concept.split(':')[0]}</strong> lives in your project.{/if} Change anything in yellow and see what happens. You can't break it for good.</p>
    {#if changes.length}<button class="small" disabled={locked} onclick={() => onchange([])}>Put it all back</button>{/if}
  </div>
  {#if locked}<p class="notice small">Something new is being built. You can change things again when it's ready.</p>{/if}
  {#each logic.groups as g (g.where)}
    <h3>{g.where}</h3>
    <ul>{#each g.rows as r, i (i)}{@render card(r)}{/each}</ul>
  {/each}
  {#if logic.loose.length}<h3>The code</h3>{@render lines(logic.loose)}{/if}
  {#if logic.more.length}
    <details><summary>More to play with ({logic.more.length})</summary><ul>{#each logic.more as r, i (i)}{@render card(r)}{/each}</ul></details>
  {/if}
  {#if !logic.groups.length && !logic.loose.length && !logic.more.length}<p>There's nothing to change by hand in this one. Tell your teacher what you'd like to be different.</p>{/if}
</div>

<style>
  .wrap { height: 100%; overflow-y: auto; display: grid; align-content: start; gap: 0.7rem; padding: 0.9rem; }
  h3 { margin-top: 0.3rem; }
  ul { display: grid; gap: 0.6rem; }
  .card { padding: 0.75rem 0.9rem; border-radius: var(--round); display: grid; gap: 0.5rem; min-width: 0; box-shadow: none; }
  .logic { display: grid; gap: 0.4rem; }
  .say { display: flex; flex-wrap: wrap; align-items: center; gap: 0.35rem 0.45rem; }
  .name { padding: 0.05rem 0.6rem; border-radius: 999px; background: var(--leaf-pale); font-weight: 650; }
  .path { display: grid; grid-template-columns: 5.2rem minmax(0, 1fr); gap: 0.5rem; padding: 0.5rem 0.6rem; border-left: 4px solid var(--leaf); background: var(--paper); border-radius: 4px 12px 12px 4px; }
  .path > div { display: grid; gap: 0.4rem; min-width: 0; }
  .when { font-weight: 650; color: var(--leaf); padding-top: 0.45rem; }
  .spot { display: inline-flex; align-items: center; background: var(--sun-pale); border: 2px solid var(--sun); border-radius: 12px; overflow: hidden; max-width: 100%; }
  .spot:focus-within { outline: 3px solid var(--leaf); outline-offset: 1px; }
  .spot.mine { background: var(--sun); }
  .spot :is(input, select) { border: 0; background: none; min-height: 40px; padding: 0 0.5rem; font-weight: 650; outline: none; border-radius: 0; width: auto; max-width: 100%; field-sizing: content; }
  .spot .number { text-align: center; padding: 0 0.2rem; min-width: 2.2rem; }
  .spot input[type='color'] { width: 3.4rem; padding: 0.2rem; }
  .step { min-height: 40px; width: 40px; padding: 0; border: 0; border-radius: 0; background: none; font-size: 1.2rem; }
  code { font-size: 0.86rem; overflow-wrap: anywhere; }
  pre { margin: 0; overflow-x: auto; background: var(--ink); color: #e9f3ee; border-radius: 10px; padding: 0.5rem 0.8rem; font-size: 0.8rem; line-height: 1.6; }
  pre span { display: block; width: max-content; min-width: 100%; }
  pre .changed { box-shadow: -0.8rem 0 0 #4b4a2a, 0.8rem 0 0 #4b4a2a; background: #4b4a2a; }
  i { font-style: normal; }
  .key { color: #ff9f7a; } .text { color: #a8e08a; } .number:not(input) { color: #ffd36b; } .call { color: #8fd0ff; } .note { color: #8aa79c; }
  .spot .text { color: inherit; }
  @media (max-width: 600px) { .path { grid-template-columns: minmax(0, 1fr); gap: 0.2rem; } .when { padding-top: 0; } }
  summary { cursor: pointer; font-weight: 650; padding: 0.4rem 0; }
</style>
