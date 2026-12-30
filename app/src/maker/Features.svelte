<script lang="ts">
  // Where a child describes something they'd like, and gets blocks for it.
  import { tick } from 'svelte'
  import { Draft } from '../lib/api.svelte'
  import { kid } from '../lib/kid.svelte'
  import type { Feature, Make } from './types'

  let { m, used, onshow }: { m: Make; /** The blocks on the board. */ used: Set<string>; /** They'd like to see the new ones. */ onshow: () => void } = $props()
  // svelte-ignore state_referenced_locally
  const text = new Draft(`maker:${m.id}:feature`)
  let input: HTMLTextAreaElement
  let sending = $state(false)
  let busy = $derived(m.asks.some((f) => f.status === 'waiting' || f.status === 'testing'))
  let list = $derived([...m.asks].reverse())
  export const focus = () => input?.focus()

  async function send(e?: Event) {
    e?.preventDefault()
    if (!text.v.trim() || busy || sending) return
    sending = true
    if (await kid.send('/maker/blocks', { make: m.id, text: text.v })) text.clear()
    sending = false
  }
  const plain = (s: string) => s.replace(/\[(\w+)\]/g, '…')
  const mine = (f: Feature) => m.tools.filter((t) => t.ask === f.id)
  /** What it says about a block they had already. */
  const says = (op: string) => {
    const t = m.tools.find((t) => t.op === op)
    if (t) return plain(t.says)
    const p = m.parts.find((p) => op.startsWith(`${p.key}.`))
    const b = p?.about?.blocks.find((b) => op === `${p.key}.${b.id}`)
    return b ? `${p!.name}: ${plain(b.says)}` : ''
  }
  // The answer is what they're waiting to see.
  let top: HTMLUListElement
  let newest = $derived(m.asks.at(-1))
  let was = ''
  $effect(() => {
    const now = `${newest?.id}:${newest?.status}`
    if (was && now !== was) void tick().then(() => top?.firstElementChild?.scrollIntoView({ block: 'nearest' }))
    was = now
  })
  const WAIT = { waiting: 'Working out which blocks that needs…', testing: 'Trying out the new blocks…' } as Record<string, string>
</script>

<form onsubmit={send}>
  <label for="feature"><strong>What do you want to happen in your game?</strong></label>
  <textarea id="feature" bind:this={input} bind:value={text.v} maxlength="600" rows="2" placeholder="When the monster jumps and lands, there’s an explosion and it hurts the player"
    onkeydown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) void send(e) }}></textarea>
  <div class="send"><p class="small soft">You get the blocks. You put them together.</p><button class="go" disabled={!text.v.trim() || busy || sending || !!kid.busy}>Get the blocks</button></div>
</form>
{#if !m.tools.length && !busy}
  <p class="notice row between"><span>There are no blocks here for things to do yet.</span><button class="small" disabled={!!kid.busy} onclick={() => kid.send('/maker/blocks', { make: m.id })}>Get a few to start with</button></p>
{/if}
<ul class="stack tight" bind:this={top}>
  {#each list as f, n (f.id)}
    <li>
      {#if f.who === 'mend'}<p class="small soft">Mending “{plain(f.text)}”</p>{:else if f.text}<p class="theirs">{f.text}</p>{/if}
      {#if WAIT[f.status]}<p role="status">{WAIT[f.status]}</p>
      {:else if f.status === 'done'}<p>{f.say}</p>
      {:else if f.status === 'stuck'}<div class="row between"><span>I couldn't make blocks for that one. Try saying it another way.</span>{#if f.who === 'child' && n === 0}<button class="small" onclick={() => { text.v = f.text; input.focus() }}>Change it</button>{/if}</div>
      {:else}<p>Let's try a different idea.</p>{/if}
      {#if mine(f).length || f.already.length}
        <ul class="row blocks">
          {#each mine(f) as t (t.op)}
            <li class={['tag', t.kind]} title={t.tip}>{plain(t.says)}{#if !used.has(t.op)}<button aria-label="Put away {plain(t.says)}" title="Put it away" disabled={!!kid.busy} onclick={() => kid.send(`/maker/forget/${t.id}`)}>×</button>{/if}</li>
          {/each}
          {#each f.already as op (op)}{#if says(op)}<li class="tag had">{says(op)}<span class="vh"> (you had this)</span></li>{/if}{/each}
        </ul>
        {#if n === 0 && f.who !== 'start' && f.who !== 'mend'}<button class="small" onclick={onshow}>Show me them</button>{/if}
      {/if}
    </li>
  {/each}
</ul>

<style>
  form { display: grid; gap: 0.5rem; margin-bottom: 0.9rem; }
  textarea { resize: none; }
  .send { display: flex; align-items: center; justify-content: space-between; gap: 0.8rem; }
  .send button { flex: none; }
  ul.stack > li { display: grid; gap: 0.45rem; justify-items: start; background: var(--paper); border-radius: var(--round); padding: 0.7rem 0.9rem; }
  .theirs { font-weight: 650; overflow-wrap: anywhere; }
  .blocks { gap: 0.35rem; }
  .blocks .tag { color: #fff; background: #0f6b57; display: inline-flex; align-items: center; gap: 0.3rem; }
  .blocks .ask { background: #1f6fb2; }
  .blocks .number { background: #5a4fbf; }
  .blocks .had { background: none; color: var(--ink); box-shadow: inset 0 0 0 2px var(--line); }
  .blocks button { min-height: 28px; width: 28px; padding: 0; border: 0; border-radius: 50%; background: #ffffff33; color: #fff; }
  li > .row { width: 100%; }
</style>
