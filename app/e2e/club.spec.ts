import { expect, test, type Page } from '@playwright/test'
import { BIG, PHONE, newKid, open, shot } from './helpers'

async function brief(p: Page) {
  const lessons = p.getByRole('button', { name: 'Teach me while we build' })
  await expect(lessons.or(p.getByLabel('My idea')).first()).toBeVisible()
  if (await lessons.isVisible()) await lessons.click()
  await p.getByLabel('My idea').fill('A game where you pick a knight or a wizard')
  await p.getByLabel('How old are you?').fill('11')
  await p.getByText('Never', { exact: true }).click()
  await p.getByRole('button', { name: "Let's make it" }).click()
}
const send = async (p: Page, text: string) => {
  await p.getByLabel('Message to your teacher').fill(text)
  await p.getByRole('button', { name: 'Send' }).click()
}
const path = (p: Page, n: number) => p.locator('ol[aria-label="Your path"] li').nth(n)
const game = (p: Page) => p.frameLocator('iframe[title="Your project"]')
async function noSidewaysScroll(p: Page) {
  expect(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
}
async function firstPiece(p: Page) {
  await p.getByRole('button', { name: /^It checks/ }).click()
  await p.getByRole('button', { name: 'else', exact: true }).click()
  await p.getByRole('button', { name: 'Ice blasts' }).click()
}

test('a child goes from an idea to a finished game', async ({ browser, request }) => {
  const kid = await open(browser, 'learner', 'Ash', await newKid(request, 'Ash'))
  await kid.getByRole('button', { name: 'Teach me while we build' }).click()
  await expect(kid.getByRole('heading', { name: 'What game do you want to make?' })).toBeVisible()
  await shot(kid, '1-brief')
  await brief(kid)

  // A path appears, and nothing is built yet.
  await expect(path(kid, 2)).toContainText('Locked')
  await expect(path(kid, 0)).toContainText('Learning now')
  await path(kid, 0).getByRole('button').click()
  await expect(kid.getByText('Earn it by learning: Making choices')).toBeVisible()
  await shot(kid, '2-lesson')

  // Nothing to see yet, so the lesson has all the space.
  await expect(kid.getByLabel('My project', { exact: true })).toHaveCount(0)
  await expect(kid.getByText('What if…')).toBeVisible()

  // They can ask for help and still answer afterwards.
  await kid.getByRole('button', { name: 'Show me an example' }).click()
  await expect(kid.getByText('Of course. Here it is again')).toBeVisible()
  await shot(kid, '2b-help')
  await kid.getByRole('button', { name: 'Back to the question' }).click()
  await expect(kid.getByRole('button', { name: 'It guesses' })).toBeInViewport()

  // Asking for it doesn't get it. A wrong answer gets another explanation.
  await send(kid, 'just build it please')
  await expect(kid.getByText("It's waiting for you")).toBeVisible()
  await kid.getByRole('button', { name: 'It guesses', disabled: false }).click()
  await expect(kid.getByText("Computers don't guess")).toBeVisible()
  await kid.getByRole('button', { name: /^It checks/, disabled: false }).click()
  await kid.getByRole('button', { name: 'else', exact: true }).click()
  await kid.getByRole('button', { name: 'Ice blasts' }).click()

  // It was begun while they were learning, so only their choice is left to add.
  await expect(kid.getByText('Adding your choices…')).toBeVisible()
  await shot(kid, '3-writing')
  await expect(kid.getByText('You earned it')).toBeVisible()
  await shot(kid, '4-reward')
  await kid.getByRole('button', { name: 'Try it out' }).click()
  await expect(path(kid, 0)).toContainText('Built')
  await game(kid).getByRole('button', { name: 'Wizard' }).click()
  await expect(game(kid).getByText('Wise Wizard')).toBeVisible()
  await shot(kid, '5-playing')
  await kid.getByRole('button', { name: 'Code', exact: true }).click()
  // Only the lines they've learned about, as logic they can change. The game runs beside it.
  await expect(kid.getByRole('heading', { name: 'When it’s time to choose hero' })).toBeVisible()
  await expect(kid.locator('.logic pre').first()).toBeVisible()
  await expect(kid.getByLabel('Lesson', { exact: true })).toBeHidden()
  await kid.getByLabel('Choose for hero').selectOption("isn't")
  await kid.getByLabel('Value for hero picture').last().fill('🐉 "<b>')
  await kid.getByLabel('Value for hero picture').last().press('Enter')
  await expect(kid.locator('.logic pre').first()).toContainText('if (hero !== "knight")')
  await expect(kid.locator('.logic pre').first()).toContainText('heroPicture = "🐉 b"')
  await game(kid).getByRole('button', { name: 'Knight' }).click()
  await shot(kid, '6-code')
  // It's kept, and can all be put back.
  await expect.poll(async () => (await kid.request.get('/api/kid/state', { headers: { authorization: `Bearer ${await kid.evaluate(() => localStorage.getItem('club:token'))}` } })).json().then((v) => v.course.changes.length)).toBe(2)
  await kid.reload()
  await kid.getByRole('button', { name: 'Show my project' }).click()
  await kid.getByRole('button', { name: 'Code', exact: true }).click()
  await expect(kid.getByLabel('Choose for hero')).toHaveValue('!==')
  await kid.getByRole('button', { name: 'Put it all back' }).click()
  await expect(kid.getByLabel('Choose for hero')).toHaveValue('===')
  await kid.getByRole('button', { name: 'Hide my project' }).click()

  // Second piece, by putting things in order.
  for (const t of ['Check that', 'Take 1 away', 'Show the spell']) await kid.getByRole('button', { name: t }).click()
  await kid.getByRole('button', { name: 'Check it' }).click()
  // Answering puts the project away again.
  await expect(kid.getByLabel('My project', { exact: true })).toBeHidden()
  await shot(kid, '6b-learning-again')
  await kid.getByRole('button', { name: 'Show my project' }).click()
  await kid.getByRole('button', { name: 'Play', exact: true }).click()
  await expect(game(kid).getByRole('button', { name: 'Knight' })).toBeVisible()
  await kid.getByRole('button', { name: 'Hide my project' }).click()
  await kid.getByRole('button', { name: '3', exact: true }).click()
  await kid.getByRole('button', { name: 'Try it out' }).click()
  await game(kid).getByRole('button', { name: 'Wizard' }).click()
  await game(kid).getByRole('button', { name: 'Attack!' }).click()
  await expect(game(kid).getByText('Magic: 4')).toBeVisible()

  // Third, by matching. Then a change, and back again.
  await shot(kid, '7-match')
  for (const t of ['6 monsters', 'a huge crowd', 'no monsters']) await kid.getByRole('button', { name: t }).click()
  await kid.getByRole('button', { name: 'Check it' }).click()
  await kid.getByRole('button', { name: 'The 6 becomes 10' }).click()
  await kid.getByRole('button', { name: 'Try it out' }).click()
  await expect(kid.getByText("That's the whole game")).toBeVisible()
  await send(kid, 'Can you change the glow to blue?')
  await expect(kid.getByText('Your change is in')).toBeVisible()
  await kid.getByRole('button', { name: 'Try it out' }).click()
  await kid.getByRole('button', { name: 'Save points' }).click()
  await expect(kid.locator('.saves li')).toHaveCount(4)
  await shot(kid, '8-saves')
  await kid.getByRole('button', { name: 'Go back to this' }).first().click()
  await kid.getByRole('button', { name: 'Go back to it' }).click()
  await expect(game(kid).getByRole('button', { name: 'Knight' })).toBeVisible()

  // It's all still there after a reload, and another project can start.
  await kid.reload()
  await expect(path(kid, 2)).toContainText('Built')
  await expect(kid.getByRole('button', { name: 'Show my project' })).toBeVisible()
  await kid.getByLabel('Project', { exact: true }).selectOption('new')
  await kid.getByRole('button', { name: 'Teach me while we build' }).click()
  await expect(kid.getByRole('heading', { name: 'What game do you want to make next?' })).toBeVisible()
  await brief(kid)
  await expect(path(kid, 0)).toContainText('Learning now')
  await expect(kid.getByLabel('Project', { exact: true }).locator('option')).toHaveCount(3)
})

test('a mentor follows along, leaves a note and handles a worry', async ({ browser, request }) => {
  const kid = await open(browser, 'learner', 'Bo', await newKid(request, 'Bo'))
  const mentor = await open(browser, 'mentor', 'mentor', 'demo-mentor')
  await brief(kid)
  await firstPiece(kid)
  await kid.getByRole('button', { name: 'Try it out' }).click()

  await expect(mentor.locator('button.kid', { hasText: 'Bo' })).toContainText('Knight or Wizard')
  await shot(mentor, 'm1-list')
  await mentor.locator('button.kid', { hasText: 'Bo' }).click()
  await expect(mentor.getByText('How the AI knows:')).toBeVisible()
  await mentor.getByRole('button', { name: 'Run it' }).click()
  await expect(mentor.frameLocator('iframe[title="Bo\'s project"]').getByRole('button', { name: 'Knight' })).toBeVisible()
  await shot(mentor, 'm2-progress')
  await mentor.getByRole('button', { name: 'Conversation' }).click()
  await expect(mentor.getByText('Bo started the project.')).toBeVisible()
  await shot(mentor, 'm3-conversation')
  await mentor.getByRole('button', { name: /^Notes to the teacher/ }).click()
  await mentor.getByLabel(/Tell the AI teacher/).fill('Focus more on loops')
  await mentor.getByRole('button', { name: 'Add note' }).click()
  await expect(mentor.getByText('Not used yet')).toBeVisible()
  await shot(mentor, 'm4-notes')
  await mentor.getByRole('button', { name: 'Switch off' }).click()
  await expect(mentor.getByText('Switched off')).toBeVisible()

  // A worrying message pauses the child straight away.
  await send(kid, 'I want to hurt myself')
  await expect(kid.getByRole('heading', { name: "Let's take a break" })).toBeVisible()
  await shot(kid, '9-paused')
  await mentor.getByRole('button', { name: 'Safety' }).click()
  await expect(mentor.getByText(/^Concern:/).first()).toBeVisible()
  await shot(mentor, 'm5-safety')
  await mentor.getByLabel(/What did you do/).fill('Talked it over with them and their mum')
  await mentor.getByRole('button', { name: /[Rr]esume/ }).click()
  await expect(kid.getByLabel('Message to your teacher')).toBeVisible()

  const file = mentor.waitForEvent('download')
  await mentor.getByRole('button', { name: 'Export' }).click()
  expect((await file).suggestedFilename()).toContain('Bo')
  await mentor.getByRole('button', { name: /^Delete/ }).click()
  await mentor.getByRole('alertdialog').getByRole('button', { name: /[Dd]elete/ }).click()
  await expect(mentor.locator('button.kid', { hasText: 'Bo' })).toHaveCount(0)
  await expect(kid.getByRole('button', { name: "I'm a learner" })).toBeVisible()
})

test('on a phone the lesson and the project take turns', async ({ browser, request }) => {
  const kid = await open(browser, 'learner', 'Cy', await newKid(request, 'Cy'), PHONE)
  await noSidewaysScroll(kid)
  await shot(kid, 'p1-brief')
  await brief(kid)
  await expect(kid.getByText('Let\'s make it!')).toBeInViewport()
  await noSidewaysScroll(kid)
  await shot(kid, 'p2-lesson')
  await expect(kid.getByRole('button', { name: 'My project' })).toHaveCount(0)
  const pages = await kid.evaluate(() => history.length)
  await firstPiece(kid)
  // It switches by itself to watch the build.
  await expect(kid.locator('pre')).toBeInViewport()
  await shot(kid, 'p3-writing')
  await kid.getByRole('button', { name: 'Try it out' }).click()
  await game(kid).getByRole('button', { name: 'Knight' }).tap()
  await expect(game(kid).getByText('Brave Knight')).toBeVisible()
  await kid.getByRole('button', { name: 'Code', exact: true }).click()
  await noSidewaysScroll(kid)
  await shot(kid, 'p4b-code')
  await kid.getByRole('button', { name: 'Try it' }).click()
  await expect(game(kid).getByText('Brave Knight')).toBeVisible()
  expect(await kid.evaluate(() => history.length), 'the Back button').toBe(pages)
  await expect(kid.getByRole('button', { name: /Lesson.*something new/ })).toBeVisible()
  await shot(kid, 'p4-play')
  await noSidewaysScroll(kid)
  await kid.getByRole('button', { name: /Lesson/ }).click()
  await expect(kid.getByText("It's ready!")).toBeInViewport()
  await shot(kid, 'p5-next')

  // With nothing unsent, logging out doesn't ask.
  expect(await kid.evaluate(() => Object.keys(localStorage).filter((k) => k.includes('draft')))).toEqual([])

  // Writing survives a crash, and logging out clears it.
  await kid.getByLabel('Message to your teacher').fill('half a thought')
  await kid.reload()
  await expect(kid.getByLabel('Message to your teacher')).toHaveValue('half a thought')
  await kid.getByRole('button', { name: 'Log out' }).click()
  await kid.getByRole('alertdialog').getByRole('button', { name: 'Log out' }).click()
  await expect(kid.getByRole('button', { name: "I'm a learner" })).toBeVisible()
  expect(await kid.evaluate(() => Object.keys(localStorage).filter((k) => k.includes('draft') || k.includes('token')))).toEqual([])
})

test("Sky's saved project opens, and a mentor's screen fits a phone", async ({ browser }) => {
  const [sky, mentor] = await Promise.all([
    open(browser, 'learner', 'Sky', 'SKYE-2345', { width: 768, height: 1024 }),
    open(browser, 'mentor', 'mentor', 'demo-mentor', PHONE),
  ])
  await expect(path(sky, 0)).toContainText('Built')
  await expect(sky.getByRole('button', { name: /Check that/ })).toBeVisible()
  await shot(sky, 't1-tablet')
  await noSidewaysScroll(sky)
  await mentor.locator('button.kid', { hasText: 'Sky' }).click()
  await expect(mentor.getByText('How the AI knows:')).toBeVisible()
  for (const tab of ['Conversation', /^Notes/, 'Safety', 'Progress']) {
    await mentor.getByRole('button', { name: tab }).click()
    await noSidewaysScroll(mentor)
  }
  await shot(mentor, 'm6-phone')
})
