import type { About, Feature, Kit, Make, Tool } from '../maker/types'

export type StepState = 'todo' | 'learning' | 'understood' | 'built'
export type BlockKind = 'say' | 'choose' | 'order' | 'match' | 'write' | 'code' | 'demo'
export interface Answer { given: string[]; correct: boolean | null; reply: string }
export type QuestionType = 'none' | 'words' | 'data_type' | 'predict' | 'gap' | 'bug' | 'order' | 'effect' | 'scenario' | 'explain' | 'decision'
export interface Block {
  kind: BlockKind; text: string; question?: QuestionType
  /** Shuffled by the server. */
  options?: string[]; left?: string[]; decision?: boolean
  lines?: { code: string; note: string }[]
  answer?: Answer | null
}
export type BuildStatus = 'writing' | 'checking' | 'ready' | 'failed'
export type BuildKind = 'demo' | 'reward' | 'change'
export type Turn = { id: number } & (
  | { type: 'said'; text: string }
  | { type: 'ready'; build: number; kind: BuildKind; step: number; summary: string }
  | { type: 'failed'; build: number }
  | { type: 'fallback'; text: string; open: boolean }
  | { type: 'lesson'; blocks: Block[]; open: boolean; demo: { id: number; status: BuildStatus; summary: string } | null; build: number | null }
)
export interface Step { id: number; piece: string; concept: string; why: string; state: StepState }
export interface Save { id: number; step: number; kind: BuildKind; summary: string; idea: string; created: number }
/** A child's own change to a build. Positions are in the file as it was built. */
export interface Tweak { start: number; end: number; new: string }
export interface Course {
  id: number; title: string; idea: string; steps: Step[]; current: number | null; finished: boolean
  /** The save point on screen. */
  version: number | null
  /** What they've changed in it themselves. */
  changes: Tweak[]
  turns: Turn[]; thinking: boolean
  making: { id: number; step: number; kind: BuildKind; status: BuildStatus; tries: number; begun?: boolean } | null
  to_check: { id: number; tries: number }[]
  saves: Save[]
}
export interface KidState {
  kid: { nickname: string; paused: boolean }
  course: Course | null
  projects: { id: number; title: string; finished: boolean }[]
  /** The newest opened Maker game, and all of them. */
  make: Make | null
  makes: { id: number; title: string }[]
  open: 'lessons' | 'maker' | null
}

// ---- the mentor's side ----

export interface Kid { id: number; nickname: string; paused: boolean; code_expires: number; last_seen: number | null }
export interface OverviewRow {
  kid: Kid; open_flags: number
  project: null | { title: string; steps: StepState[]; concept: string | null; piece: string | null; stuck: boolean; finished: boolean }
  /** The Maker game, when that's what they have open. */
  game: null | { title: string; ideas: string[] }
}
export interface FullStep extends Step { answers: number; wrong: number; evidence: string }
export interface FullOption { text: string; pair: string; correct: boolean; reply: string }
export interface FullBlock { kind: BlockKind; text: string; options: FullOption[]; lines: { code: string; note: string }[] }
export type FullEvent =
  | { type: 'started' }
  | { type: 'said'; text: string }
  | { type: 'answered'; turn: number; asked: string; given: string[]; correct: boolean | null; decision: boolean }
  | { type: 'build_ready'; build: number }
  | { type: 'build_failed'; build: number }
  | { type: 'fallback'; text: string }
  | { type: 'lesson'; lesson: { blocks: FullBlock[]; build: string; notes_used: number[] }; demo: number | null; build: number | null }
export interface FullTurn {
  id: number; event: FullEvent; status: 'shown' | 'fallback' | 'retried' | 'blocked' | 'flagged'; reason: string; created: number
}
export interface FullBuild { id: number; step: number; kind: BuildKind; instructions: string; summary: string; status: BuildStatus; tries: number; errors: string[]; created: number }
export interface Note { id: number; kid_id: number | null; mentor: string; text: string; active: boolean; used: number; created: number }
export interface KidProject {
  id: number; stuck: boolean; finished: boolean; turns: FullTurn[]; builds: FullBuild[]
  course: {
    title: string; steps: FullStep[]; current: number | null; building: number | null; version: number | null
    brief: { idea: string; must_do: string; amazing: string; enjoys: string; age: number; experience: 'none' | 'little' | 'lots' }
    memory: { id: number; kind: 'understands' | 'struggles' | 'enjoys'; text: string }[]
  }
}
export interface KidMake {
  id: number; title: string
  make: { idea: string; age: number; experience: 'none' | 'little' | 'lots'; kit: Kit | null }
  /** Their blocks in words, and the ideas in them. */
  blocks: string; ideas: string[]; asks: Feature[]; tools: Tool[]
  parts: { id: number; wish: { name: string; icon: string; looks: string }; about: About | null; status: BuildStatus; errors: string[]; change: string }[]
  /** The level in words, and every one they described. */
  level: string | null; levels: { id: number; who: 'child' | 'helper'; text: string; status: string }[]
  talk: { id: number; who: 'child' | 'helper' | 'app'; said: { text: string; example: string[]; made: string; rev: number; seen: string }; status: 'waiting' | 'shown' | 'flagged' | 'blocked'; reason: string; created: number }[]
}
export interface KidDetail {
  kid: Kid; projects: KidProject[]; makes: KidMake[]; open: 'lessons' | 'maker' | null; notes: Note[]
  flags: { id: number; reason: string; excerpt: string; created: number; resolved: number | null }[]
  log: { mentor: string; what: string; detail: string; created: number }[]
  usage: { day: number; model: string; calls: number; input: number; cached: number; output: number }[]
}
