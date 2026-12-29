<script lang="ts">
  import { kid } from '../lib/kid.svelte'
  import ScoreChart from './ScoreChart.svelte'
  let s = $derived(kid.s)
</script>

<div class="stack">
  <div><h1>My progress</h1><p class="soft">Good learners get better at knowing what they know. Watch the two bars get closer.</p></div>
  <section class="card stack">
    <h2>Guessed and real quiz scores</h2>
    {#if s?.quiz_history.length}<ScoreChart history={s.quiz_history} />{:else}<p class="soft">Your first quiz will show up here.</p>{/if}
  </section>
  {#if s?.finished.length}
    <section class="card stack">
      <h2>Finished projects</h2>
      <ul class="stack tight">
        {#each s.finished as f (f.number)}<li class="item"><strong>{f.question}</strong>{#if f.next_time}<br /><span class="soft">Next time: {f.next_time}</span>{/if}</li>{/each}
      </ul>
    </section>
  {/if}
</div>
