import type { Block } from './types'

/** Every block in a list, however deep. */
export function* every(blocks: Block[]): Generator<Block> {
  for (const b of blocks) {
    yield b
    for (const v of Object.values(b.with ?? {})) if (typeof v === 'object') yield* every([v])
    for (const s of Object.values(b.sub ?? {})) yield* every(s)
  }
}
