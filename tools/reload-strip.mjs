// A gun's first-person reload held still at chosen points, one screenshot each: the strip a reload is
// judged on (.claude/skills/build-a-gun). Needs the dev server on its port (npx vite --port 5199).
//
//   node tools/reload-strip.mjs <out prefix> [gun] [points] [port]
//     points: reload fractions, comma-separated (default 0,0.17,0.26,0.36,0.45,0.56,0.7,0.76,0.82,0.92)
//   LIGHT_GLOVE=1 draws the gloves light grey, so the fingers read against a dark gun.
//
// Writes <out prefix>-<point>.png at 1280x800 on the Shooting Range, with the gold pickups hidden.
import { createRequire } from 'node:module'
import { execSync } from 'node:child_process'

async function playwright() {
  try {
    return await import('playwright')
  } catch {
    return createRequire(`${execSync('npm root -g').toString().trim()}/`)('playwright')
  }
}

const [out, gun = 'hammer', points = '0,0.17,0.26,0.36,0.45,0.56,0.7,0.76,0.82,0.92', port = '5199'] = process.argv.slice(2)
if (!out) {
  console.error('usage: node tools/reload-strip.mjs <out prefix> [gun] [points] [port]')
  process.exit(1)
}
const { chromium } = await playwright()
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
page.on('pageerror', (e) => console.log('pageerror', e.message))
await page.goto(`http://localhost:${port}/?debug`)
await page.waitForFunction(() => window.__game?.game?.match, null, { timeout: 120000 })
await page.evaluate(() => {
  window.__game.state.screen = 'playing'
  window.__game.game.match.startRange()
})
await page.waitForFunction(() => window.__game.me && window.__vm, null, { timeout: 120000 })
await page.evaluate((g) => window.__game.me.arsenal.take(g), gun)
await page.waitForTimeout(15000) // the software renderer is slow: let the gun load and settle
await page.evaluate((light) => {
  for (const m of window.__babylonScene.meshes) if (m.material?.name?.endsWith('-gold')) m.setEnabled(false)
  if (light) for (const m of window.__babylonScene.materials) if (m.name === 'glove') m.albedoColor?.set(0.6, 0.6, 0.6)
}, !!process.env.LIGHT_GLOVE)
for (const r of points.split(',').map(Number)) {
  await page.evaluate((r) => {
    window.__vm.freeze = { reload: r, ammo: 0 }
  }, r)
  await page.waitForTimeout(2500)
  await page.screenshot({ path: `${out}-${r.toFixed(3)}.png` })
}
console.log('moving parts found on the model:', await page.evaluate(() => Object.keys(window.__vm.parts)))
await browser.close()
