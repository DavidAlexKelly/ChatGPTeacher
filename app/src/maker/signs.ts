// Puts right the signs in games saved before the menus were fixed.
import list from './blocks.json'
import { every } from './every'
import type { Play } from './types'

const PICKS = new Map((list as { op: string; in?: Record<string, { type: string; options?: string[][] }> }[]).map((o) =>
  [o.op, Object.entries(o.in ?? {}).filter(([, s]) => s.type === 'pick')]))

/** Menus once kept what they showed, such as × for *, which the game took for a plus. */
export function mendSigns(play: Play) {
  for (const b of play.board.flatMap((s) => [...every(s.blocks)])) for (const [k, slot] of PICKS.get(b.op) ?? []) {
    const wrong = slot.options?.find(([kept, shown]) => kept !== shown && shown === b.with?.[k])
    if (wrong) b.with![k] = wrong[0]
  }
}
