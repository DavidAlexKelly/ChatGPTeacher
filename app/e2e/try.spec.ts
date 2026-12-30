// Test-runs a folder of projects the AI wrote, as the app would before a child
// sees them: TRY=folder npm run e2e -- try. See crates/server/examples/kit_costs.rs.
import { expect, test } from '@playwright/test'
import { readFileSync, readdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fake } from './pretend'

const dir = process.env.TRY && resolve(process.env.TRY)
for (const f of dir ? readdirSync(dir).filter((f) => f.endsWith('.html')) : [])
  test(`it runs: ${f}`, async ({ page }) => {
    const html = readFileSync(join(dir!, f), 'utf8')
    expect(html.length).toBeGreaterThan(100)
    expect(await fake(page, html, 'test')).toEqual([])
    await fake(page, html, 'play')
    await page.waitForTimeout(1500)
    await page.locator('iframe').first().screenshot({ path: join(dir!, f.replace('.html', '.png')) })
  })
