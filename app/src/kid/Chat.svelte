<script lang="ts">
  import { tick } from 'svelte'
  import { Draft } from '../lib/api.svelte'
  import { kid } from '../lib/kid.svelte'
  import type { KidProject } from '../lib/types'
  import Pip from './Pip.svelte'

  let { p }: { p: KidProject } = $props()
  // svelte-ignore state_referenced_locally
  const text = new Draft(`${p.id}:${p.stage}:chat`)
  // svelte-ignore state_referenced_locally
  const tried = new Draft(`${p.id}:${p.stage}:tried`)
  let attempt = $state(false)
  let sending = $state('')
  let box: HTMLElement

  let teach = $derived(p.stage === 'teach')
  let field = $derived(attempt ? tried : text)

  const OPENERS: Record<string, string> = {
    choose: "Hi! What are you curious about? It can be anything. Tell me, and we'll turn it into a question worth chasing.",
    predict: "Tell me one thing you think you know about this. I won't say if it's right. That's for you to find out.",
    plan: 'Write a first plan, then tell me about it. I\'ll ask about the shakiest part so you can make it stronger.',
    investigate: "How's the hunt going? If you get stuck, press “I tried something” and tell me what you did.",
    teach: "Hi, I'm Pip! I'm an AI and I know nothing about your topic. Can you explain it to me from the start?",
    reflect: "You did it! Now let's work out how you learned it. What surprised you?",
  }

  $effect(() => {
    void p.messages.length
    void sending
    void tick().then(() => box?.scrollTo({ top: box.scrollHeight }))
  })

  async function send(e?: SubmitEvent) {
    e?.preventDefault()
    const said = field.v.trim()
    if (!said || kid.busy) return
    const from = field
    sending = said
    from.clear()
    if (await kid.send('/message', { text: said, attempt })) attempt = false
    else if (!from.v) from.v = said
    sending = ''
  }

  const keys = (e: KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); void send() }
  }
</script>

<section class="card">
  <header>
    <Pip mood={teach ? 'pip' : 'coach'} />
    <div>
      <h2>{teach ? 'Pip' : 'Coach'}</h2>
      <p class="small soft">An AI, not a person. {teach ? 'Pip knows only what you say.' : 'It can be wrong, so check.'}</p>
    </div>
  </header>

  <div class="log" bind:this={box} role="log" aria-label="Conversation">
    <p class="bubble coach">{OPENERS[p.stage]}</p>
    {#each p.messages as m (m.id)}
      {#if !(sending && m === p.messages.at(-1) && m.role === 'kid')}
        <p class="bubble said {m.role}">{#if m.kind === 'attempt'}<span class="small">What I tried</span><br />{/if}{m.text}</p>
      {/if}
    {/each}
    {#if sending}
      <p class="bubble said kid">{sending}</p>
      <p class="bubble coach thinking" role="status"><span class="vh">Thinking</span><i></i><i></i><i></i></p>
    {/if}
  </div>

  {#if p.stage === 'investigate'}
    <div class="hints small">
      <span>Hint size</span>
      <span class="steps" role="img" aria-label="{p.hint_level} of {p.hint_max}">{#each { length: p.hint_max } as _, i (i)}<i class={{ on: i < p.hint_level }}></i>{/each}</span>
      {#if p.hint_level > 0}<button class="link" onclick={() => kid.act('new_problem')}>I'm on to something new</button>{/if}
    </div>
  {/if}

  <form onsubmit={send}>
    {#if attempt}
      <label>What did you try, and what happened?
        <textarea bind:value={tried.v} maxlength="1500" placeholder="I looked in… and found… but…"></textarea>
      </label>
    {:else}
      <textarea bind:value={text.v} onkeydown={keys} maxlength="1500" aria-label={teach ? 'Explain it to Pip' : 'Message to the coach'} placeholder={teach ? 'Explain it to Pip…' : 'Write to your coach…'}></textarea>
    {/if}
    <div class="row between">
      {#if p.stage === 'investigate'}
        <button type="button" onclick={() => (attempt = !attempt)}>{attempt ? 'Just chat' : 'I tried something'}</button>
      {:else}<span></span>{/if}
      <button class="go" disabled={!!kid.busy || !field.v.trim()}>{attempt ? 'Get a hint' : 'Send'}</button>
    </div>
  </form>
</section>

<style>
  section { display: grid; grid-template-rows: auto 1fr auto auto; gap: 0.75rem; height: min(44rem, calc(100vh - 2rem)); height: min(44rem, calc(100dvh - 2rem)); padding: 1rem; }
  header { display: flex; gap: 0.75rem; align-items: center; }
  .log { overflow-y: auto; display: flex; flex-direction: column; gap: 0.6rem; min-height: 6rem; overscroll-behavior: contain; }
  .bubble { max-width: 88%; padding: 0.6rem 0.9rem; border-radius: 18px; }
  .coach { background: var(--leaf-pale); border-bottom-left-radius: 4px; align-self: flex-start; }
  .kid { background: var(--ink); color: #fff; border-bottom-right-radius: 4px; align-self: flex-end; }
  form { display: grid; gap: 0.5rem; }
  textarea { min-height: 4.2rem; resize: none; }
  .hints { display: flex; align-items: center; gap: 0.6rem; min-height: 40px; }
  .steps { display: flex; gap: 4px; }
  .steps i { width: 22px; height: 10px; border-radius: 5px; background: var(--line); }
  .steps i.on { background: var(--sun); box-shadow: inset 0 0 0 1.5px var(--ink); }
  .thinking { display: flex; gap: 5px; padding: 1rem; }
  .thinking i { width: 8px; height: 8px; border-radius: 50%; background: var(--leaf); animation: hop 1.1s infinite ease-in-out; }
  .thinking i:nth-of-type(2) { animation-delay: 0.15s; }
  .thinking i:nth-of-type(3) { animation-delay: 0.3s; }
  @keyframes hop { 0%, 60%, 100% { transform: none; opacity: 0.5; } 30% { transform: translateY(-5px); opacity: 1; } }
</style>
