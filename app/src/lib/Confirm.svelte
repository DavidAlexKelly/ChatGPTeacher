<script lang="ts">
  let { label, question, yes, onyes, kind = '', needed = () => true }: {
    label: string; question: string; yes: string; onyes: () => void; kind?: string
    /** Checked on each press: when false, there's nothing to ask about. */
    needed?: () => boolean
  } = $props()
  let asking = $state(false)
</script>

{#if asking}
  <div class="alarm stack tight" role="alertdialog" aria-label={question}>
    <p>{question}</p>
    <div class="row">
      <button class="danger" onclick={() => { asking = false; onyes() }}>{yes}</button>
      <!-- svelte-ignore a11y_autofocus -->
      <button autofocus onclick={() => (asking = false)}>Cancel</button>
    </div>
  </div>
{:else}
  <button class={kind} onclick={() => (needed() ? (asking = true) : onyes())}>{label}</button>
{/if}
