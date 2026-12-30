import { expect, type APIRequestContext, type Browser, type Page } from '@playwright/test'

const shots = process.env.SHOTS
export const shot = async (p: Page, name: string) => {
  if (shots) await p.screenshot({ path: `${shots}/${name}.png` })
}
export const BIG = { width: 1180, height: 820 }
export const PHONE = { width: 390, height: 780 }

/** A child of their own for each test, so tests can run side by side. */
export async function newKid(request: APIRequestContext, nickname: string) {
  const { token } = await (await request.post('/api/login/mentor', { data: { name: 'mentor', password: 'demo-mentor' } })).json()
  const made = await request.post('/api/mentor/kids', { data: { nickname }, headers: { authorization: `Bearer ${token}` } })
  expect(made.ok()).toBe(true)
  return (await made.json()).code as string
}
export async function open(browser: Browser, who: 'learner' | 'mentor', name: string, secret: string, size = BIG) {
  const page = await (await browser.newContext({ viewport: size, hasTouch: size === PHONE })).newPage()
  page.on('pageerror', (e) => { throw e })
  await page.goto('/')
  await page.getByRole('button', { name: `I'm a ${who}` }).click()
  await page.getByLabel(who === 'mentor' ? 'Name' : 'Nickname').fill(name)
  await page.getByLabel(who === 'mentor' ? 'Password' : 'Code from').fill(secret)
  await page.getByRole('button', { name: "Let's go" }).click()
  return page
}
