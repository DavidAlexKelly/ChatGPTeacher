<script lang="ts">
  import type { KidState } from '../lib/types'
  let { history }: { history: KidState['quiz_history'] } = $props()
</script>

<figure>
  <figcaption class="row small"><span><i class="g"></i> What I guessed</span><span><i class="s"></i> What I got</span></figcaption>
  <ol>
    {#each history as q, n (n)}
      <li>
        <span class="small soft">Project {q.project}, quiz {history.slice(0, n + 1).filter((x) => x.project === q.project).length}</span>
        <div class="bars">
          <span class="track"><span class="bar g" style:width="{Math.max(q.predicted, 1)}%"></span></span><b>{q.predicted}%</b>
          <span class="track"><span class="bar s" style:width="{Math.max(q.got, 1)}%"></span></span><b>{q.got}%</b>
        </div>
      </li>
    {/each}
  </ol>
</figure>

<style>
  figure { margin: 0; display: grid; gap: 0.75rem; }
  figcaption i { display: inline-block; width: 14px; height: 14px; border-radius: 4px; vertical-align: -2px; }
  .g { background: var(--sun); }
  .s { background: var(--leaf); }
  ol { display: grid; gap: 0.9rem; }
  .bars { display: grid; grid-template-columns: 1fr 3.2rem; align-items: center; gap: 3px 0.6rem; font-size: 0.9rem; }
  .track { background: var(--paper); border-radius: 5px; height: 16px; }
  .bar { display: block; height: 100%; border-radius: 5px; }
</style>
