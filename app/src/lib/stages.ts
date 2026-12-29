import type { Quiz, Stage } from './types'

export const STAGES: { id: Stage; name: string; title: string; blurb: string }[] = [
  { id: 'choose', name: 'Choose', title: 'What do you want to find out?', blurb: 'Pick any topic you like, then turn it into one question that makes you curious.' },
  { id: 'predict', name: 'Predict', title: 'What do you think already?', blurb: "Write it down before you look anything up. Wrong guesses are useful: surprises are easier to remember." },
  { id: 'plan', name: 'Plan', title: 'How will you find out?', blurb: 'Decide where to look and what to do with what you find. Then make the plan better.' },
  { id: 'investigate', name: 'Investigate', title: 'Go and find out', blurb: 'Read, watch, ask and try things. Write notes in your own words.' },
  { id: 'recall', name: 'Recall', title: "What's really in your head?", blurb: 'Reading your notes feels like knowing. A quiz shows what you actually know.' },
  { id: 'teach', name: 'Teach', title: 'Teach it to Pip', blurb: "Pip knows nothing about this. If you can make Pip understand, you've got it." },
  { id: 'prove', name: 'Prove', title: 'Show what you know', blurb: 'Give a short talk and answer live questions. No AI, no notes to read from.' },
  { id: 'reflect', name: 'Reflect', title: 'How did you learn it?', blurb: 'Work out what helped and what got in the way, so the next project goes better.' },
]
export const stageAt = (s: Stage) => STAGES.findIndex((x) => x.id === s)

export const SURE = ['', 'Wild guess', 'Not very sure', 'Half sure', 'Pretty sure', 'Certain']

export function percent(q: Quiz): number | null {
  if (!q.items.length || q.items.some((i) => i.mark === null)) return null
  return Math.floor((q.items.reduce((n, i) => n + (i.mark ?? 0), 0) * 100) / (q.items.length * 2))
}

export const when = (unix: number) =>
  new Date(unix * 1000).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
