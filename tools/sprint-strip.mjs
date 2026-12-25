// Your own sprint in first person, as a strip a critic can judge and a clip to feel the timing by:
// standing, walking, the lift into a sprint, a full stride held, and the drop out of it, for each gun.
// Needs the dev server on its port (npx vite --port 5199).
//
//   node tools/sprint-strip.mjs <out prefix> [guns] [port] [--clip] [--calm]
//     guns: comma-separated (default all six). --clip also writes <out prefix>-<gun>.mp4 (needs ffmpeg).
//     --calm turns Reduced shake on.
//
// Writes <out prefix>-<gun>.png, a labelled row a gun. Real keys (W, Shift) on the Shooting Range, on a
// fixed clock: every drawn frame is 1/30 s of game time however slow the software renderer is.
import { createRequire } from 'node:module'
import { execSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

async function playwright() {
  try {
    return await import('playwright')
  } catch {
    return createRequire(`${execSync('npm root -g').toString().trim()}/`)('playwright')
  }
}

const args = process.argv.slice(2)
const flag = (name) => args.includes(name) && !!args.splice(args.indexOf(name), 1)
const clip = flag('--clip'), calm = flag('--calm')
const [out, list = 'smg,sidearm,carbine,scattergun,longshot,hammer', port = '5199'] = args
if (!out) {
  console.error('usage: node tools/sprint-strip.mjs <out prefix> [guns] [port] [--clip] [--calm]')
  process.exit(1)
}
// Seconds into the run: walk from 0, sprint from 1, back to a walk at 3, stop at 3.5.
const KEYS = { 0: ['down', 'KeyW'], 30: ['down', 'ShiftLeft'], 90: ['up', 'ShiftLeft'], 105: ['up', 'KeyW'] }
const STILLS = { 0: 'stand', 22: 'walk', 27: 'walk', 33: 'sprint +0.1 s', 36: 'sprint +0.2 s', 41: 'sprint +0.37 s', 60: 'sprint', 63: 'sprint', 66: 'sprint', 69: 'sprint', 93: 'let go +0.1 s', 98: 'let go +0.27 s' }
const FRAMES = 121

const { chromium } = await playwright()
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
page.on('pageerror', (e) => console.log('pageerror', e.message))
await page.addInitScript(() => {
  // game time moves one frame per call to __tick, and stands still between them
  const clock = { t: 1000 }
  performance.now = () => clock.t * 1000
  Date.now = () => Math.round(clock.t * 1000)
  const raf = window.requestAnimationFrame.bind(window)
  window.__free = true
  let waiting = []
  window.requestAnimationFrame = (cb) => window.__free ? raf(() => { clock.t += 1 / 30; cb(clock.t * 1000) }) : waiting.push(cb)
  window.__tick = () => {
    clock.t += 1 / 30
    const now = waiting
    waiting = []
    for (const cb of now) cb(clock.t * 1000)
  }
})
await page.goto(`http://localhost:${port}/?debug`)
await page.waitForFunction(() => window.__game?.game?.match, null, { timeout: 180000 })
await page.evaluate((calm) => {
  window.__game.game.settings.data.reducedShake = calm
  window.__game.state.screen = 'playing'
  window.__game.game.match.startRange()
}, calm)
await page.waitForFunction(() => window.__game.me && window.__vm?.gun, null, { timeout: 180000 })
await page.waitForTimeout(8000) // let the models load

const sheet = await browser.newPage({ viewport: { width: 6 * 324, height: 400 } })
for (const gun of list.split(',')) {
  await page.evaluate((gun) => {
    window.__free = true
    const me = window.__game.me
    if (!me.arsenal.has(gun)) me.arsenal.take(gun)
    while (me.arsenal.current.code !== gun) me.arsenal.tick(0.5, { swap: true })
    me.body.place(-26, 0, 0, Math.PI / 2)
    me.steps = 0
  }, gun)
  await page.waitForTimeout(2500) // the swap
  await page.evaluate(() => (window.__free = false))
  await page.waitForTimeout(200)
  const cells = [], dir = clip && mkdtempSync(join(tmpdir(), 'sprint-'))
  for (let i = 0; i < FRAMES; i++) {
    if (KEYS[i]) await page.keyboard[KEYS[i][0]](KEYS[i][1])
    await page.evaluate(() => window.__tick())
    if (!STILLS[i] && !clip) continue
    const png = await page.screenshot()
    if (STILLS[i]) cells.push(`<figure><img src="data:image/png;base64,${png.toString('base64')}"><figcaption>${gun}: ${STILLS[i]}</figcaption></figure>`)
    if (clip) writeFileSync(join(dir, `${String(i).padStart(4, '0')}.png`), png)
  }
  await sheet.setContent(`<style>body{margin:0;background:#111;display:grid;grid-template-columns:repeat(6,320px);gap:4px;font:13px sans-serif;color:#ddd}
figure{margin:0}img{width:320px;height:200px;display:block}figcaption{padding:2px 4px}</style>${cells.join('')}`)
  await sheet.screenshot({ path: `${out}-${gun}.png`, fullPage: true })
  if (clip) {
    execSync(`ffmpeg -y -loglevel error -framerate 30 -i "${join(dir, '%04d.png')}" -c:v libx264 -pix_fmt yuv420p -crf 20 "${out}-${gun}.mp4"`)
    rmSync(dir, { recursive: true })
  }
  console.log(`${out}-${gun}.png`)
}
await browser.close()
