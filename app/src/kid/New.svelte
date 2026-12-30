<script lang="ts">
  // The two ways to make a game.
  import Begin from '../maker/Begin.svelte'
  import Brief from './Brief.svelte'

  let { first, onstart }: { first: boolean; onstart: () => void } = $props()
  let way = $state<'' | 'lessons' | 'maker'>('')
</script>

{#if way}
  <p class="back"><button class="link" onclick={() => (way = '')}>← Choose again</button></p>
  {#if way === 'lessons'}<Brief {first} {onstart} />{:else}<Begin {onstart} />{/if}
{:else}
  <main class="stack">
    <h1>How do you want to make your {first ? '' : 'next '}game?</h1>
    <div class="ways">
      <button onclick={() => (way = 'lessons')}><span class="icon" aria-hidden="true">🧑‍🏫</span><strong>Teach me while we build</strong><span>Learn one idea at a time. Each time you get one, your game grows.</span></button>
      <button onclick={() => (way = 'maker')}><span class="icon" aria-hidden="true">🧩</span><strong>Make it my way</strong><span>You get the things for any game you like. You decide what happens, with blocks like “when” and “if” and your own words.</span></button>
    </div>
  </main>
{/if}

<style>
  main { max-width: 48rem; margin: 0 auto; padding: 3rem 1.25rem; gap: 1.5rem; }
  h1 { font-size: 2rem; }
  .ways { display: grid; grid-template-columns: repeat(auto-fit, minmax(16rem, 1fr)); gap: 1rem; }
  .ways button { display: grid; gap: 0.4rem; justify-items: start; align-content: start; text-align: left; border-radius: 24px; padding: 1.5rem; font-weight: 400; }
  strong { font-size: 1.25rem; }
  .icon { font-size: 2.6rem; line-height: 1.2; }
  .back { max-width: 48rem; margin: 0 auto; padding: 0.75rem 1.25rem 0; }
</style>
