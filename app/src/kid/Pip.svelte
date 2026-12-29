<script lang="ts">
  let { mood }: { mood: 'pip' | 'coach' } = $props()
</script>

<svg viewBox="0 0 48 48" width="48" height="48" aria-hidden="true">
  {#if mood === 'pip'}
    <path d="M24 10V4" stroke="#17302b" stroke-width="3" stroke-linecap="round" /><circle cx="24" cy="4" r="3.5" fill="#b3361b" />
    <rect x="5" y="10" width="38" height="34" rx="15" fill="#ffc53d" />
    <circle cx="17" cy="25" r="5.5" fill="#fff" /><circle cx="31" cy="25" r="5.5" fill="#fff" />
    <circle cx="18.5" cy="23.5" r="2.6" fill="#17302b" /><circle cx="32.5" cy="23.5" r="2.6" fill="#17302b" />
    <ellipse cx="24" cy="36" rx="3" ry="3.5" fill="#17302b" />
  {:else}
    <rect x="4" y="6" width="40" height="38" rx="15" fill="#0f6b57" />
    <circle cx="17" cy="23" r="3.4" fill="#fff" /><circle cx="31" cy="23" r="3.4" fill="#fff" />
    <path d="M16 32q8 6 16 0" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" />
  {/if}
</svg>

<style>svg { flex: none; }</style>
