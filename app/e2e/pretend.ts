// A made-up club, so a project can be put through the real app without an AI.
import type { Page } from '@playwright/test'

export const page_ = (body: string) => `<!doctype html>\n<html><body>${body}</body></html>`
export const script = (code: string, type = '') => page_(`<p id="out">hello</p><script${type && ` type="${type}"`}>${code}</script>`)

/** Runs a hand-written project in the real app. In a test run, gives what went wrong. */
export async function fake(page: Page, html: string, mode: 'test' | 'play', idea = '') {
  let report: (errors: string[]) => void
  const errors = new Promise<string[]>((r) => (report = r))
  const checking = mode === 'test'
  const course = {
    id: 1, title: 'T', idea: 'i', current: 1, finished: false, version: checking ? null : 7, changes: [] as { start: number; end: number; new: string }[], thinking: false, turns: [],
    steps: [{ id: 1, piece: 'p', concept: 'c', why: 'w', state: 'learning' }],
    making: checking ? { id: 7, step: 1, kind: 'reward', status: 'checking', tries: 0 } : null,
    to_check: checking ? [{ id: 7, tries: 0 }] : [],
    saves: checking ? [] : [{ id: 7, step: 1, kind: 'reward', summary: 's', idea, created: 0 }],
  }
  const json = (v: unknown) => ({ contentType: 'application/json', body: JSON.stringify(v) })
  await page.route('**/api/kid/state', (r) => r.fulfill(json({ kid: { nickname: 'R', paused: false }, course, projects: [{ id: 1, title: 'T', finished: false }] })))
  await page.route('**/api/events', (r) => r.fulfill({ contentType: 'text/event-stream', body: '' }))
  await page.route('**/api/kid/draft/*', (r) => r.fulfill(json({ code: '', length: 0 })))
  await page.route('**/api/kid/build/7', (r) => r.fulfill(json({ html })))
  await page.route('**/api/kid/tweak/7', async (r) => { course.changes = r.request().postDataJSON().changes; await r.fulfill(json({})) })
  await page.route('**/api/kid/checked/7', async (r) => { report(r.request().postDataJSON().errors); await r.fulfill(json({})) })
  await page.addInitScript(() => {
    if (window !== top) return
    localStorage.setItem('club:token', 'secret-token')
    localStorage.setItem('club:role', 'kid')
  })
  await page.goto('/')
  if (mode === 'play') await page.getByRole('button', { name: 'Show my project' }).click()
  return mode === 'test' ? errors : []
}
