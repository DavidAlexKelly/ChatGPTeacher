// A child makes a game: they join up blocks, and describe what they'd like more of.
import { expect, test, type Locator, type Page } from '@playwright/test'
import { PHONE, newKid, open, shot } from './helpers'

type Peek = { mode: string; vars: Record<string, unknown>; parts: { name: string; vars: Record<string, number>; x: number; y: number; height: number; speed: number; size: number }[] }
const peek = async (p: Page) => (await (await p.getByTitle('Your game').elementHandle())!.contentFrame())!.evaluate(() => (window as never as { makerPeek: () => unknown }).makerPeek()) as Promise<Peek>
const drawer = (p: Page, name: string) => p.locator('.blocklyToolboxCategory', { hasText: name })
const inDrawer = (p: Page, words: string) => p.locator('.blocklyFlyout .blocklyDraggable', { hasText: words }).first()
const onBoard = (p: Page, words: string) => p.locator('.blocklyWorkspace:not(.blocklyFlyout *) .blocklyBlockCanvas .blocklyDraggable', { hasText: words })
const board = (p: Page) => p.locator('.injectionDiv > .blocklySvg').boundingBox()

/** Drags by the block's top left corner, so it lands where the corner should be. */
async function drag(p: Page, block: Locator, x: number, y: number) {
  await expect(block).toBeVisible()
  const from = (await block.boundingBox())!
  await p.mouse.move(from.x + 9, from.y + 14)
  await p.mouse.down()
  await p.mouse.move(from.x + 30, from.y + 30, { steps: 3 })
  await p.mouse.move(x + 9, y + 14, { steps: 8 })
  // Gaps open up as a block comes near, so settle into place like a hand does.
  for (const n of [1, 0]) await p.mouse.move(x + 9 + n, y + 14, { steps: 2 })
  await p.mouse.up()
}
async function begin(p: Page) {
  await p.getByRole('button', { name: 'Make it my way' }).click()
  await p.getByLabel('How old are you?').fill('11')
  await p.getByText('Never', { exact: true }).click()
}

/** Takes a block out of a drawer and puts it inside another. */
async function put(p: Page, from: string, block: string, into: string) {
  await drawer(p, from).click()
  await expect(inDrawer(p, block)).toBeVisible()
  const to = (await onBoard(p, into).first().boundingBox())!
  await drag(p, inDrawer(p, block), to.x + 15, to.y + 58)
  await expect(onBoard(p, into).first()).toContainText(block)
}
const spare = (p: Page) => p.getByRole('button', { name: 'New blocks', exact: true })
async function describe(p: Page, text: string) {
  await p.getByLabel('What do you want to happen').fill(text)
  await p.getByRole('button', { name: 'Get the blocks' }).click()
}

test('from ready-made things to a game, one block at a time', async ({ browser, request }, { repeatEachIndex: n }) => {
  const kid = await open(browser, 'learner', `Cleo${n || ''}`, await newKid(request, `Cleo${n || ''}`))
  await shot(kid, 'm1-ways')
  await begin(kid)
  await shot(kid, 'm2-begin')
  await kid.getByRole('button', { name: /^Jumping game/ }).click()
  await expect(kid.getByText('Drag in a block from')).toBeVisible()
  await expect.poll(async () => (await peek(kid)).parts.length).toBe(8)
  await shot(kid, 'm3-editor')

  // Nothing happens until they say so.
  await kid.getByRole('button', { name: '▶ Play' }).click()
  await expect.poll(async () => (await peek(kid)).mode).toBe('playing')
  await kid.keyboard.press('w', { delay: 300 })
  expect((await peek(kid)).parts[0]).toMatchObject({ x: -8, speed: 0 })
  await kid.getByRole('button', { name: 'Stop' }).click()

  // A key, and something to do while it's held.
  const b = (await board(kid))!
  const x = b.x + b.width * 0.52
  await drawer(kid, 'When').click()
  await drag(kid, inDrawer(kid, 'while'), x, b.y + 60)
  await put(kid, 'Actions', 'walk', 'while')
  await shot(kid, 'm4-actions')

  // They describe something. Small blocks come back, and nothing on the board changes.
  await kid.getByRole('button', { name: '+ Describe a feature' }).first().click()
  await expect(kid.getByLabel('What do you want to happen')).toBeFocused()
  const before = await onBoard(kid, '').count()
  await describe(kid, 'When the slime jumps and lands, there is an explosion which causes damage')
  await expect(kid.getByText('Working out which blocks that needs')).toBeVisible()
  await expect(kid.getByText('How will your game know when to use them?')).toBeVisible()
  await expect(drawer(kid, 'New')).toBeVisible()
  await expect(inDrawer(kid, 'explosion at')).toBeVisible()
  // What they had already is there with it.
  await expect(inDrawer(kid, 'is on the ground')).toBeVisible()
  expect(await onBoard(kid, '').count()).toBe(before)
  await shot(kid, 'm5-new')

  // Touching, a block of the new ones, and one that keeps count.
  await drawer(kid, 'When').click()
  await drag(kid, inDrawer(kid, 'touches'), x, b.y + 210)
  const menu = kid.locator('.blocklyWorkspace:not(.blocklyFlyout *) .blocklyBlockCanvas .blocklyDropdownField')
  await menu.filter({ hasText: 'Platform' }).click()
  await kid.locator('.blocklyMenuItem', { hasText: 'Coin' }).click()
  await put(kid, 'New', 'explosion at', 'touches')
  await put(kid, 'Actions', 'health from', 'touches')
  await shot(kid, 'm5-joined')
  await kid.getByRole('button', { name: '▶ Play' }).click()
  await expect.poll(async () => (await peek(kid)).mode).toBe('playing')
  await expect(kid.frameLocator('[title="Your game"]').getByText('Hero’s health: 100')).toBeVisible()
  await kid.keyboard.down('w')
  await expect.poll(async () => (await peek(kid)).parts[0].x).toBeGreaterThan(-5)
  await expect(kid.locator('.running').first()).toBeVisible()
  await kid.keyboard.up('w')
  await shot(kid, 'm6-playing')
  await kid.getByRole('button', { name: 'Stop' }).click()

  // The same blocks as code, and what the game remembers.
  await kid.getByRole('button', { name: 'Show as code' }).click()
  await expect(kid.locator('.code pre')).toContainText('whenTouching(hero, coin, async () => {\n  takeHealthFrom(10, hero)\n  explosionAt(hero)')
  await expect(kid.locator('.code pre')).toContainText('function takeHealthFrom(amount, who) {\n  who.vars.health -= amount')
  await shot(kid, 'm7-code')
  await kid.getByRole('button', { name: 'Back to blocks' }).click()
  await kid.getByRole('button', { name: 'Variables', exact: true }).click()
  await kid.getByLabel('starts at').fill('30')
  await kid.getByLabel('starts at').press('Tab')
  await shot(kid, 'm7-variables')
  await expect.poll(async () => (await peek(kid)).parts[0].vars.health).toBe(30)
  await drawer(kid, 'Variables').click()
  await expect(inDrawer(kid, 'health of')).toBeVisible()
  await kid.keyboard.press('Escape')

  // One they don't want can go. One they use can't.
  await spare(kid).click()
  await expect(kid.getByRole('button', { name: 'Put away take … health from …' })).toHaveCount(0)
  await kid.getByRole('button', { name: 'Put away change score by …' }).click()
  await expect(kid.getByText('change score by …')).toHaveCount(0)

  // A block of their own, a save point, and it's all still there after a reload.
  await drawer(kid, 'My blocks').click()
  await kid.locator('.blocklyFlyoutButton', { hasText: 'Make a block' }).click()
  await kid.getByLabel('A new one').fill('celebrate')
  await kid.getByRole('button', { name: 'Done' }).click()
  await expect(inDrawer(kid, 'celebrate')).toBeVisible()
  await kid.getByRole('button', { name: 'Keep a save point' }).click()
  await expect(kid.getByRole('button', { name: 'Kept' })).toBeVisible()
  await kid.reload()
  await expect(onBoard(kid, 'while').first()).toContainText('walk')

  // Another coin, throwing one out, and going back.
  await kid.getByRole('button', { name: 'Coin', exact: true }).click()
  await expect(onBoard(kid, 'while').first()).toBeVisible()
  await kid.getByRole('button', { name: 'Add another' }).click()
  await expect.poll(async () => (await peek(kid)).parts.filter((p) => p.name === 'Coin').length).toBe(4)
  await kid.getByRole('button', { name: 'Throw out Coin' }).click()
  await kid.getByRole('button', { name: 'Throw it out' }).click()
  await expect(kid.getByRole('button', { name: 'Coin', exact: true })).toHaveCount(0)
  await expect(onBoard(kid, 'touches').first()).toContainText('(gone)')
  await kid.getByRole('button', { name: 'Save points', exact: true }).click()
  await kid.getByRole('button', { name: 'Go back to this' }).click()
  await kid.getByRole('button', { name: 'Go back', exact: true }).click()
  await expect(onBoard(kid, 'while').first()).toBeVisible()
})

test('from an idea of their own to things, hints and something new', async ({ browser, request }) => {
  const kid = await open(browser, 'learner', 'Dee', await newKid(request, 'Dee'))
  const mentor = await open(browser, 'mentor', 'mentor', 'demo-mentor')
  await begin(kid)
  await kid.getByLabel('My idea').fill('A jumping game with a fox')
  await kid.getByRole('button', { name: 'Make my things' }).click()
  await expect(kid.getByText('Working out which parts')).toBeVisible()

  // Choosing: one left out, one of their own.
  await expect(kid.getByRole('heading', { name: 'What do you want in it?' })).toBeVisible()
  await shot(kid, 'm8-choose')
  await kid.getByRole('button', { name: 'Leave out' }).nth(3).click()
  await kid.getByRole('button', { name: '+ Something else' }).click()
  await kid.getByLabel('Name').last().fill('Moon')
  await kid.getByLabel('What Moon looks like').fill('a sleepy moon')
  await kid.getByRole('button', { name: 'Make these 4' }).click()

  const tab = (name: string) => kid.getByRole('group', { name: 'Parts' }).getByRole('button', { name, exact: true })
  // They arrive one at a time, each tested in the background.
  await expect(kid.getByText('Hero being made')).toBeVisible()
  for (const name of ['Hero', 'Coin', 'Platform', 'Moon']) await expect(tab(name)).toBeVisible()
  await expect.poll(async () => (await peek(kid)).parts.map((p) => p.name).sort()).toEqual(['Coin', 'Coin', 'Coin', 'Hero', 'Moon', 'Platform', 'Platform', 'Platform'])
  // So do a few blocks, once there are things to try them on.
  await expect(kid.getByText('Here are a few blocks to start with')).toBeVisible()
  await shot(kid, 'm9-side')

  // Help: a nudge first, then an example. Never the answer.
  await kid.getByRole('button', { name: 'Help', exact: true }).click()
  const ask = async (text: string) => {
    await kid.getByLabel('Ask the helper').fill(text)
    await kid.getByRole('button', { name: 'Ask', exact: true }).click()
  }
  await ask('why does nothing happen?')
  await expect(kid.getByText('Nothing tells your game what to do yet')).toBeVisible()
  await drawer(kid, 'When').click()
  const b = (await board(kid))!
  await drag(kid, inDrawer(kid, 'when the game starts'), b.x + b.width * 0.58, b.y + 100)
  await put(kid, 'Actions', 'walk', 'when the game')
  await kid.getByRole('button', { name: 'Help', exact: true }).click()
  await ask('it still does nothing')
  await expect(kid.getByText('Look at which blocks glow')).toBeVisible()
  await ask('i dont get it')
  await expect(kid.locator('.helper pre')).toContainText('while SPACE is held')
  await shot(kid, 'm10-help')

  // Something new: a thing, and a way for one to change its looks.
  await kid.getByRole('button', { name: '+ Ask for a new thing' }).click()
  await ask('I want a banana')
  await expect(kid.getByText('Making: Banana')).toBeVisible()
  await expect(tab('Banana')).toBeVisible()
  await expect.poll(async () => (await peek(kid)).parts.map((p) => p.name)).toContain('Banana')
  await ask('can the hero whirl round?')
  await expect(kid.getByText('Hero can do something new')).toBeVisible()
  await tab('Hero').click()
  await expect(kid.getByText('It can also: whirl round by')).toBeVisible()
  await drawer(kid, 'Actions').click()
  await expect(inDrawer(kid, 'Hero: whirl round')).toBeAttached()
  await kid.keyboard.press('Escape')
  await expect(onBoard(kid, 'when the game starts').first()).toBeVisible()
  await kid.getByRole('button', { name: '▶ Play' }).click()
  await expect.poll(async () => (await peek(kid)).mode).toBe('playing')

  // The mentor sees all of it, and can play it.
  await expect(mentor.locator('button.kid', { hasText: 'Dee' })).toContainText('Jumping game')
  await mentor.locator('button.kid', { hasText: 'Dee' }).click()
  await expect(mentor.getByText('walk Hero right at speed 6')).toBeVisible()
  await expect(mentor.getByText(/a sleepy moon|A gold coin/).first()).toBeVisible()
  await mentor.getByRole('button', { name: 'Open it' }).click()
  await expect.poll(async () => (await peek(mentor)).parts.length).toBe(9)
  await mentor.getByRole('button', { name: '▶ Play' }).click()
  await expect.poll(async () => (await peek(mentor)).mode).toBe('playing')
  await shot(mentor, 'm11-mentor')
  await mentor.getByRole('button', { name: 'Conversation' }).click()
  await expect(mentor.getByText('I want a banana')).toBeVisible()
  await shot(mentor, 'm12-mentor-talk')

  // Lessons and this sit side by side.
  await kid.getByLabel('Project', { exact: true }).selectOption('new')
  await expect(kid.getByRole('button', { name: 'Teach me while we build' })).toBeVisible()
})

test('on a phone the blocks, the game and the help take turns', async ({ browser, request }) => {
  const kid = await open(browser, 'learner', 'Eli', await newKid(request, 'Eli'), PHONE)
  const fits = async () => expect(await kid.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
  await fits()
  await begin(kid)
  await fits()
  await kid.getByRole('button', { name: /^Cookie clicker/ }).click()
  await expect(kid.getByRole('button', { name: 'Cookie', exact: true })).toBeVisible()
  await fits()
  await shot(kid, 'p6-blocks')
  // A tap brings the block out, because there's no room to keep the drawer open.
  await drawer(kid, 'When').tap()
  await inDrawer(kid, 'is pressed').tap({ position: { x: 12, y: 26 } })
  await expect(onBoard(kid, 'is pressed').first()).toBeVisible()
  await kid.getByRole('button', { name: 'Game', exact: true }).tap()
  await expect(kid.getByTitle('Your game')).toBeVisible()
  await kid.getByRole('button', { name: '▶ Play' }).tap()
  await expect.poll(async () => (await peek(kid)).mode).toBe('playing')
  await fits()
  await shot(kid, 'p7-game')
  await kid.getByRole('button', { name: 'New blocks and help' }).tap()
  await kid.getByRole('button', { name: 'Ideas' }).tap()
  await kid.getByLabel(/Make the cookie squash/).check()
  await fits()
  await shot(kid, 'p8-ideas')
  const get = async (path: string) => (await kid.request.get(`/api/kid${path}`, { headers: { authorization: `Bearer ${await kid.evaluate(() => localStorage.getItem('club:token'))}` } })).json()
  const { make } = await get('/state')
  await expect.poll(async () => (await get(`/maker/play/${make.id}`)).play).toMatchObject({ done: [0], board: [expect.anything()] })
  await kid.reload()
  await kid.getByRole('button', { name: 'New blocks and help' }).tap()
  await kid.getByRole('button', { name: 'Ideas' }).tap()
  await expect(kid.getByLabel(/Make the cookie squash/)).toBeChecked()
})

test('a child makes variables, and works one out in steps', async ({ browser, request }) => {
  const kid = await open(browser, 'learner', 'Fay', await newKid(request, 'Fay'))
  await begin(kid)
  await kid.getByRole('button', { name: /^Jumping game/ }).click()
  await expect.poll(async () => (await peek(kid)).parts.length).toBe(8)
  const panel = kid.getByRole('region', { name: 'Variables' })
  const vars = async () => (await peek(kid)).vars

  // A plain one, from the drawer.
  await drawer(kid, 'Variables').click()
  await kid.locator('.blocklyFlyoutButton', { hasText: 'Make a variable' }).click()
  await expect(panel.getByLabel('Name')).toBeFocused()
  await panel.getByLabel('Starts at').fill('3')
  await panel.getByRole('button', { name: 'Done' }).click()
  await expect(panel.getByRole('alert')).toContainText('Give it a name')
  await panel.getByLabel('Name').fill('Level')
  await panel.getByRole('button', { name: 'Done' }).click()
  await expect(panel).toHaveCount(0)
  await expect.poll(vars).toMatchObject({ level: 3 })
  // Its blocks are there to pick up.
  await expect(inDrawer(kid, 'change')).toContainText('Level')
  const b = (await board(kid))!
  await drawer(kid, 'When').click()
  await drag(kid, inDrawer(kid, 'when the game starts'), b.x + b.width * 0.5, b.y + 60)
  await put(kid, 'Variables', 'change', 'when the game')

  // One that's worked out: how many coins, times the level.
  await kid.getByRole('button', { name: 'Variables', exact: true }).click()
  await kid.getByRole('button', { name: '+ Make a variable' }).click()
  await panel.getByLabel('Name').fill('Danger')
  await panel.getByRole('button', { name: /^Worked out/ }).click()
  await shot(kid, 'v1-steps-to-add')
  const add = async (name: string) => {
    if (!await panel.getByRole('group', { name: 'Steps to add' }).isVisible()) await panel.getByRole('button', { name: '+ Add a step' }).click()
    await panel.getByRole('group', { name: 'Steps to add' }).getByRole('button', { name, exact: true }).click()
  }
  await add('Count')
  await panel.getByLabel('Step 1, which thing').selectOption({ label: 'Coin' })
  await expect(panel.getByLabel('Step 1 gives')).toHaveText('= 3')
  // The next one starts with what the last one gave.
  await add('Multiply')
  await panel.getByLabel('Step 2, second gap: use something else').selectOption({ label: 'Level' })
  await expect(panel.getByLabel('Step 2 gives')).toHaveText('= 9')
  // It takes as many as they like.
  await panel.getByRole('button', { name: 'Step 2: add another' }).click()
  await panel.getByLabel('Step 2, third gap', { exact: true }).fill('5')
  await panel.getByLabel('Step 2, third gap', { exact: true }).press('Tab')
  await expect(panel.getByLabel('Step 2 gives')).toHaveText('= 45')
  await shot(kid, 'v4-more')
  await panel.getByRole('button', { name: 'Step 2: take the last one off' }).click()
  await expect(panel.getByLabel('Step 2 gives')).toHaveText('= 9')
  await add('Compare numbers')
  await panel.getByLabel('Step 3, how to compare').selectOption({ label: 'is more than' })
  await panel.getByLabel('Step 3, second gap', { exact: true }).fill('10')
  await panel.getByLabel('Step 3, second gap', { exact: true }).press('Tab')
  await expect(panel.getByLabel('Step 3 gives')).toHaveText('= no')
  // A check at the end isn't a number, and it says so.
  await panel.getByRole('button', { name: 'Done' }).click()
  await expect(panel.getByRole('alert')).toContainText('The last step gives yes or no')
  await add('If / else')
  await panel.getByLabel('Step 4, then', { exact: true }).fill('50')
  await panel.getByLabel('Step 4, then', { exact: true }).press('Tab')
  await panel.getByLabel('Step 4, or else: use something else').selectOption({ label: 'Step 2' })
  await expect(panel.getByLabel('Result')).toHaveText('9')
  await shot(kid, 'v2-steps')
  await panel.getByRole('button', { name: 'Done' }).click()
  await expect.poll(vars).toMatchObject({ danger: 9 })
  await expect(inDrawer(kid, 'Danger')).toBeVisible()
  await shot(kid, 'v3-drawer')
  await kid.keyboard.press('Escape')
  await kid.getByRole('button', { name: '▶ Play' }).click()
  await expect.poll(vars).toMatchObject({ level: 4, danger: 50 })
  await expect(kid.frameLocator('[title="Your game"]').getByText('Danger: 50')).toBeVisible()
  await kid.getByRole('button', { name: 'Stop' }).click()

  // One in use can't go. A new name shows on its blocks, and it can't go round in a circle.
  await kid.locator('.inside').getByRole('button', { name: 'Level', exact: true }).click()
  await expect(panel.getByText('Used in 1 block, Danger')).toBeVisible()
  await expect(panel.getByRole('button', { name: 'Delete it' })).toHaveCount(0)
  await panel.getByLabel('Name').fill('Stage')
  await panel.getByRole('button', { name: /^Worked out/ }).click()
  await add('Add')
  await expect(panel.getByLabel('Step 1, first gap: use something else').locator('option', { hasText: 'Danger' })).toHaveCount(0)
  await panel.getByRole('button', { name: 'Done' }).click()
  await expect(panel.getByRole('alert')).toContainText('A block changes this one')
  await panel.getByRole('button', { name: /^Set by blocks/ }).click()
  await panel.getByRole('button', { name: 'Done' }).click()
  await expect(onBoard(kid, 'when the game').first()).toContainText('Stage')

  // Text of their own, on one of each thing.
  await kid.getByRole('button', { name: '+ Make a variable' }).click()
  await panel.getByLabel('Name').fill('Mood')
  await panel.getByLabel('Holds').selectOption('Text')
  await panel.getByLabel('Belongs to').selectOption('Each Slime')
  await panel.getByLabel('Starts as').fill('grumpy')
  await panel.getByRole('button', { name: 'Done' }).click()
  await expect(kid.frameLocator('[title="Your game"]').getByText('Slime’s Mood: grumpy')).toBeVisible()
  await kid.getByRole('button', { name: 'Show as code' }).click()
  await expect(kid.locator('.code pre')).toContainText('game.level = 3')
  await expect(kid.locator('.code pre')).toContainText('game.level += 1')
  await expect(kid.locator('.code pre')).toContainText("function danger() {\n  const step1 = all('Coin').length\n  const step2 = step1 * game.level\n  const step3 = step2 > 10\n  return step3 ? 50 : step2")
  await kid.getByRole('button', { name: 'Back to blocks' }).click()

  // It's all still there after a reload, and what isn't used can go.
  await expect(kid.getByText('Saved', { exact: true })).toBeVisible()
  await kid.reload()
  await expect(onBoard(kid, 'when the game').first()).toContainText('Stage')
  await kid.getByRole('button', { name: 'Variables', exact: true }).click()
  await kid.getByRole('button', { name: 'Danger', exact: true }).click()
  await expect(panel.getByLabel('Result')).toHaveText('9')
  await panel.getByRole('button', { name: 'Delete it' }).click()
  await panel.getByRole('button', { name: 'Delete', exact: true }).click()
  await expect(kid.getByRole('button', { name: 'Danger', exact: true })).toHaveCount(0)
  await expect(kid.getByRole('button', { name: 'Slime’s Mood' })).toBeVisible()
})

test('the variables editor fits on a phone', async ({ browser, request }) => {
  const kid = await open(browser, 'learner', 'Gus', await newKid(request, 'Gus'), PHONE)
  await begin(kid)
  await kid.getByRole('button', { name: /^Cookie clicker/ }).click()
  await drawer(kid, 'Variables').tap()
  await kid.locator('.blocklyFlyoutButton', { hasText: 'Make a variable' }).tap()
  const panel = kid.getByRole('region', { name: 'Variables' })
  await panel.getByLabel('Name').fill('Power')
  await panel.getByRole('button', { name: /^Worked out/ }).tap()
  await panel.getByRole('button', { name: 'Keep between' }).tap()
  await expect(panel.getByLabel('Result')).toHaveText('0')
  await shot(kid, 'p9-variables')
  expect(await kid.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
  expect(await panel.evaluate((e) => [...e.querySelectorAll('.edit')].every((x) => x.scrollWidth <= x.clientWidth))).toBe(true)
  await panel.getByRole('button', { name: 'Done' }).tap()
  await expect(panel).toHaveCount(0)
})
