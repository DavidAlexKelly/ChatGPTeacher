<script lang="ts">
  /** Text from the teacher, with `code` in backticks set apart. */
  let { t }: { t: string } = $props()
  let parts = $derived(t.split(/`([^`\n]+)`/))
</script>

{#each parts as p, i (i)}{#if i % 2}<code>{p}</code>{:else}{p}{/if}{/each}

<style>
  code { font-size: 0.92em; padding: 0.08em 0.35em; border-radius: 6px; background: color-mix(in srgb, currentColor 11%, transparent); }
</style>
