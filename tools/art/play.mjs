// Takes the store page's screenshots (art/screenshots/) by playing real matches against bots with a
// scripted controller, switching to High graphics for each picture. npx vite --port 5173 must be running:
//   node tools/art/play.mjs breakout bastion elimination  Breakout on Bastion   (saves caps/breakout-0.png…)
//   node tools/art/play.mjs tdm atrium tdm                Team Deathmatch on Atrium
//   node tools/art/play.mjs range x range 45 3            the Shooting range
//   node tools/art/play.mjs setup atrium tdm              Match setup
// It takes each kill of yours (holding its popup still) and any fight in view; add 'kills' last for the kills alone.
// Each run is a different match: pick the best and copy them over art/screenshots/.
import { chromium } from 'playwright'
import fs from 'node:fs'
const [,, tag, map, mode, secs = '80', max = '9'] = process.argv
const out = import.meta.dirname + '/caps/'
fs.mkdirSync(out, { recursive: true })
const b = await chromium.launch({ args: ['--use-angle=swiftshader','--enable-unsafe-swiftshader','--autoplay-policy=no-user-gesture-required','--ignore-gpu-blocklist'] })
const p = await b.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1.5 }); p.on('pageerror', e => console.log('ERR', e.message))
await p.addInitScript(() => {
  window.__quiet = true
  const pad = { id: 'Xbox 360 Controller (XInput STANDARD GAMEPAD)', index: 0, connected: true, mapping: 'standard', timestamp: 0, axes: [0,0,0,0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })) }
  window.__pad = pad; navigator.getGamepads = () => { pad.timestamp = performance.now(); return [pad] }
  window.__btn = (i, on) => { pad.buttons[i] = { pressed: on, touched: on, value: on ? 1 : 0 } }
})
await p.goto('http://localhost:5173/?debug'); await p.waitForFunction(() => window.__game?.state?.screen === 'title', null, { timeout: 60000 })
await p.evaluate(() => { __world.look.forcedLight = false })
const tap = async (i, w = 450) => { await p.evaluate((i) => __btn(i, true), i); await p.waitForTimeout(220); await p.evaluate((i) => __btn(i, false), i); await p.waitForTimeout(w) }
const at = (s) => p.waitForFunction((s) => __game.state.screen === s, s, { timeout: 90000 })
if (mode === 'range') { await tap(13); await tap(13); await tap(0) }
else {
  await tap(13); await tap(0); await at('setup')
  const pick = async (id, want) => { for (let i = 0; i < 12 && await p.evaluate(() => __game.game.menus.setup.menu.selected.id) !== id; i++) await tap(13, 250)
    for (let i = 0; i < 8 && await p.evaluate(([id]) => String(__game.game.menus.setup.choice()[id]), [id]) !== want; i++) await tap(15, 500) }
  await pick('mode', mode); await pick('map', map)
  console.log(tag, JSON.stringify(await p.evaluate(() => __game.game.menus.setup.choice())))
  await p.waitForFunction(() => __world.models && __world.currentMap(), null, { timeout: 60000 }); await p.waitForTimeout(4000)
  if (tag === 'setup') { await p.screenshot({ path: out + 'setup.png' }); await b.close(); process.exit() }
  for (let i = 0; i < 12 && await p.evaluate(() => __game.game.menus.setup.menu.selected.id) !== 'start'; i++) await tap(12, 250)
  await tap(0)
}
await at('playing'); await p.waitForTimeout(3000)
await p.evaluate(() => { __world.look.forcedLight = true
  const g = __game.game, pl = g.player; let stuck = 0, turn = 0, lastP = [0,0]
  const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a))
  window.__best = null
  // a kill's popup stays half way through its time until its picture is taken
  const F = g.feedback, tick = F.tick.bind(F), award = F.award.bind(F)
  F.award = (a) => { award(a); window.__popup = 1 }
  F.tick = (dt, snd) => { tick(dt, snd); if (window.__popup && F.elimination) F.elimination.t = Math.max(0.7, F.elimination.t) }
  const loop = () => { requestAnimationFrame(loop); if (window.__hold || __game.state.screen !== 'playing') return
    const b = pl.body, e = b.eye(), m = g.match.map; let best = null
    const ex = Array.isArray(e) ? e : [e.x, e.y, e.z]
    for (const t of pl.enemies()) { const q = t.pos ?? t; const x = q.x ?? q[0], y = q.y ?? q[1], z = q.z ?? q[2]; const d = Math.hypot(x - ex[0], z - ex[2]); const o = { d, yaw: Math.atan2(x - ex[0], z - ex[2]), pitch: Math.atan2(y + 1.15 - ex[1], d) }
      const dir = [Math.sin(o.yaw) * Math.cos(o.pitch), Math.sin(o.pitch), Math.cos(o.yaw) * Math.cos(o.pitch)]
      let hit = Infinity; try { const r = m.raycast?.(ex, dir, d) ?? m.ray?.(ex, dir, d); hit = typeof r === 'number' ? r : r?.t ?? r?.dist ?? Infinity } catch (err) { window.__err = String(err) }
      o.see = hit > d - 0.6; if (!best || (o.see - best.see || best.d - o.d) > 0) best = o }
    const moved = Math.hypot(b.x - lastP[0], b.z - lastP[1]); lastP = [b.x, b.z]; stuck = moved < 0.02 ? stuck + 1 : 0
    if (stuck > 12) { turn = 25; window.__side = Math.random() < 0.5 ? 1 : -1; stuck = 0; __btn(0, true) } else __btn(0, false)
    if (!best) { __btn(7, false); return }
    const dy = wrap(best.yaw - b.yaw); b.yaw += dy * 0.25; b.pitch += ((best.see ? best.pitch : 0) - b.pitch) * 0.3
    __pad.axes[1] = best.see && best.d < 9 ? 0.1 : -1; __pad.axes[0] = turn-- > 0 ? window.__side : best.see ? 0.5 * Math.sin(performance.now() / 900) : 0
    __btn(7, best.see && Math.abs(dy) < 0.12 && best.d < 40); window.__best = { ...best, dy } }
  requestAnimationFrame(loop) })
const kills = process.argv[7] === 'kills' // only the kills
const end = Date.now() + +secs * 1000; let n = 0, tries = 0
while (Date.now() < end && n < +max) {
  await p.waitForTimeout(350)
  const s = await p.evaluate(() => ({ b: __best, al: !!__game.game.match.mine?.al, ph: __game.game.match.view?.m?.ph, sc: __game.state.screen, kill: !!window.__popup && !!__game.game.feedback.elimination, err: window.__err, fire: __pad.buttons[7].pressed })); tries++
  if (s.kill && s.al && s.ph === 'live') {
    await p.evaluate(() => { __world.look.forcedLight = false })
    await p.waitForFunction(() => __world.look.tier === 'high'); await p.waitForTimeout(700)
    if (await p.evaluate(() => !!__game.game.match.mine?.al)) await p.screenshot({ path: `${out}${tag}-kill-${n++}.png` })
    await p.evaluate(() => { window.__popup = 0; __world.look.forcedLight = true }); continue
  }
  if (kills || s.sc !== 'playing' || !s.al || !s.b?.see || s.b.d > 24 || Math.abs(s.b.dy) > 0.25) { if (tries % 40 === 0) console.log(tag, JSON.stringify(s)); continue }
  await p.evaluate(() => { __world.look.forcedLight = false }); await p.waitForFunction(() => __world.look.tier === 'high'); await p.waitForTimeout(900)
  await p.screenshot({ path: `${out}${tag}-${n++}.png` }); await p.evaluate(() => { __world.look.forcedLight = true }); await p.waitForTimeout(2200)
}
console.log(tag, 'shots', n, 'polls', tries); await b.close()
