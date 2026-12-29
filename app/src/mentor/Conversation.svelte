<script lang="ts">
  import type { FullTurn, KidProject, Note } from '../lib/types'
  import { when } from '../lib/when'
  let { p, nickname, notes }: { p: KidProject; nickname: string; notes: Note[] } = $props()

  const STATUS: Record<FullTurn['status'], string> = {
    shown: '', fallback: 'Pre-written, because no checked AI reply was available', retried: 'Pre-written, then replaced',
    blocked: 'Blocked: the child never saw this', flagged: 'Raised a concern',
  }
  const build = (id: number | null) => p.builds.find((b) => b.id === id)
  const who = (t: FullTurn) => (['said', 'answered'].includes(t.event.type) ? nickname : t.event.type === 'lesson' || t.event.type === 'fallback' ? 'AI teacher' : 'App')
  const note = (id: number) => notes.find((n) => n.id === id)?.text
</script>

<section class="card stack tight">
  {#each p.turns as t (t.id)}
    {const e = $derived(t.event)}
    <article class={['turn', t.status, who(t) === nickname ? 'child' : who(t) === 'App' ? 'app' : 'ai']}>
      <p class="small soft">{who(t)} · {when(t.created)}</p>
      {#if e.type === 'started'}<p>{nickname} started the project.</p>
      {:else if e.type === 'said'}<p class="said">{e.text}</p>
      {:else if e.type === 'answered'}
        <p class="small soft">Asked: {e.asked}</p>
        <p class="said">{e.given.join('\n')}{#if !e.decision && e.correct !== null}&nbsp;<span class={['tag', { bad: !e.correct }]}>{e.correct ? 'Right' : 'Wrong'}</span>{/if}</p>
      {:else if e.type === 'build_ready'}<p><strong>★ Built:</strong> {build(e.build)?.summary}</p>
      {:else if e.type === 'build_failed'}<p><strong>A build failed</strong> after three tries. {build(e.build)?.errors.join('; ')}</p>
      {:else if e.type === 'fallback'}<p class="said">{e.text}</p>
      {:else}
        {#each e.lesson.blocks as b, i (i)}
          {#if b.kind === 'code'}<pre>{b.lines.map((l) => l.code + (l.note ? `    ← ${l.note}` : '')).join('\n')}</pre>
          {:else if b.kind === 'demo'}<p class="small"><strong>Demo:</strong> {b.text}</p>
          {:else}
            <p class={['said', { ask: b.kind !== 'say' }]}>{b.text}</p>
            {#if b.options.length}<ul class="small">{#each b.options as o, j (j)}<li>{b.kind === 'order' ? `${j + 1}. ` : o.correct ? '✓ ' : '· '}{o.text}{o.pair ? ` → ${o.pair}` : ''}</li>{/each}</ul>{/if}
          {/if}
        {/each}
        {#if e.lesson.build}<details class="small"><summary>What it asked for to be built</summary><p class="said">{e.lesson.build}</p></details>{/if}
        {#each e.lesson.notes_used as n (n)}{#if note(n)}<p class="small used"><strong>Used your note:</strong> {note(n)}</p>{/if}{/each}
      {/if}
      {#if STATUS[t.status]}<p class="small"><strong>{STATUS[t.status]}.</strong> {t.reason}</p>{/if}
    </article>
  {:else}<p class="soft">No messages yet.</p>{/each}
</section>

<style>
  .turn { border-left: 5px solid var(--line); padding-left: 0.8rem; display: grid; gap: 0.3rem; min-width: 0; }
  .ai { border-color: var(--leaf); }
  .child { border-color: var(--ink); }
  .app { border-color: var(--sun); }
  .blocked, .flagged { border-color: var(--alarm); background: var(--alarm-pale); padding-block: 0.5rem; }
  .ask { font-weight: 650; }
  pre { margin: 0; overflow-x: auto; background: var(--paper); border-radius: 8px; padding: 0.6rem; font-size: 0.8rem; }
  .used { background: var(--sun-pale); border-radius: 8px; padding: 0.4rem 0.6rem; }
</style>
