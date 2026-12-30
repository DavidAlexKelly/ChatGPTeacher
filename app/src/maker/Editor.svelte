<script lang="ts">
  import * as Blockly from 'blockly/core'
  import { onMount, untrack } from 'svelte'
  import { setAround, show, take, theme, type Around } from './blocks'
  import type { Stack } from './types'

  let { around, stacks, stamp, narrow, onchange, ontry, onnames, onvariables, onfeature, onsound }: {
    around: Around; stacks: Stack[]
    /** Changes when `stacks` came from somewhere else and must be shown again. */
    stamp: string
    narrow: boolean
    onchange: (s: Stack[]) => void; ontry: (block: string) => void; onsound: (name: string) => void; onnames: () => void; onvariables: (make: boolean) => void; onfeature: () => void
  } = $props()
  let box: HTMLDivElement
  let ws: Blockly.WorkspaceSvg | null = null
  let ready = $state(false)
  let showing = ''
  let tricks = 0
  let vars = 0
  let news = 0
  let timer: ReturnType<typeof setTimeout> | undefined

  function keep() {
    clearTimeout(timer)
    timer = undefined
    if (!ws) return
    if (ws.isDragging()) { timer = setTimeout(keep, 80); return }
    onchange(take(ws))
  }
  /** Sends on any change that's still waiting. */
  export function flush() {
    // Closes a box they're still writing in, which keeps what's in it.
    Blockly.WidgetDiv.hide()
    if (timer) keep()
  }
  export const undo = (again: boolean) => ws?.undo(again)

  onMount(() => {
    const w = Blockly.inject(box, {
      renderer: 'zelos', theme, media: `${import.meta.env.BASE_URL}blockly/`, sounds: false, trashcan: false, modalInputs: false,
      collapse: false, comments: false, disable: false, maxBlocks: 1400,
      toolbox: { kind: 'categoryToolbox', contents: [] }, move: { scrollbars: true, drag: true, wheel: true },
      zoom: { controls: true, wheel: false, pinch: true, startScale: narrow ? 0.75 : 0.85, minScale: 0.4, maxScale: 1.3 },
      grid: { spacing: 28, length: 2, colour: '#dbe4da', snap: false },
    })
    ws = w
    w.addChangeListener((e) => {
      const c = e as Blockly.Events.Click
      if (e.type === Blockly.Events.CLICK && c.targetType === 'block' && c.blockId) ontry(c.blockId)
    })
    w.addChangeListener((e) => {
      if (e.isUiEvent || showing === '') return
      clearTimeout(timer)
      timer = setTimeout(keep, 40)
    })
    // A sound plays as they pick it.
    w.addChangeListener((e) => {
      const c = e as Blockly.Events.BlockChange
      if (e.type === Blockly.Events.BLOCK_CHANGE && e.recordUndo && c.element === 'field' && c.name === 'sound' && showing !== '') onsound(String(c.newValue))
    })
    w.registerButtonCallback('tricks', onnames)
    w.registerButtonCallback('feature', onfeature)
    w.registerButtonCallback('variable', () => onvariables(true))
    w.registerButtonCallback('variables', () => onvariables(false))
    const fit = new ResizeObserver(() => Blockly.svgResize(w))
    fit.observe(box)
    ready = true
    return () => { flush(); fit.disconnect(); clearTimeout(timer); ws = null; w.dispose() }
  })

  $effect(() => {
    const [now, s] = [around, stamp]
    if (!ready || !ws) return
    untrack(() => {
      if (!ws) return
      const box = ws.getToolbox() as Blockly.Toolbox | null
      const open = (box?.getSelectedItem() as Blockly.ToolboxCategory | null)?.getName()
      // A block they've just named is there to pick up straight away.
      const made = showing !== '' && now.tricks.length > tricks
      tricks = now.tricks.length
      // So is a variable.
      const mine = now.vars.filter((v) => v.mine).length
      const kept = showing !== '' && mine > vars
      vars = mine
      // So are the blocks they've just asked for.
      const fresh = showing !== '' && !!now.news && now.news.id > news
      news = now.news?.id ?? 0
      ws.updateToolbox(setAround(now))
      // It closes after each block, to leave room.
      ;(ws.getFlyout() as Blockly.Flyout | null)?.setAutoClose(true)
      if (fresh || made || kept || open) pull(fresh ? 'New' : made ? 'My blocks' : kept ? 'Variables' : open!)
      if (showing !== s) {
        showing = ''
        show(ws, stacks)
        showing = s
        ws.scroll(24, 24)
      }
    })
  })

  /** Opens a drawer. */
  export function pull(name: string) {
    const box = ws?.getToolbox() as Blockly.Toolbox | null | undefined
    const at = box?.getToolboxItems().findIndex((i) => (i as Blockly.ToolboxCategory).getName?.() === name) ?? -1
    if (at >= 0) box!.selectItemByPosition(at)
  }

  let lit: string[] = []
  /** Lights up the blocks that just ran. */
  export function glow(ids: string[]) {
    if (!ws) return
    const now = new Set(ids)
    for (const id of lit) if (!now.has(id)) ws.getBlockById(id)?.getSvgRoot().classList.remove('running')
    for (const id of ids) ws.getBlockById(id)?.getSvgRoot().classList.add('running')
    lit = ids
  }
</script>

<div class="editor" bind:this={box}></div>

<style>
  .editor { position: absolute; inset: 0; border-radius: inherit; overflow: hidden; }
  .editor :global(.injectionDiv) { border-radius: inherit; }
  .editor :global(.running > .blocklyPath) { stroke: #ffb300; stroke-width: 4px; }
  .editor :global(.blocklyToolboxCategory) { min-height: 40px; display: flex; align-items: center; }
  .editor :global(.blocklyToolboxCategoryLabel) { font-weight: 650; }
</style>
