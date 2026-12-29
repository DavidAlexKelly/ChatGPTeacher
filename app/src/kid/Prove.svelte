<script lang="ts">
  import type { KidProject } from '../lib/types'
  let { p }: { p: KidProject } = $props()
  const LEVEL = ['', 'Not yet', 'Getting there', 'Good', 'Excellent']
</script>

{#if p.talk}
  <section class="card stack">
    <h2>What your mentor thought</h2>
    <dl>
      <dt>Got the facts right</dt><dd>{LEVEL[p.talk.accuracy]}</dd>
      <dt>Explained why, not just what</dt><dd>{LEVEL[p.talk.depth]}</dd>
      <dt>Answered live questions</dt><dd>{LEVEL[p.talk.answering]}</dd>
      <dt>Knew what they don't know</dt><dd>{LEVEL[p.talk.knows_limits]}</dd>
    </dl>
    {#if p.talk.comment}<p class="notice said">{p.talk.comment}</p>{/if}
  </section>
{:else}
  <section class="card stack">
    <h2>Get your talk ready</h2>
    <ol class="stack tight">
      <li><strong>Start with your question.</strong> Why did you want to know?</li>
      <li><strong>Say what you guessed</strong> and where you were wrong.</li>
      <li><strong>Explain what you found out</strong> so a younger kid would get it.</li>
      <li><strong>Say what you still don't know.</strong> Experts do this all the time.</li>
    </ol>
    <p>About three minutes is plenty. Then people ask you questions. "I don't know, but here's how I'd find out" is a great answer.</p>
    <p class="notice">The AI is switched off for this part. Tell your mentor when you're ready.</p>
  </section>
{/if}

<style>
  ol { list-style: decimal; padding-left: 1.4rem; }
  dl { display: grid; grid-template-columns: 1fr auto; gap: 0.5rem 1rem; margin: 0; }
  dd { margin: 0; font-weight: 700; }
</style>
