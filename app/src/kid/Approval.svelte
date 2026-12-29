<script lang="ts">
  import type { Approval } from '../lib/types'
  let { a, what }: { a: Approval; what: string } = $props()
</script>

{#if a.state === 'waiting'}
  <p class="notice" role="status">Sent! Your mentor is looking at your {what}. You can keep chatting with the coach.</p>
{:else if a.state === 'approved'}
  <p class="ok" role="status">Your mentor said yes to your {what}.</p>
{:else if a.state === 'changes_asked'}
  <p class="notice" role="status"><strong>Your mentor says:</strong> <span class="said">{a.feedback}</span></p>
{/if}

<style>.ok { background: var(--leaf-pale); border-radius: var(--round); padding: 0.75rem 1rem; }</style>
