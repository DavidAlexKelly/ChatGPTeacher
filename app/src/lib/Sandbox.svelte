<script lang="ts">
  import { prepare, run } from './sandbox'

  let { html, title, onproblem }: { html: string; title: string; onproblem?: (text: string) => void } = $props()
  let frame: HTMLIFrameElement
  let started = $state(false)

  $effect(() => {
    started = false
    return run(frame, prepare(html).html, false, (r) => {
      if (r.type === 'alive') started = true
      else if (r.type === 'problem') onproblem?.(r.text)
    })
  })
</script>

<div>
  <iframe bind:this={frame} {title} sandbox="allow-scripts allow-pointer-lock allow-forms"></iframe>
  {#if !started}<p role="status">Starting…</p>{/if}
</div>

<style>
  div { position: relative; width: 100%; height: 100%; min-height: 0; }
  iframe { position: absolute; inset: 0; width: 100%; height: 100%; border: 0; background: #fff; border-radius: inherit; }
  p { position: absolute; inset: 0; display: grid; place-content: center; background: var(--card); border-radius: inherit; }
</style>
