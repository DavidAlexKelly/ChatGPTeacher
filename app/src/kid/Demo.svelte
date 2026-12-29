<script lang="ts">
  import { api } from '../lib/api.svelte'
  import Sandbox from '../lib/Sandbox.svelte'
  import type { BuildStatus } from '../lib/types'

  let { demo, live }: { demo: { id: number; status: BuildStatus; summary: string }; live: boolean } = $props()
  let html = $state('')
  let wanted = $state(false)
  let error = $state('')
  // Only the newest one runs by itself, to go easy on older tablets.
  let on = $derived(demo.status === 'ready' && (live || wanted))

  $effect(() => {
    if (!on || html) return
    api<{ html: string }>('GET', `/kid/build/${demo.id}`).then((r) => (html = r.html)).catch((e) => (error = e.message))
  })
</script>

{#if demo.status === 'failed'}
  <p class="item soft">I tried to make something to show you here, but it didn't work.</p>
{:else if on && html}
  <figure><div class="frame"><Sandbox {html} title="Demo" /></div><figcaption class="small soft">{demo.summary}</figcaption></figure>
{:else if demo.status === 'ready' && !on}
  <div class="item row between"><span>{demo.summary}</span><button class="small" onclick={() => (wanted = true)}>Play again</button></div>
{:else}
  <p class="item making" role="status">{error || 'Making something to show you…'}</p>
{/if}

<style>
  figure { margin: 0; display: grid; gap: 0.3rem; }
  .frame { height: min(22rem, 60vh); border: 2px solid var(--line); border-radius: var(--round); overflow: hidden; }
  .making { animation: glow 1.4s infinite alternate; }
  @keyframes glow { to { background: var(--sun-pale); } }
</style>
