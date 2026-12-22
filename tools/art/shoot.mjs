// Renders the library art's scenes from the game itself (tools/art/action.json): posed soldiers with
// their guns and muzzle flashes on a map, at any size and at full quality even on a software renderer.
//   1. npx vite --port 5173                      (in the repo)
//   2. node tools/art/shoot.mjs tools/art/action.json   (needs playwright; writes hero-raw.png, cover-raw.png and banner-raw.png to the current folder)
//      tools/art/menu.json is the home screen's picture: npx vite must be running, then
//      ffmpeg -i menu-atrium.png -quality 82 assets/textures/menu-atrium.webp
//   3. serve tools/art/ and open compose.html: it adds the title and the dark bands (see its header)
// A shot: { name, w, h, map, cam, target, fov, near, people: [{ team, code, at, yaw, clip, hold (0..1 through
// the clip), aim }], js2 (effects, run just before the frame: w = the world, mine = the rigs, tip(i) = a muzzle) }.
// "fp": a gun code also draws your own arms holding it ("stretch" scales them for a narrow fov; 1 = as in play).
// "mask": true also writes <name>-key.png, the soldiers alone on green, for cut-outs.
import { chromium } from 'playwright'
import fs from 'node:fs'
const shots = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'))
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const p = await b.newPage({ viewport: { width: 1280, height: 800 } })
p.on('pageerror', (e) => console.log('ERR', e.message))
await p.goto('http://localhost:5173/?debug')
await p.waitForFunction(() => window.__world)
await p.evaluate(() => window.__world.start()) // the home screen loads no 3D by itself
await p.waitForFunction(() => window.__world.models, null, { timeout: 180000 })
await p.evaluate(async () => {
  const w = window.__world
  w.look.forcedLight = false
  w.look.frame = () => {}
  w.look.setQuality('low'); w.look.setQuality('high')
  window.__real = w.render.bind(w)
  w.render = () => {}
  w.setMode('backdrop')
  w.setMode = () => {} // the game's own loop would put it back to idle
  w.models.allowGuns()
  w.eye.fovMode = 0 // a shot's fov is the vertical one
  w.scene.activeCamera = w.eye
  window.__mine = []
})
for (const s of shots) {
  const url = await p.evaluate(async (s) => {
    const w = window.__world
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
    for (const m of window.__mine) m.dispose()
    window.__mine = []
    if (s.map && w.currentMap() !== s.map) { w.map.show(s.map); await sleep(4000) }
    w.eye.position.set(...s.cam)
    w.eye.setTarget(new w.eye.position.constructor(...s.target))
    w.eye.fov = s.fov
    w.eye.minZ = s.near ?? 0.1 // further out keeps a far wall's panels from flickering through each other
    for (const q of s.people ?? []) {
      const m = w.models.soldier(q.team)
      m.setGun(q.code ?? 'smg')
      m.play(q.clip ?? 'idle', { speed: q.speed ?? 1 })
      m.root.position.set(...q.at)
      m.root.rotation.set(0, q.yaw, 0)
      w.look.blob(m.root)
      m.q = q
      window.__mine.push(m)
    }
    const step = (dt) => {
      for (const m of window.__mine) {
        if (m.q.act !== null) m.action(m.q.act ?? 'fire', m.q.code ?? 'smg')
        if (m.q.aim != null) m.setAim(m.q.aim)
        if (!m.q.frames || m.n < m.q.frames || m.n == null) { m.update(dt); m.n = (m.n ?? 0) + 1 }
      }
      window.__real(dt)
    }
    w.engine.setSize(160, 100)
    for (let i = 0; i < (s.settle ?? 40); i++) { step(1 / 30); if (i % 10 === 0) await sleep(0) }
    for (const m of window.__mine) if (m.q.hold != null) { const g = m.clips[m.q.clip]; g.pause(); g.goToFrame(g.from + (g.to - g.from) * m.q.hold) }
    for (let i = 0; i < 6; i++) step(1 / 30)
    await sleep(s.wait ?? 1500)
    w.gun.show(!!s.fp)
    if (s.fp) {
      const hold = () => w.gun.set(s.fp, { dt: 1 / 60, team: 'red', stretch: s.stretch ?? 1, ammo: 31, reload: -1, nade: -1, melee: -1, clamber: -1, ground: true, zoom: 0, speed: 0, stepPhase: 0, vx: 0, vy: 0, vz: 0, yaw: 0 })
      hold(); await sleep(3000) // the gun's model loads
      for (let i = 0; i < 40; i++) { hold(); if (i % 8 === 0) step(1 / 60) }
    }
    const LEN = { smg: 0.62, sidearm: 0.3, carbine: 0.86, scattergun: 0.82, longshot: 1.3 }
    window.__tip = (i, far = 0) => { const m = window.__mine[i], g = m.gun; g.computeWorldMatrix(true); const p = g.getAbsolutePosition(), f = g.forward, L = LEN[m.q.code] / 2 + 0.05 + far; return [p.x + f.x * L, p.y + f.y * L, p.z + f.z * L] }
    w.engine.setSize(s.w, s.h)
    if (s.js) new Function('w', 'mine', s.js)(w, window.__mine)
    for (let i = 0; i < (s.fxsteps ?? 0); i++) step(s.fxdt ?? 0.02)
    if (s.js2) new Function('w', 'mine', 'tip', s.js2)(w, window.__mine, window.__tip)
    step(s.fxdt2 ?? 0.0001); await sleep(50); step(0.0001)
    const out = [w.canvas.toDataURL('image/png')]
    if (s.mask) {
      const hidden = []
      for (const m of w.scene.meshes) {
        if (!m.isEnabled() || !m.isVisible) continue
        if (window.__mine.some((q) => m.isDescendantOf(q.root)) && !/blob/i.test(m.name)) continue
        hidden.push(m); m.isVisible = false
      }
      const cc = w.scene.clearColor.clone(), fm = w.scene.fogMode
      w.scene.clearColor.set(0, 1, 0, 1); w.scene.fogMode = 0
      w.look.setQuality('low'); w.engine.setSize(s.w, s.h)
      step(0.0001); await sleep(50); step(0.0001)
      out.push(w.canvas.toDataURL('image/png'))
      w.look.setQuality('high'); w.engine.setSize(s.w, s.h)
      w.scene.clearColor.copyFrom(cc); w.scene.fogMode = fm
      for (const m of hidden) m.isVisible = true
    }
    return out
  }, s)
  fs.writeFileSync(`${s.name}.png`, Buffer.from(url[0].split(',')[1], 'base64'))
  if (url[1]) fs.writeFileSync(`${s.name}-key.png`, Buffer.from(url[1].split(',')[1], 'base64'))
  console.log('wrote', s.name)
}
await b.close()
