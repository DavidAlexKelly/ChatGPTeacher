<script lang="ts">
  import { session } from './lib/api.svelte'
  import Login from './Login.svelte'
  import Kid from './kid/Kid.svelte'
  import Mentor from './mentor/Mentor.svelte'
</script>

{#if session.offline}
  <p class="offline" role="status">Can't reach the club server. Trying again. What you've typed is safe on this device.</p>
{/if}
{#if !session.token}
  <Login />
{:else if session.role === 'mentor'}
  <Mentor />
{:else}
  <Kid />
{/if}

<style>
  .offline { position: sticky; top: 0; z-index: 5; background: var(--sun); padding: 0.5rem 1rem; text-align: center; font-weight: 650; }
</style>
