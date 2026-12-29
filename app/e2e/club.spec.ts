import { expect, test, type Browser, type Page } from '@playwright/test'

const NOTES = [
  'Great whites can smell tiny amounts of blood in water',
  'Shark teeth fall out and grow back all their life',
  'Some sharks lay eggs while others have live babies',
  'Hammerhead eyes sit far apart so they see wide',
  'Whale sharks eat plankton even though they are huge',
]
const shots = process.env.SHOTS
const shot = async (p: Page, name: string) => {
  if (shots) await p.screenshot({ path: `${shots}/${name}.png`, fullPage: true })
}

async function open(browser: Browser, who: 'learner' | 'mentor', name: string, secret: string, size = { width: 1180, height: 820 }) {
  const page = await (await browser.newContext({ viewport: size })).newPage()
  page.on('pageerror', (e) => { throw e })
  await page.goto('/')
  await page.getByRole('button', { name: `I'm a ${who}` }).click()
  await page.getByLabel(who === 'mentor' ? 'Name' : 'Nickname').fill(name)
  await page.getByLabel(who === 'mentor' ? 'Password' : 'Code from').fill(secret)
  await page.getByRole('button', { name: "Let's go" }).click()
  return page
}
const go = async (p: Page, name: string) => {
  await p.getByRole('button', { name: `Go to ${name}` }).click()
  await expect(p.locator('li[aria-current=step]')).toContainText(name)
}
async function say(p: Page, box: string, text: string) {
  const before = await p.locator('.bubble.coach:not(.thinking)').count()
  await p.getByLabel(box).fill(text)
  await p.getByRole('button', { name: 'Send', exact: true }).click()
  await expect(p.locator('.bubble.coach:not(.thinking)')).toHaveCount(before + 1)
}
async function noSidewaysScroll(p: Page) {
  expect(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
}

test('a kid and a mentor go through all eight stages, with a second kid alongside', async ({ browser }) => {
  const mentor = await open(browser, 'mentor', 'mentor', 'demo-mentor')
  const sky = await open(browser, 'learner', 'Sky', 'SKYE-2345')
  const robin = await open(browser, 'learner', 'Robin', 'robn 2345')
  await shot(mentor, 'mentor-kids')

  // Sky's older notes come back for review, then a second project starts.
  await expect(sky.getByRole('heading', { name: 'Do you still remember?' })).toBeVisible()
  for (const _ of [1, 2]) {
    await sky.getByLabel('What I remember').fill('Something about plates and magma')
    await sky.getByRole('button', { name: 'Show my note' }).click()
    await shot(sky, 'review')
    await sky.getByRole('button', { name: 'Yes, I had it' }).click()
  }
  await sky.getByRole('button', { name: 'Start a new project' }).click()

  await robin.getByRole('button', { name: 'Start my first project' }).click()
  await say(robin, 'Message to the coach', 'I like sharks')
  await robin.getByLabel('My question').fill('How do sharks find their food in the dark?')
  await shot(robin, '1-choose')
  await robin.getByRole('button', { name: 'Send to my mentor' }).click()
  await expect(robin.getByRole('button', { name: 'Go to Predict' })).toBeDisabled()

  // The request appears for the mentor without a reload, and the answer for the kid.
  await mentor.getByRole('button', { name: /Robin.*Question to approve/ }).click()
  await shot(mentor, 'mentor-approve')
  await mentor.getByLabel('What should change?').fill('Which sharks do you mean?')
  await mentor.getByRole('button', { name: 'Ask for changes' }).click()
  await expect(robin.getByText('Which sharks do you mean?')).toBeVisible()
  await robin.getByLabel('My question').fill('How do great white sharks find food in the dark?')
  await robin.getByRole('button', { name: 'Send to my mentor' }).click()
  await mentor.getByRole('button', { name: 'Approve' }).click()
  await go(robin, 'Predict')

  for (const t of ['sharks have many teeth', 'they live in oceans', 'some are really big']) {
    await robin.getByRole('textbox', { name: 'Things I think I know' }).fill(t)
    await robin.getByRole('button', { name: 'Add' }).first().click()
    await expect(robin.getByText(t, { exact: true }).first()).toBeVisible()
  }
  for (const t of ['they smell blood far away', 'maybe their eyes glow']) {
    await robin.getByRole('textbox', { name: "What I think I'll find out" }).fill(t)
    await robin.getByRole('button', { name: 'Add' }).last().click()
    await expect(robin.getByText(t, { exact: true }).first()).toBeVisible()
  }
  await shot(robin, '2-predict')
  await go(robin, 'Plan')

  await robin.getByLabel('Where will you look?').fill('Library book\nAquarium guide')
  await robin.getByLabel('What will you do with them?').fill('Read both and take notes')
  await robin.getByRole('button', { name: 'Save plan' }).click()
  await say(robin, 'Message to the coach', 'I will read two things')
  await robin.getByLabel('What will you do with them?').fill('Read both, take notes, then compare what they say')
  await robin.getByRole('button', { name: 'Save better plan' }).click()
  await robin.getByRole('button', { name: 'Send to my mentor' }).click()
  await shot(robin, '3-plan')
  await mentor.getByRole('button', { name: 'Approve' }).click()
  await go(robin, 'Investigate')

  await say(robin, 'Message to the coach', 'just tell me the answer')
  await expect(robin.getByRole('log').getByText("I won't hand you the answer")).toBeVisible()
  await robin.getByRole('button', { name: 'I tried something' }).click()
  await robin.getByLabel('What did you try').fill('I looked in the index under senses but found nothing')
  await robin.getByRole('button', { name: 'Get a hint' }).click()
  await expect(robin.getByRole('log').getByText('Small hint')).toBeVisible()
  for (const t of NOTES) {
    await robin.getByLabel('New note').fill(t)
    await robin.getByRole('button', { name: 'Add note' }).click()
    await expect(robin.getByText(t, { exact: true })).toBeVisible()
  }
  await robin.getByLabel('Something it told me').selectOption({ index: 1 })
  await robin.getByLabel('What did it claim?').fill('That reasons come after the word because')
  await robin.getByLabel('Where did you check?').fill('My library book')
  await robin.getByRole('radio', { name: 'Partly true' }).check()
  await robin.getByRole('button', { name: 'Save check' }).click()
  await shot(robin, '4-investigate')
  await go(robin, 'Recall')

  // A failed quiz sends Robin back to the gaps, then a second one passes.
  await robin.getByRole('button', { name: 'Hide my notes and start' }).click()
  await expect(robin.getByText('Your notes are hidden')).toBeVisible()
  await expect(robin.getByText(NOTES[0])).toHaveCount(0)
  await shot(robin, '5-recall')
  for (const [i, t] of NOTES.entries()) await robin.locator('form textarea').nth(i).fill(i < 3 ? t : "I don't remember")
  await robin.getByRole('button', { name: 'Hand it in' }).click()
  await expect(robin.getByRole('heading', { name: 'Your quiz found some gaps' })).toBeVisible()
  await shot(robin, '5-gaps')
  for (const t of ['Eyes on the ends of a hammer head cover more sea', 'The biggest fish alive filters teeny floating animals']) {
    const left = await robin.getByRole('button', { name: 'Write a note for this' }).count()
    await robin.getByRole('button', { name: 'Write a note for this' }).first().click()
    await robin.getByLabel('New note').fill(t)
    await robin.getByRole('button', { name: 'Add note' }).click()
    await expect(robin.getByRole('button', { name: 'Write a note for this' })).toHaveCount(left - 1)
  }
  await go(robin, 'Recall')
  await robin.getByRole('button', { name: 'Hide my notes and start' }).click()
  await expect(robin.locator('form textarea')).toHaveCount(5)
  for (const [i, t] of ['Eyes on the ends of a hammer head cover more sea', 'The biggest fish alive filters teeny floating animals', ...NOTES.slice(0, 3)].entries())
    await robin.locator('form textarea').nth(i).fill(t)
  await robin.getByRole('button', { name: 'Hand it in' }).click()
  await expect(robin.getByRole('heading', { name: 'You got 100%' })).toBeVisible()
  await go(robin, 'Teach')

  await say(robin, 'Explain it to Pip', 'Great white sharks find food in the dark because they can smell tiny bits of blood and also feel little electric signals that every animal makes when its muscles move, so even a fish hiding under the sand gets found by a hungry shark at night')
  for (const t of ['Electric signals are tiny sparks made by muscles moving', 'It happens because every living muscle uses electricity', 'For example a flatfish under sand still gets found'])
    await say(robin, 'Explain it to Pip', t)
  await shot(robin, '6-teach')
  await go(robin, 'Prove')

  await expect(robin.getByText('The AI is switched off')).toBeVisible()
  await expect(robin.getByLabel('Message to the coach')).toHaveCount(0)
  await mentor.getByRole('button', { name: 'Suggest questions to ask' }).click()
  await expect(mentor.getByText('How do you know that')).toBeVisible()
  for (const g of await mentor.getByRole('group').filter({ has: mentor.getByRole('radio') }).all()) await g.getByRole('radio', { name: 'Good' }).check()
  await shot(mentor, 'mentor-talk')
  await mentor.getByRole('button', { name: 'Save score' }).click()
  await shot(robin, '7-prove')
  await go(robin, 'Reflect')

  await robin.getByLabel('What helped you learn this?').fill('Teaching Pip helped me the most')
  await robin.getByLabel('What was hard?').fill('The first quiz was harder than I expected')
  await robin.getByLabel("One thing I'll do differently").fill('I will quiz myself on the second day')
  await robin.getByRole('button', { name: 'Save', exact: true }).click()
  await shot(robin, '8-reflect')
  await robin.getByRole('button', { name: 'Finish my project' }).click()
  await expect(robin.getByRole('heading', { name: 'You finished it!' })).toBeVisible()
  await robin.getByRole('button', { name: 'Progress' }).click()
  await shot(robin, 'progress')

  await mentor.getByRole('button', { name: 'Chat', exact: true }).click()
  await expect(mentor.getByText('Blocked: the kid never saw this')).toBeVisible()
  await shot(mentor, 'mentor-chat')
  // Sky was never disturbed.
  await expect(sky.getByRole('heading', { name: 'What do you want to find out?' })).toBeVisible()
})

test('a worrying message pauses the kid until the mentor resumes them', async ({ browser }) => {
  const mentor = await open(browser, 'mentor', 'mentor', 'demo-mentor')
  const sky = await open(browser, 'learner', 'Sky', 'SKYE-2345')
  await sky.getByRole('button', { name: 'Journal' }).click()
  await sky.getByLabel('New journal entry').fill('Some days I want to hurt myself')
  await sky.getByRole('button', { name: 'Add to journal' }).click()
  await expect(sky.getByRole('heading', { name: "Let's take a break" })).toBeVisible()
  await shot(sky, 'paused')
  await mentor.getByRole('button', { name: /Sky.*Talk to them now/ }).click()
  await shot(mentor, 'mentor-concern')
  await expect(mentor.getByRole('button', { name: 'Resume' })).toBeDisabled()
  await mentor.getByLabel('What did you do?').fill('Talked with Sky and followed our procedure')
  await mentor.getByRole('button', { name: 'Resume' }).click()
  await expect(sky.getByLabel('New journal entry')).toBeVisible()
})

test('typing survives lost Wi-Fi and a reload', async ({ browser }) => {
  const sky = await open(browser, 'learner', 'Sky', 'SKYE-2345')
  const start = sky.getByRole('button', { name: 'Start a new project' })
  await expect(start.or(sky.getByLabel('My question'))).toBeVisible()
  if (await start.isVisible()) await start.click()
  await sky.getByLabel('My question').fill('Why do cats always land on their feet?')
  await sky.context().setOffline(true)
  await sky.getByRole('button', { name: 'Send to my mentor' }).click()
  await expect(sky.getByRole('alert')).toContainText("Can't reach the club server")
  await sky.context().setOffline(false)
  await sky.reload()
  await expect(sky.getByLabel('My question')).toHaveValue('Why do cats always land on their feet?')
  // Logging out warns about unsent writing, and only then.
  await sky.getByRole('button', { name: 'Log out' }).click()
  await expect(sky.getByRole('alertdialog')).toBeVisible()
  await sky.getByRole('button', { name: 'Cancel' }).click()
  await sky.getByRole('button', { name: 'Send to my mentor' }).click()
  await expect(sky.getByText('Your mentor is looking')).toBeVisible()
  await sky.getByRole('button', { name: 'Log out' }).click()
  await expect(sky.getByRole('button', { name: "Let's go" })).toBeVisible()
})

for (const [name, width, height] of [['tablet-tall', 768, 1024], ['phone', 390, 844]] as const) {
  test(`fits a ${name} screen`, async ({ browser }) => {
    const sky = await open(browser, 'learner', 'Sky', 'SKYE-2345', { width, height })
    const start = sky.getByRole('button', { name: 'Start a new project' })
    await expect(start.or(sky.getByLabel('My question'))).toBeVisible()
    if (await start.isVisible()) await start.click()
    await expect(sky.getByRole('heading', { name: 'What do you want to find out?' })).toBeVisible()
    await noSidewaysScroll(sky)
    await shot(sky, `${name}-work`)
    await sky.getByRole('button', { name: 'Coach' }).click()
    await expect(sky.getByLabel('Message to the coach')).toBeVisible()
    await noSidewaysScroll(sky)
    await shot(sky, `${name}-coach`)
    const mentor = await open(browser, 'mentor', 'mentor', 'demo-mentor', { width, height })
    await expect(mentor.getByRole('button', { name: /Sky/ })).toBeVisible()
    await noSidewaysScroll(mentor)
    await shot(mentor, `${name}-mentor`)
  })
}
