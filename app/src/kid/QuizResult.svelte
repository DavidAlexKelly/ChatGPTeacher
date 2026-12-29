<script lang="ts">
  import { percent } from '../lib/stages'
  import type { Quiz } from '../lib/types'
  let { quiz }: { quiz: Quiz } = $props()
  let got = $derived(percent(quiz) ?? 0)
  let off = $derived(got - quiz.predicted)
</script>

<section class="card stack">
  <h2>You got {got}%. You guessed {quiz.predicted}%.</h2>
  <p>{Math.abs(off) <= 10 ? 'You know what you know. That\'s a rare skill.' : off > 0 ? 'You know more than you think.' : 'It felt more certain than it was. That happens to everyone who only rereads.'}</p>
  <ul class="stack tight">
    {#each quiz.items as i (i.id)}
      <li class="item stack tight">
        <strong>{i.question}</strong>
        <p class="said">{i.answer}</p>
        <p class="small"><span class={['tag', { wait: i.mark !== 2 }]}>{['Missed', 'Partly', 'Got it'][i.mark ?? 0]}</span> {i.feedback}</p>
      </li>
    {/each}
  </ul>
</section>
