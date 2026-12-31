// A child describes how a thing should look, and what level they'd like.
import { expect, test, type Page } from '@playwright/test'
import { PHONE, newKid, open, shot } from './helpers'

type Peek = { mode: string; parts: { name: string; x: number; y: number; height: number; colours: Record<string, string>; touch: number }[] }
const peek = async (p: Page) => (await (await p.getByTitle('Your game').elementHandle())!.contentFrame())!.evaluate(() => (window as never as { makerPeek: () => unknown }).makerPeek()) as Promise<Peek>
async function game(p: Page, kind: RegExp) {
  await p.getByRole('button', { name: 'Make it my way' }).click()
  await p.getByLabel('How old are you?').fill('11')
  await p.getByText('Never', { exact: true }).click()
  await p.getByRole('button', { name: kind }).click()
  await expect.poll(async () => (await peek(p)).parts.length).toBeGreaterThan(3)
}

test('a thing changes its look from words, and changes back', async ({ browser, request }) => {
  const kid = await open(browser, 'learner', 'Wren', await newKid(request, 'Wren'))
  await game(kid, /^Kart/)
  await kid.getByRole('group', { name: 'Parts' }).getByRole('button', { name: 'Kart' }).click()
  const colour = kid.locator('.colour input').first()
  const start = await colour.inputValue()
  // A colour they picked themselves doesn't hide the new look.
  await colour.fill('#123456')
  await colour.dispatchEvent('change')
  await kid.getByLabel('How should Kart change?').fill('Make it blue. Only its middle should touch things')
  await kid.getByRole('button', { name: 'Change it', exact: true }).click()
  await expect(kid.getByText('Changing it: Make it blue')).toBeVisible()
  const back = kid.getByRole('button', { name: 'Swap with how it looked before' })
  await expect(back).toBeVisible({ timeout: 20_000 })
  await expect(colour).toHaveValue('#3a86ff')
  await expect(kid.getByText('Changing it:')).toBeHidden()
  // In the game too, not only beside it.
  const kart = async () => { const p = (await peek(kid)).parts.find((p) => p.name === 'Kart'); return [p?.colours.body, p?.touch] }
  await expect.poll(kart).toEqual(['#3a86ff', 1])
  await kid.getByRole('button', { name: 'Show what it bumps into' }).click()
  await kid.waitForTimeout(500)
  await shot(kid, 'd1-look')
  await back.click()
  await expect(colour).toHaveValue('#123456')
  await expect.poll(kart).toEqual(['#123456', 0])
  await back.click()
  await expect(colour).toHaveValue('#3a86ff')
  expect(start).not.toBe('#3a86ff')
  await kid.getByRole('button', { name: 'Help', exact: true }).click()
  await expect(kid.getByText('I changed Kart')).toBeVisible()
})

test('a level is laid out from words, can be swapped back, and is still there after', async ({ browser, request }) => {
  const kid = await open(browser, 'learner', 'Lark', await newKid(request, 'Lark'))
  await game(kid, /^Jumping game/)
  const flat = (await peek(kid)).parts.map((p) => p.x)
  await kid.getByRole('button', { name: '+ Describe a level' }).click()
  const box = kid.getByLabel('What should your level be like?')
  await expect(box).toBeFocused()
  await box.fill('Hills, a lake with platforms, and some steps')
  await kid.getByRole('button', { name: 'Make the level' }).click()
  await expect(kid.getByText('Laying out your level')).toBeVisible()
  await expect(kid.getByText('A long run over hills')).toBeVisible({ timeout: 20_000 })
  await expect.poll(async () => (await peek(kid)).parts[0]?.x).toBe(-22)
  await kid.waitForTimeout(400)
  await shot(kid, 'd2-level')
  await kid.getByRole('button', { name: 'Swap with the one before' }).click()
  await expect.poll(async () => (await peek(kid)).parts.map((p) => p.x)).toEqual(flat)
  await kid.getByRole('button', { name: 'Swap with the one before' }).click()
  await expect.poll(async () => (await peek(kid)).parts[0]?.x).toBe(-22)
  await expect(kid.getByText('Saved', { exact: true })).toBeVisible()
  await kid.reload()
  await expect.poll(async () => (await peek(kid)).parts[0]?.x, { timeout: 15_000 }).toBe(-22)

  // One that's ready while they play waits until they stop.
  await kid.getByRole('button', { name: 'Level', exact: true }).click()
  await kid.getByLabel('What should change?').fill('Make it snowy')
  await kid.getByRole('button', { name: 'Make the level' }).click()
  await kid.getByRole('button', { name: '▶ Play' }).click()
  await expect(kid.getByText('It goes in when you stop playing')).toBeVisible({ timeout: 20_000 })
  expect((await peek(kid)).mode).toBe('playing')
  await shot(kid, 'd3-playing')
  await kid.getByRole('button', { name: 'Stop' }).click()
  await expect(kid.getByText('It goes in when you stop playing')).toBeHidden()

  // The land goes, and their own things stay.
  await kid.getByRole('button', { name: 'Clear the land' }).click()
  await kid.getByRole('button', { name: 'Clear it' }).click()
  await expect(kid.getByRole('button', { name: 'See all of it' })).toBeHidden()
  expect((await peek(kid)).parts[0]?.x).toBe(-22)
})

test('both fit on a phone', async ({ browser, request }) => {
  const kid = await open(browser, 'learner', 'Finch', await newKid(request, 'Finch'), PHONE)
  await game(kid, /^Jumping game/)
  await kid.getByRole('button', { name: '+ Describe a level' }).click()
  await kid.getByLabel('What should your level be like?').fill('Hills and a lake')
  await kid.getByRole('button', { name: 'Make the level' }).click()
  await expect(kid.getByText('A long run over hills')).toBeVisible({ timeout: 20_000 })
  await shot(kid, 'd4-phone')
  await kid.getByRole('button', { name: 'See all of it' }).click()
  await kid.waitForTimeout(400)
  await shot(kid, 'd5-phone')
  expect(await kid.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await expect(kid.getByTitle('Your game')).toBeVisible()
})
