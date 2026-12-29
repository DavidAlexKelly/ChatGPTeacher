export type Stage = 'choose' | 'predict' | 'plan' | 'investigate' | 'recall' | 'teach' | 'prove' | 'reflect'
export type Approval = { state: 'not_asked' | 'waiting' | 'approved' } | { state: 'changes_asked'; feedback: string }
export type Verdict = 'true' | 'partly_true' | 'false'
export interface Rated { text: string; confidence: number }
export interface Note { id: number; text: string; source: string; copied: boolean; gap: number | null }
export interface QuizItem {
  id: number; question: string; key?: string; answer: string | null; mark: number | null
  feedback: string; marked_by_mentor: boolean
}
export interface Quiz { predicted: number; items: QuizItem[] }
export interface TalkScore { accuracy: number; depth: number; answering: number; knows_limits: number; comment: string }
export interface Need { text: string; done: boolean }
export interface Work {
  number: number; stage: Stage; finished: boolean
  question: string; question_approval: Approval
  knows: Rated[]; guesses: Rated[]
  plan: { sources: string[]; method: string; revisions: number; approval: Approval }
  ladder: { level: number; attempts: string[] }
  notes: Note[]
  claims: { message_id: number; claim: string; checked_in: string; verdict: Verdict }[]
  quizzes: Quiz[]
  teaching: { said: string[]; pending: string | null; answered: { question: string; answer: string }[] }
  talk: TalkScore | null
  needs_new_quiz: boolean
  reflection: { what_worked: string; what_was_hard: string; next_time: string }
}
export interface ChatMessage { id: number; role: 'kid' | 'coach'; kind: 'chat' | 'attempt'; text: string; checkable: boolean }
export interface KidProject extends Work {
  id: number; notes_hidden: boolean; messages: ChatMessage[]; needs: Need[]; ready: boolean; chat_open: boolean
  hint_level: number; hint_max: number; gaps: { id: number; question: string; feedback: string }[]
}
export interface Entry { id: number; text: string; created: number }
export interface KidState {
  kid: { nickname: string; paused: boolean }
  project: KidProject | null
  journal: Entry[]
  cards: { id: number; question: string }[]
  quiz_history: { project: number; predicted: number; got: number }[]
  finished: { number: number; question: string; next_time: string }[]
  pass_percent: number
}

export type Waiting = 'question' | 'plan' | 'quiz' | 'talk'
export interface Kid { id: number; nickname: string; paused: boolean; code_expires: number; last_seen: number | null }
export interface OverviewRow {
  kid: Kid; open_flags: number
  project: null | {
    number: number; stage: Stage; finished: boolean; question: string; waiting: Waiting[]
    tries: number; failed_quizzes: number; todo: string[]
  }
}
export interface FullMessage extends Omit<ChatMessage, 'checkable'> {
  stage: Stage; status: 'shown' | 'fallback' | 'blocked' | 'flagged'; reason: string; created: number
}
export interface KidDetail {
  kid: Kid
  projects: { id: number; work: Work; needs: Need[]; waiting: Waiting[]; gaps: string[]; messages: FullMessage[] }[]
  journal: Entry[]
  flags: { id: number; reason: string; excerpt: string; created: number; resolved: number | null }[]
  log: { mentor: string; what: string; detail: string; created: number }[]
  pass_percent: number
}
export type Settings = Record<string, number>
