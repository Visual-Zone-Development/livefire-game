// How other soldiers move, as a contact sheet a critic can judge: a Range dummy idling, turning on the
// spot by 45, 90 and 180 degrees, a dummy running to and fro past you (starts and turnarounds), the
// same dummy stopping dead mid-run (the braking step), one crouch-walking backwards, and a teammate bot at a practice round's start.
// Needs the dev server on its port (npx vite --port 5199).
//
//   node tools/motion-strip.mjs <out.png> [port] [--only idle,turn,runner,stop,crouch,bot]
//
// The page runs on a fixed clock: every drawn frame is 1/30 s of game time however slow the software
// renderer is, so a 0.3 s step shows as nine frames, not one. The clock stops while a frame is taken.
import { createRequire } from 'node:module'
import { execSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

async function playwright() {
  try {
    return await import('playwright')
  } catch {
    return createRequire(`${execSync('npm root -g').toString().trim()}/`)('playwright')
  }
}

const args = process.argv.slice(2)
const only = args.includes('--only') ? args.splice(args.indexOf('--only'), 2)[1].split(',') : null
const scene = (name) => !only || only.includes(name)
const [out, port = '5199'] = args
if (!out) {
  console.error('usage: node tools/motion-strip.mjs <out.png> [port] [--only idle,turn,runner,stop,crouch,bot]')
  process.exit(1)
}
const FRAME = 1 / 30
const RUN = 6 // metres the pacing dummy runs either side of its post (about 4 m/s through the middle)
const { chromium } = await playwright()
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
page.on('pageerror', (e) => console.log('pageerror', e.message))
await page.addInitScript((frame) => {
  // a fixed clock: game time moves one frame per drawn frame, and stands still while paused
  const clock = { t: 1000, paused: false, last: -1 }
  window.__clock = clock
  performance.now = () => clock.t * 1000
  Date.now = () => Math.round(clock.t * 1000)
  const raf = window.requestAnimationFrame.bind(window)
  window.requestAnimationFrame = (cb) =>
    raf((real) => {
      if (real !== clock.last) {
        clock.last = real
        if (!clock.paused) clock.t += frame
      }
      cb(clock.t * 1000)
    })
}, FRAME)
await page.goto(`http://localhost:${port}/?debug`)
await page.waitForFunction(() => window.__game?.game?.match, null, { timeout: 180000 })
await page.evaluate(() => {
  window.__game.state.screen = 'playing'
  window.__game.game.match.startRange()
})
await page.waitForFunction(() => window.__game.me && window.__vm, null, { timeout: 180000 })
await page.evaluate(() => window.__vm.arms(false))
await page.waitForTimeout(15000) // let the models load

/** Game seconds from now. */
const after = async (secs) => {
  const until = await page.evaluate((s) => window.__clock.t + s, secs)
  await page.waitForFunction((u) => window.__clock.t >= u, until, { timeout: 600000, polling: 50 })
}
const shots = [] // { label, png }
const CROP = { x: 400, y: 150, width: 480, height: 560 }
async function shoot(label, follow = 0) {
  await page.evaluate((follow) => {
    window.__clock.paused = true
    const g = window.__game, d = window.__d, me = g.me.body
    // your own gun and arms (render group 1) and the HUD out of the picture
    for (const m of window.__babylonScene.meshes) if (m.renderingGroupId === 1) m.isVisible = false
    document.getElementById('game').style.visibility = 'hidden'
    // follow: that far behind it and a little to its right, where it faces
    if (follow) {
      const back = d.body.yaw + Math.PI + 0.35
      me.place(d.body.x + Math.sin(back) * follow, d.body.y, d.body.z + Math.cos(back) * follow, me.yaw)
    }
    // face it wherever it is
    me.yaw = Math.atan2(d.body.x - me.x, d.body.z - me.z)
  }, follow)
  await page.waitForTimeout(200)
  shots.push({ label, png: await page.screenshot({ clip: CROP }) })
  await page.evaluate(() => {
    document.getElementById('game').style.visibility = ''
    window.__clock.paused = false
  })
}

/** Stand 3.4 m from a dummy, a little to one side, looking at it. */
async function watch(pick) {
  return page.evaluate(({ pick, run }) => {
    const g = window.__game
    const all = [...g.game.match.sim.players.values()].filter((s) => s.dummy)
    const d = pick === 'walk' ? all.find((s) => s.post.walk) : all.find((s) => !s.post.walk && Math.abs(s.body.x + 12) < 1) || all.find((s) => !s.post.walk)
    window.__d = d
    if (pick === 'walk') d.post.walk = run // pace at a run: TUNING.range.walkRate × RUN m/s at the middle
    const side = pick === 'walk' ? -7 : 3.4 // the runner from its other side: a pillar hides it from this one
    const px = d.body.x - side, pz = d.post.z - (pick === 'walk' ? 0 : 0.8)
    g.me.body.place(px, d.body.y, pz, Math.atan2(d.post.x - px, d.post.z - pz))
    g.me.body.pitch = -0.1
    return { x: d.body.x, z: d.body.z, yaw: d.body.yaw }
  }, { pick, run: RUN })
}
const turnDummy = (deg) => page.evaluate((r) => (window.__d.body.yaw += r), (deg * Math.PI) / 180)

await watch('still')
await after(1)
for (let i = 0; scene('idle') && i < 6; i++) {
  await shoot(`idle ${(i * 1.5).toFixed(1)} s`)
  await after(1.5)
}
for (const deg of scene('turn') ? [45, 90, 180] : []) {
  await after(1.5) // settled
  await turnDummy(deg)
  let at = 0
  for (const t of [0.1, 0.2, 0.3, 0.45, 0.7, 1.2]) {
    await after(t - at)
    at = t
    await shoot(`turn ${deg}° +${t.toFixed(2)} s`)
  }
}
if (scene('runner') || scene('stop')) {
  await watch('walk')
  await after(1)
}
for (let i = 0; scene('runner') && i < 6; i++) { // past 2.4 s a wall hides it
  await shoot(`runner ${(i * 0.4).toFixed(1)} s`)
  await after(0.4)
}
if (scene('stop')) {
  // closer, beside the middle of its run; it stops dead there at full speed
  await page.evaluate(() => {
    const g = window.__game, d = window.__d
    const px = d.body.x - 4.5, pz = d.post.z - 1.5
    g.me.body.place(px, d.body.y, pz, Math.atan2(d.post.x - px, d.post.z - pz))
  })
  await page.waitForFunction(() => {
    const d = window.__d
    if (Math.abs(d.body.z - d.post.z) > 0.12) return false
    d.post.walk = 0
    return true
  }, null, { timeout: 600000, polling: 'raf' })
  let at = 0
  for (const t of [0.05, 0.12, 0.2, 0.3, 0.45, 0.8]) {
    await after(t - at)
    at = t
    await shoot(`stop +${t.toFixed(2)} s`)
  }
}
if (scene('crouch')) {
  // crouched, facing along its line and backing away from where it faces, at the crouch speed
  await watch('walk')
  await page.evaluate(() => {
    const g = window.__game, d = window.__d, z = d.post.z
    d.post.walk = 0
    d.body.yaw = 0
    let at = 3.2, last = window.__clock.t
    const back = () => {
      at -= 3.2 * (window.__clock.t - last)
      last = window.__clock.t
      Object.assign(d.body, { z: z + at, crouch: true })
      if (at > -3.5) requestAnimationFrame(back)
    }
    back()
    const px = d.body.x - 4.5
    g.me.body.place(px, d.body.y, z, Math.PI / 2)
  })
  await after(0.6)
  for (let i = 0; i < 6; i++) {
    await shoot(`crouch back ${(i * 0.1).toFixed(1)} s`)
    await after(0.1)
  }
}
if (scene('bot')) {
  // a practice round's start: follow a teammate bot from 4.5 m as it sets off
  await page.evaluate(() => window.__game.game.match.startPractice({ map: 'atrium', size: 4, skill: 'normal' }))
  await page.waitForFunction(() => window.__game.me && window.__game.game.match.sim, null, { timeout: 180000 })
  await page.waitForTimeout(8000) // models
  await page.evaluate(() => {
    const g = window.__game
    const all = [...g.game.match.sim.players.values()]
    const mine = all.find((s) => !s.bot)?.team
    window.__d = all.find((s) => s.bot && s.team === mine)
  })
  await after(3.5) // the countdown
  for (let i = 0; i < 6; i++) {
    await shoot(`bot ${(i * 0.5).toFixed(1)} s`, 4.5)
    await after(0.5)
  }
}
await browser.close()

// the sheet: six to a row, each frame labelled
const cells = shots
  .map((s) => `<figure><img src="data:image/png;base64,${s.png.toString('base64')}"><figcaption>${s.label}</figcaption></figure>`)
  .join('')
const sheet = await chromium.launch()
const sp = await sheet.newPage({ viewport: { width: 6 * 244, height: 400 } })
await sp.setContent(`<style>body{margin:0;background:#111;display:grid;grid-template-columns:repeat(6,240px);gap:4px;font:13px sans-serif;color:#ddd}
figure{margin:0}img{width:240px;height:280px;display:block}figcaption{padding:2px 4px}</style>${cells}`)
await sp.screenshot({ path: out, fullPage: true })
await sheet.close()
console.log(`${shots.length} frames → ${out}`, readFileSync(out).length, 'bytes')
