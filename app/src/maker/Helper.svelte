<script lang="ts">
  import { tick } from 'svelte'
  import { Draft } from '../lib/api.svelte'
  import { kid } from '../lib/kid.svelte'
  import type { Make, Seen } from './types'

  let { m, seen, before }: { m: Make; seen: () => Seen; /** Saves first, so the helper sees the newest blocks. */ before: () => Promise<unknown> } = $props()
  // svelte-ignore state_referenced_locally
  const text = new Draft(`maker:${m.id}:say`)
  let list: HTMLDivElement
  let input: HTMLTextAreaElement
  let sending = $state(false)
  $effect(() => {
    void [m.talk.length, m.thinking]
    void tick().then(() => list?.scrollTo({ top: list.scrollHeight }))
  })
  export function ask(start: string) {
    if (!text.v) text.v = start
    input.focus()
  }
  async function send(e?: Event) {
    e?.preventDefault()
    if (!text.v.trim() || m.thinking || sending) return
    sending = true
    await before()
    if (await kid.send('/maker/say', { make: m.id, text: text.v, seen: seen() })) text.clear()
    sending = false
  }
</script>

<div class="box">
  <div class="list" bind:this={list} role="log" aria-label="Helper">
    {#if !m.talk.length}
      <p class="soft">Stuck? Tell me what you're trying to do, and I'll give you a hint. You can also ask for something new in your game.</p>
    {/if}
    {#each m.talk as t (t.id)}
      <div class={['said', t.who]}>
        <p>{t.text}</p>
        {#if t.example.length}<pre>{t.example.join('\n')}</pre>{/if}
        {#if t.made}<span class="tag">Making: {t.made}</span>{/if}
      </div>
    {/each}
    {#if m.thinking}<p class="said helper" role="status">Looking at your blocks…</p>{/if}
  </div>
  <form onsubmit={send}>
    <textarea aria-label="Ask the helper" bind:this={input} bind:value={text.v} maxlength="2000" rows="2" placeholder="Ask for a hint or a new part"
      onkeydown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) void send(e) }}></textarea>
    <button class="go" disabled={!text.v.trim() || m.thinking || sending || !!kid.busy}>Ask</button>
  </form>
</div>

<style>
  .box { height: 100%; min-height: 0; display: flex; flex-direction: column; gap: 0.6rem; }
  .list { flex: 1; min-height: 0; overflow-y: auto; display: grid; gap: 0.5rem; align-content: start; }
  .said { padding: 0.6rem 0.9rem; border-radius: var(--round); max-width: 94%; min-width: 0; white-space: normal; background: var(--paper); justify-self: start; }
  .said.child { background: var(--leaf-pale); justify-self: end; }
  .said > p { white-space: pre-wrap; overflow-wrap: anywhere; }
  .said.app { background: var(--sun-pale); }
  pre { margin: 0.5rem 0; padding: 0.6rem 0.8rem; background: var(--card); border-radius: 10px; overflow-x: auto; font: inherit; font-size: 0.92rem; white-space: pre; }
  form { display: flex; gap: 0.5rem; align-items: end; }
  textarea { min-height: 46px; resize: none; }
</style>
