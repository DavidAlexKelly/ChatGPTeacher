export type View = '3d' | 'side' | 'top'
export interface Block { id: string; op: string; with?: Record<string, Value>; sub?: Record<string, Block[]> }
export type Value = string | number | boolean | Block
export interface Stack { x: number; y: number; blocks: Block[] }
export interface Place { id: string; part: string; x: number; y: number; /** Above the land, in 3D. */ height?: number; direction: number }
export interface Named { id: string; name: string }
/** `style` is the part's `styled` that these colours were picked for. */
export interface Look { colours?: Record<string, string>; size?: number; style?: number }
/** The land, scenery and solid pieces. The same as `Level` in crates/core/src/level.rs. Only the engine looks inside. */
export type Level = Record<string, unknown>
export interface Setting { start?: number; show?: boolean }
/** What a variable can hold. `ask` is yes or no. */
export type Holds = 'number' | 'words' | 'ask'
/** What's in a gap of a step: something typed or picked, a variable by its key, or what an earlier step gave. */
export type Gap = string | number | boolean | { var: string } | { step: string }
/** One step of a variable that's worked out. They're listed in steps.json. `as` is what an if gives. */
export interface Step { id: string; op: string; in: Record<string, Gap>; as?: Holds }
/** A variable the child made. Its id is its name in the code, and never changes. */
export interface Variable {
  id: string; name: string; type: Holds
  /** `game`, or the key of the thing that each has its own. */
  of: string
  start: number | string | boolean; show: boolean
  /** Only when it's worked out. The last step is its value. */
  steps?: Step[]
}
/** The game as the child has put it together. The same as `Play` in crates/core/src/maker.rs. */
export interface Play {
  places: Place[]
  /** Parts that have been put in the game once, so they aren't again. */
  placed: string[]
  board: Stack[]
  tricks: Named[]; looks: Record<string, Look>; memory: Record<string, Setting>; variables: Variable[]; done: number[]
  /** Nothing is flat ground. */
  level?: Level
  /** The newest level that has been put in once, so it isn't again. */
  levelled: number
  /** How it was before the newest level. */
  before?: { level: Level | null; places: Place[] }
}
/** A gap in a block the AI made. */
export interface Slot { name: string; takes: 'thing' | 'number' | 'choice'; start: string; options: string[] }
/** What a block keeps track of. `of` is one of its slots, or `game`. */
export interface Memo { of: string; name: string; label: string; start: number }
export interface Draft { id: string; says: string; kind: 'do' | 'ask' | 'number'; again: boolean; slots: Slot[]; tip: string; code: string; remembers: Memo[] }
/** A block in the child's collection. On the board it's called `op`. */
export interface Tool extends Omit<Draft, 'id'> { id: number; op: string; ask: number; status: 'ready' | 'broken' }
/** Something they described, and what came of it. */
export interface Feature {
  id: number; who: 'start' | 'child' | 'helper' | 'mend'; text: string; status: 'waiting' | 'testing' | 'done' | 'stuck' | 'flagged'
  tries: number; say: string; already: string[]; draft?: Draft[]
}
/** Words from before there were blocks for things to do, and what they became. */
export interface Note { text: string; check: boolean; clear: string; code: string; remembers: (Memo & { show?: boolean })[] }
/** Something the game keeps track of, such as `p3.health`. `used` when a block on the board does, and `mine` when the child made it. */
export interface Memory { key: string; part: string; of: string; name: string; label: string; type: Holds; start: number | string | boolean; show: boolean; used: boolean; mine: boolean; steps?: Step[] }
/** What variables are worth right now, and what each step of the one being changed gives. */
export interface Live { now: Record<string, unknown>; steps: unknown[]; result: unknown }
export interface Input { name: string; start: number | string; min?: number; max?: number; options?: string[] }
export interface PartBlock { id: string; says: string; kind: 'do' | 'ask' | 'number'; held: boolean; inputs?: Input[]; tip: string }
export interface About {
  summary: string; size: { wide: number; long: number; tall: number }; colours: Record<string, string>
  solid: boolean; falls: boolean; ground: boolean; turns: 'spin' | 'flip' | 'never'; /** How it feels when it's moved. */ moves?: string; blocks: PartBlock[]
}
export type PartStatus = 'writing' | 'checking' | 'ready' | 'failed'
export interface Part {
  id: number; key: string; name: string; icon: string; looks: string; places: Omit<Place, 'id' | 'part'>[]
  status: PartStatus; tries: number; version: number
  /** It works already, and is getting something new. */
  changing: boolean; /** The look on its way, in the child's words. */ change: string
  /** Goes up with each new look. */ styled: number; /** It can be put back how it was. */ undo: boolean
  about: About | null
}
export interface Kit { title: string; view: View; sky: string; ground: string; parts: { name: string; icon: string; looks: string }[]; ideas: string[] }
export interface Make {
  id: number; title: string; idea: string; stage: 'thinking' | 'stuck' | 'choosing' | 'making'; kit: Kit | null; rev: number
  parts: Part[]; to_check: { id: number; tries: number }[]; saves: { id: number; created: number }[]
  thinking: boolean
  /** The newest level they described. */
  level: { id: number; text: string; status: 'waiting' | 'ready' | 'stuck' | 'flagged'; say?: string; places?: Place[]; level?: Level; left_out?: string[] } | null
  tools: Tool[]; asks: Feature[]; notes: Note[]
  talk: { id: number; who: 'child' | 'helper' | 'app'; text: string; example: string[]; made: string }[]
}
/** A part with its code, ready for the engine. */
export interface Coded { key: string; name: string; about: About; code: string }
/** What happened while they played, for the helper. */
export interface Seen { judged: Record<string, { yes: number; no: number }>; vars: Record<string, unknown>; trouble: string[] }
