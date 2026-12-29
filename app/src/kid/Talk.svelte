<script lang="ts">
  import { tick } from 'svelte'
  import { Draft } from '../lib/api.svelte'
  import { kid } from '../lib/kid.svelte'
  import type { Course } from '../lib/types'
  import Code from './Code.svelte'
  import Demo from './Demo.svelte'
  import Question from './Question.svelte'

  let { c }: { c: Course } = $props()
  // svelte-ignore state_referenced_locally
  const text = new Draft(`${c.id}:say`)
  let sending = $state('')
  let box: HTMLElement
  let last = $derived(c.turns.at(-1))
  let lastDemo = $derived(c.turns.filter((t) => t.type === 'lesson' && t.demo).at(-1)?.id)

  // Start reading a new reply from its top. Otherwise stay at the end.
  let before = 0
  $effect(() => {
    const id = last?.id ?? 0
    void sending
    void c.thinking
    void tick().then(() => {
      if (!box) return
      const el = last && last.type !== 'said' && !c.thinking && !sending ? box.querySelector<HTMLElement>(`[data-turn="${last.id}"]`) : null
      const top = el && el.offsetHeight > box.clientHeight - 40 ? el.offsetTop - 12 : box.scrollHeight
      box.scrollTo({ top, behavior: before && id !== before ? 'smooth' : 'auto' })
      before = id
    })
  })

  async function send(e?: SubmitEvent) {
    e?.preventDefault()
    const said = text.v.trim()
    if (!said || kid.busy) return
    sending = said
    text.clear()
    if (!(await kid.send('/say', { text: said })) && !text.v) text.v = said
    sending = ''
  }
  const keys = (e: KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); void send() }
  }
</script>

<div class="card talk">
  <div class="log" bind:this={box} role="log" aria-label="Conversation">
    {#each c.turns as t (t.id)}
      <div class="turn" data-turn={t.id}>
        {#if t.type === 'said'}
          <p class="bubble me said">{t.text}</p>
        {:else if t.type === 'fallback'}
          <p class="bubble">{t.text}</p>
          {#if t.open && !c.thinking}<div><button class="sun" disabled={!!kid.busy} onclick={() => kid.send('/retry')}>Try again</button></div>{/if}
        {:else if t.type === 'ready'}
          <p class="built"><span aria-hidden="true">★</span> {t.kind === 'change' ? 'Changed' : 'Built'}: {t.summary}</p>
        {:else if t.type === 'lesson'}
          {#each t.blocks as b, i (i)}
            {#if b.kind === 'say'}<p class="bubble said">{b.text}</p>
            {:else if b.kind === 'code'}<Code title={b.text} lines={b.lines ?? []} fresh={t === last} />
            {:else if b.kind === 'demo'}{#if t.demo}<Demo demo={t.demo} live={t.id === lastDemo} />{/if}
            {:else}<Question {b} turn={t.id} open={t.open} />{/if}
          {/each}
        {/if}
      </div>
    {/each}
    {#if sending}<p class="bubble me said">{sending}</p>{/if}
    {#if c.thinking || sending}
      <p class="bubble dots" role="status"><span class="vh">Your teacher is thinking</span><i></i><i></i><i></i></p>
      {#if !c.turns.length}<p class="soft small">Working out how to build your idea, and what you'll learn on the way. This can take a minute.</p>{/if}
    {/if}
  </div>
  <form onsubmit={send}>
    <textarea bind:value={text.v} onkeydown={keys} maxlength="2000" rows="1" aria-label="Message to your teacher" placeholder="Ask anything, or say what you'd change…"></textarea>
    <button class="go" disabled={!!kid.busy || !text.v.trim()}>Send</button>
  </form>
  <p class="soft note">Your teacher is an AI, not a person. It can be wrong.</p>
</div>

<style>
  .talk { height: 100%; display: grid; grid-template-rows: minmax(0, 1fr) auto auto; gap: 0.6rem; padding: 0.9rem; }
  .log { position: relative; overflow-y: auto; overscroll-behavior: contain; display: flex; flex-direction: column; gap: 0.75rem; padding-right: 0.3rem; }
  .turn { display: grid; gap: 0.6rem; }
  .bubble { justify-self: start; align-self: flex-start; max-width: 94%; padding: 0.65rem 0.95rem; border-radius: 18px 18px 18px 4px; background: var(--leaf-pale); }
  .me { justify-self: end; align-self: flex-end; max-width: 85%; background: var(--ink); color: #fff; border-radius: 18px 18px 4px 18px; }
  .built { background: var(--sun); border-radius: var(--round); padding: 0.6rem 0.9rem; font-weight: 650; }
  form { display: grid; grid-template-columns: 1fr auto; gap: 0.5rem; align-items: end; }
  textarea { min-height: 48px; max-height: 9rem; resize: none; field-sizing: content; }
  .note { font-size: 0.8rem; text-align: center; }
  .dots { display: flex; gap: 5px; padding: 1rem; }
  .dots i { width: 8px; height: 8px; border-radius: 50%; background: var(--leaf); animation: hop 1.1s infinite ease-in-out; }
  .dots i:nth-of-type(2) { animation-delay: 0.15s; }
  .dots i:nth-of-type(3) { animation-delay: 0.3s; }
  @keyframes hop { 0%, 60%, 100% { transform: none; opacity: 0.5; } 30% { transform: translateY(-5px); opacity: 1; } }
</style>
