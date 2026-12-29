<script lang="ts">
  import { api } from '../lib/api.svelte'
  import Sandbox from '../lib/Sandbox.svelte'
  import type { FullStep, KidDetail, KidProject } from '../lib/types'

  let { p, nickname, usage }: { p: KidProject; nickname: string; usage: KidDetail['usage'] } = $props()
  let html = $state('')
  let showing = $state(0)
  let error = $state('')

  const STATE: Record<FullStep['state'], string> = { built: 'Built', understood: 'Understood', learning: 'Learning now', todo: 'Not started' }
  const DONE = { none: 'has never coded', little: 'has coded a little', lots: 'has coded a lot' }
  let c = $derived(p.course)
  let struggles = $derived(c.memory.filter((m) => m.kind === 'struggles'))
  let missed = $derived(c.steps.filter((s) => s.wrong > 0 && s.state !== 'built'))
  let failed = $derived(p.builds.filter((b) => b.status === 'failed'))
  let tokens = $derived(usage.reduce((n, u) => ({ input: n.input + u.input, output: n.output + u.output }), { input: 0, output: 0 }))
  const k = (n: number) => (n < 1000 ? String(n) : `${Math.round(n / 1000)}k`)

  async function show() {
    error = ''
    try {
      const id = c.version!
      html = (await api<{ html: string }>('GET', `/mentor/builds/${id}`)).html
      showing = id
    } catch (e) {
      error = (e as Error).message
    }
  }
</script>

<section class="card stack">
  <div>
    <h2>{c.title || 'Making a plan'}</h2>
    <p class="said">{c.brief.idea}</p>
    <p class="small soft">{c.brief.age} years old, {DONE[c.brief.experience]}.{c.brief.enjoys ? ` Enjoys: ${c.brief.enjoys}` : ''}</p>
  </div>
  <ol class="stack tight">
    {#each c.steps as s (s.id)}
      <li class={['item step', s.state]}>
        <div class="row between"><strong>{s.concept}</strong><span class={['tag', { wait: s.state === 'learning' }]}>{c.building === s.id ? 'Being built' : STATE[s.state]}</span></div>
        <p class="small">Earns: {s.piece}</p>
        {#if s.answers}<p class="small soft">{s.answers} {s.answers === 1 ? 'question' : 'questions'} answered, {s.wrong} wrong</p>{/if}
        {#if s.evidence}<p class="small"><strong>How the AI knows:</strong> {s.evidence}</p>{/if}
      </li>
    {/each}
  </ol>
</section>

<section class={['card stack tight', { stuck: p.stuck }]}>
  <h2>Where it's going wrong</h2>
  {#if p.stuck}<p class="notice"><strong>{nickname} looks stuck.</strong> They've had three or more wrong answers on this idea. A word from you could help.</p>{/if}
  {#each struggles as m (m.id)}<p class="item">{m.text} <span class="small soft">The AI's view</span></p>{/each}
  {#each missed as s (s.id)}<p class="item">{s.wrong} wrong {s.wrong === 1 ? 'answer' : 'answers'} on “{s.concept}”</p>{/each}
  {#each failed as b (b.id)}<p class="item">The AI couldn't build something after {b.tries} tries. <span class="small soft">{b.errors.join('; ')}</span></p>{/each}
  {#if !p.stuck && !struggles.length && !missed.length && !failed.length}<p class="soft">Nothing to worry about.</p>{/if}
</section>

{#if c.version}
  <section class="card stack tight">
    <div class="row between"><h2>What they've made</h2><button class="small" onclick={show}>{showing === c.version ? 'Start again' : 'Run it'}</button></div>
    {#if error}<p class="alarm" role="alert">{error}</p>{/if}
    {#if html}<div class="frame">{#key html}<Sandbox {html} title="{nickname}'s project" />{/key}</div>{/if}
  </section>
{/if}

{#if tokens.input}<p class="small soft">AI use so far, all projects: {k(tokens.input)} tokens in, {k(tokens.output)} out.</p>{/if}

<style>
  .step { border-left: 6px solid var(--line); }
  .step.built { border-color: var(--leaf); }
  .step.learning, .step.understood { border-color: var(--sun); }
  .stuck { box-shadow: inset 0 0 0 3px var(--sun); }
  .frame { height: min(34rem, 75vh); border: 2px solid var(--line); border-radius: var(--round); overflow: hidden; }
</style>
