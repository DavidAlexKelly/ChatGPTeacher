<script lang="ts">
  import type { KidProject } from '../lib/types'
  import Rated from './RatedList.svelte'
  let { p }: { p: KidProject } = $props()
</script>

<Rated {p} kind="know" list={p.knows} title="Things I think I know" hint="I think that…" />
<Rated {p} kind="guess" list={p.guesses} title="What I think I'll find out" hint="My guess is…" />
<p class="soft small">These lock when you move on, so you can look back at what you really thought.</p>
