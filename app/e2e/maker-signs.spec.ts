// The signs in sums and comparisons mean what they say, from the menu a child
// picks them in to the game that works them out.
import { expect, test } from '@playwright/test'
import { newKid, open } from './helpers'

type Play = { board: object[]; variables: object[] }

test('sums and comparisons do what their menus say, one inside another, in old games too', async ({ browser, request }, { repeatEachIndex: n }) => {
  const kid = await open(browser, 'learner', `Sig${n || ''}`, await newKid(request, `Sig${n || ''}`))
  await kid.getByRole('button', { name: 'Make it my way' }).click()
  await kid.getByLabel('How old are you?').fill('11')
  await kid.getByText('Never', { exact: true }).click()
  await kid.getByRole('button', { name: /^Jumping game/ }).click()
  const vars = async () => (await (await kid.getByTitle('Your game').elementHandle())!.contentFrame())!.evaluate(() => (window as never as { makerPeek: () => { vars: Record<string, number> } }).makerPeek().vars)
  await expect(kid.getByText('Drag in a block from')).toBeVisible()

  // The menus themselves: what's shown is words, and what's kept is the sign.
  await kid.locator('.blocklyToolboxCategory', { hasText: 'If' }).click()
  await expect(kid.locator('.blocklyFlyout .blocklyDraggable', { hasText: 'is less than' }).first()).toBeVisible()

  // A board as the app saves it now, and as it did when it kept the words by mistake.
  const sum = (a: unknown, sign: string, b: unknown, id: string) => ({ id, op: 'sum', with: { a, sign, b } })
  const variable = (id: string) => ({ id, of: 'game', name: id, type: 'number', start: 0, show: true })
  const set = (id: string, to: unknown) => ({ id: `s${id}`, op: 'set', with: { var: `game.${id}`, to } })
  const when = (id: string, a: number, sign: string, b: number, then: object) => ({ id: `i${id}`, op: 'if', with: { test: { id: `c${id}`, op: 'compare', with: { a, sign, b } } }, sub: { do: [then] } })
  for (const [minus, times, over, more, less] of [['-', '*', '/', '>', '<'], ['−', '×', '÷', 'is more than', 'is less than']]) {
    await kid.route('**/api/kid/maker/play/*', async (route) => {
      const r = await route.fetch()
      const j = await r.json().catch(() => null) as { play?: Play } | null
      if (!j?.play) return route.fulfill({ response: r })
      j.play.variables = ['nested', 'other', 'shared', 'more', 'less'].map(variable)
      j.play.board = [{ x: 200, y: 60, blocks: [{ id: 'h', op: 'start', sub: { do: [
        set('nested', sum(sum(45, minus, 5, 'a'), times, 0.5, 'b')),
        set('other', sum(45, minus, sum(5, times, 0.5, 'c'), 'd')),
        set('shared', sum(9, over, 3, 'e')),
        when('m', 5, more, 2, set('more', 1)), when('l', 5, less, 2, set('less', 1)),
      ] } }] }]
      await route.fulfill({ response: r, json: j })
    })
    // Not a draft it kept for itself.
    await kid.addInitScript(() => { if (window === top) for (const k of Object.keys(localStorage)) if (!/^club:(token|role)$/.test(k)) localStorage.removeItem(k) })
    await kid.reload()
    await kid.getByRole('button', { name: '▶ Play' }).click()
    await expect.poll(vars).toMatchObject({ nested: 20, other: 42.5, shared: 3, more: 1, less: 0 })
    await kid.getByRole('button', { name: 'Stop' }).click()
    await expect(kid.locator('.blocklyWorkspace:not(.blocklyFlyout *) .blocklyBlockCanvas')).toContainText('×')
    await kid.getByRole('button', { name: 'Show as code' }).click()
    await expect(kid.getByText('(45 - 5) * 0.5')).toBeVisible()
    await kid.unroute('**/api/kid/maker/play/*')
  }
})
