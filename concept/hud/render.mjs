// Renders every HUD state in index.html to a PNG next to it, at 1280×800 and device scale 2.
//   node concept/hud/render.mjs
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

// require() also finds a globally installed Playwright, which a bare ESM import doesn't.
const { chromium } = createRequire(import.meta.url)('playwright')
const HERE = import.meta.dirname
const STATES = ['combat', 'shieldbreak', 'lastalive', 'roundstart', 'spectating', 'roundwon']
const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 })
for (const s of STATES) {
  await page.goto(`${pathToFileURL(join(HERE, 'index.html')).href}?state=${s}`)
  await page.waitForSelector('body[data-ready="1"]')
  await page.waitForTimeout(150)
  await page.screenshot({ path: join(HERE, `hud-${s}.png`) })
  console.log(`✓ hud-${s}.png`)
}
await browser.close()
