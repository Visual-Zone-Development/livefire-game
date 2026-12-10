// Concept-art + announcer generator for ./concept. Usage:
//
// Run with NODE_USE_ENV_PROXY=1 in a cloud session so fetch uses the agent proxy. Needs an OpenAI key
// (OPENAI_API_KEY, or the proxy injecting one). It refuses to spend without --approve covering the estimate.
//   node concept/generate.mjs images [--dry] [--approve <$>] [--force] [ids...]
//   node concept/generate.mjs voice  [--dry] [--approve <$>] [--force]
import { readFileSync, writeFileSync, existsSync, mkdirSync, appendFileSync } from 'node:fs'
import { join } from 'node:path'

const DIR = import.meta.dirname
const LOG = join(import.meta.dirname, '.usage.log') // gitignored scratch: token usage per call
const args = process.argv.slice(2)
const mode = args.shift()
const dry = args.includes('--dry')
const force = args.includes('--force')
const ai = args.indexOf('--approve')
const approve = ai >= 0 ? Number(args[ai + 1]) : null
const names = args.filter((a, i) => !a.startsWith('--') && args[i - 1] !== '--approve')
// Medium quality, per the kit's price table ($0.05 per 1024²), scaled by area for landscape.
const PRICE = { '1024x1024': 0.05, '1536x1024': 0.075, '1024x1536': 0.075 }
// The agent proxy injects the real key for api.openai.com.
const H = { authorization: 'Bearer proxy-injected', 'content-type': 'application/json' }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

if (mode === 'images') {
  const cat = JSON.parse(readFileSync(join(DIR, 'prompts.json'), 'utf8'))
  const todo = cat.assets.filter((a) => (!names.length || names.includes(a.id)) && (force || !existsSync(join(DIR, `${a.id}.png`))))
  // An asset can name reference images in this folder ("ref": ["keyart.png"]): it is then made with the
  // edits endpoint, which reads them. Each reference adds about $0.02 of image input.
  const REF = 0.02
  const est = todo.reduce((s, a) => s + PRICE[a.size] + (a.ref?.length ?? 0) * REF, 0)
  console.log(`${todo.length} image(s), ${cat.model} ${cat.quality}: about $${est.toFixed(2)}`)
  // An asset can name its own art direction (cat.styles[a.style]) in place of the shared one.
  const promptFor = (a) => [a.prompt, ...a.use.map((c) => cat.clauses[c]), a.style ? cat.styles[a.style] : cat.style].join(' ')
  if (dry) {
    for (const a of todo) console.log(`\n• ${a.id} ${a.size}\n  ${promptFor(a)}`)
    process.exit(0)
  }
  if (approve == null || approve + 1e-9 < est) {
    console.error(`Not approved: needs --approve >= ${est.toFixed(2)}`)
    process.exit(2)
  }
  await Promise.all(
    todo.map(async (a, i) => {
      await sleep(i * 400)
      for (let attempt = 1; attempt <= 3; attempt++) {
        const auth = process.env.OPENAI_API_KEY ? { authorization: `Bearer ${process.env.OPENAI_API_KEY}` } : { authorization: H.authorization }
        let res
        if (a.ref?.length) {
          const form = new FormData()
          for (const [k, v] of Object.entries({ model: cat.model, prompt: promptFor(a), size: a.size, quality: cat.quality, output_format: 'png', n: '1' })) form.append(k, v)
          for (const f of a.ref) form.append('image[]', new Blob([readFileSync(join(DIR, f))], { type: 'image/png' }), f)
          res = await fetch('https://api.openai.com/v1/images/edits', { method: 'POST', headers: auth, body: form })
        } else {
          res = await fetch('https://api.openai.com/v1/images/generations', {
            method: 'POST',
            headers: { ...H, ...auth },
            body: JSON.stringify({ model: cat.model, prompt: promptFor(a), size: a.size, quality: cat.quality, output_format: 'png', n: 1 })
          })
        }
        if (!res.ok) {
          console.error(`✗ ${a.id} ${res.status} ${(await res.text()).slice(0, 300)}`)
          if (res.status < 500 && res.status !== 429) return
          await sleep(4000 * attempt)
          continue
        }
        const j = await res.json()
        writeFileSync(join(DIR, `${a.id}.png`), Buffer.from(j.data[0].b64_json, 'base64'))
        appendFileSync(LOG, JSON.stringify({ id: a.id, size: a.size, usage: j.usage, at: new Date().toISOString() }) + '\n')
        console.log(`✓ ${a.id}`, JSON.stringify(j.usage ?? {}))
        return
      }
    })
  )
} else if (mode === 'voice') {
  const cfg = JSON.parse(readFileSync(join(DIR, 'audio/announcer-lines.json'), 'utf8'))
  const out = join(DIR, 'audio/announcer')
  mkdirSync(out, { recursive: true })
  const todo = cfg.lines.filter((l) => force || !existsSync(join(out, `${l.id}.ogg`)))
  // Generous: instructions + text in, about 3 s of audio out per line (gpt-4o-mini-tts ≈ $0.015/min).
  const est = 0.01 + todo.length * (3 / 60) * 0.015
  console.log(`${todo.length} line(s), ${cfg.model}: about $${est.toFixed(2)}`)
  if (dry) process.exit(0)
  if (approve == null || approve + 1e-9 < est) {
    console.error(`Not approved: needs --approve >= ${est.toFixed(2)}`)
    process.exit(2)
  }
  for (const l of todo) {
    const res = await fetch('https://api.openai.com/v1/audio/speech', {
      method: 'POST',
      headers: { ...H, ...(process.env.OPENAI_API_KEY ? { authorization: `Bearer ${process.env.OPENAI_API_KEY}` } : {}) },
      body: JSON.stringify({ model: cfg.model, voice: cfg.voice, input: l.text, instructions: cfg.instructions, response_format: cfg.format })
    })
    if (!res.ok) {
      console.error(`✗ ${l.id} ${res.status} ${(await res.text()).slice(0, 200)}`)
      continue
    }
    writeFileSync(join(out, `${l.id}.ogg`), Buffer.from(await res.arrayBuffer()))
    console.log(`✓ ${l.id}`)
  }
}
