// Turn an equirectangular .hdr into Babylon's prefiltered .env (reflections and image-based light).
//
//   node tools/make_env.mjs <in.hdr> <out.env> [cube size, default 256]
//
// Serves tools/env/ with Vite, opens it in headless Chromium (Playwright), and lets Babylon's
// EnvironmentTextureTools do the prefiltering, so the result matches what the game expects.
import { createServer } from 'vite'
import { createRequire } from 'node:module'
import { readFileSync, writeFileSync, copyFileSync, mkdirSync } from 'node:fs'
import { resolve, dirname, basename } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const [input, output, size = '256'] = process.argv.slice(2)
if (!input || !output) throw new Error('usage: node tools/make_env.mjs <in.hdr> <out.env> [size]')
const { chromium } = createRequire(import.meta.url)('playwright')

const pub = resolve(here, 'env/public')
mkdirSync(pub, { recursive: true })
copyFileSync(input, resolve(pub, basename(input)))
const server = await createServer({ root: resolve(here, 'env'), server: { port: 4391, strictPort: true }, logLevel: 'error' })
await server.listen()
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
try {
  const page = await browser.newPage()
  page.on('console', (m) => m.type() === 'error' && console.error(m.text()))
  await page.goto('http://localhost:4391/')
  await page.waitForFunction(() => window.makeEnv, null, { timeout: 60000 })
  const b64 = await page.evaluate(([u, s]) => window.makeEnv(u, s), [`/${basename(input)}`, Number(size)])
  writeFileSync(output, Buffer.from(b64, 'base64'))
  console.log('wrote', output, `${(readFileSync(output).length / 1024).toFixed(0)} KB`)
} finally {
  await browser.close()
  await server.close()
}
