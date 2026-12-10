// Livefire's 3D models from the concept sheets, through Meshy's API. Costs Meshy credits.
//
//   NODE_USE_ENV_PROXY=1 MESHY_API_KEY=proxy-injected node tools/meshy.mjs <step> --approve <credits>
//   steps: soldier | remesh | rig | animate | actions | weapons | status
//   --dense           soldier: no triangle cap (4k geometry, 4k textures), to bake detail from; then run remesh
//   --name soldier2   build another soldier: views from concept/meshy/<name>-{front,side,back}.png,
//                     tasks keyed <name>, <name>-rig, <name>-animations, files raw/<name>*.glb
//
// It refuses to spend more than --approve allows (estimated from Meshy's price table), records every
// task in tools/meshy-tasks.json so a re-run resumes instead of paying again, checks the account
// balance before and after each paid task, and downloads results to assets/models/raw/.
// In a cloud session the agent proxy injects the real key; MESHY_API_KEY can be a placeholder.
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'

const ROOT = join(import.meta.dirname, '..')
const TASKS = join(ROOT, 'tools/meshy-tasks.json')
const RAW = join(ROOT, 'assets/models/raw')
const API = 'https://api.meshy.ai/openapi/v1'
const KEY = process.env.MESHY_API_KEY || 'proxy-injected'
const H = { authorization: `Bearer ${KEY}`, 'content-type': 'application/json' }
const args = process.argv.slice(2)
const step = args[0]
const ai = args.indexOf('--approve')
const approve = ai >= 0 ? Number(args[ai + 1]) : 0
const ni = args.indexOf('--name')
const NAME = ni >= 0 ? args[ni + 1] : 'soldier'
// The first soldier's tasks were keyed soldier / rig / animations; later ones carry their name.
const TASK_KEYS = NAME === 'soldier' ? { model: 'soldier', rig: 'rig', anim: 'animations' } : { model: NAME, rig: `${NAME}-rig`, anim: `${NAME}-animations` }
const tasks = existsSync(TASKS) ? JSON.parse(readFileSync(TASKS, 'utf8')) : {}
const save = () => writeFileSync(TASKS, JSON.stringify(tasks, null, 2) + '\n')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
mkdirSync(RAW, { recursive: true })

/** Prices from https://docs.meshy.ai/api/pricing (read 17 Nov 2026). */
const PRICE = { multi: 30, dense: 35, remesh: 5, image: 30, rig: 5, action: 3 } // dense: +5 for 4k geometry (read 5 Dec 2026)
const DENSE = args.includes('--dense')
const REMESH_TRIS = 36000
// Animation clips for the soldier, in this order (names from Meshy's animation library).
const ACTIONS = [
  [0, 'idle'], [98, 'run'], [511, 'sprint'], [529, 'run_back'], [528, 'strafe_left'],
  [524, 'crouch_walk'], [466, 'jump'], [516, 'slide'], [177, 'hit'], [183, 'death']
]
const UPPER_ACTIONS = [
  [170, 'Standing_Reload'], [421, 'Over_Shoulder_Throw'], [104, 'Side_Shot'], [89, 'Combat_Stance'],
  [236, 'Draw_and_Shoot_Left'], [5, 'BackLeft_run'], [6, 'BackRight_Run'], [234, 'Walk_Forward_While_Shooting']
]
const WEAPONS = ['smg', 'sidearm', 'carbine', 'scattergun', 'longshot']

async function api(method, path, body) {
  for (let attempt = 1; attempt <= 4; attempt++) {
    const res = await fetch(API + path, { method, headers: H, body: body ? JSON.stringify(body) : undefined })
    if (res.status === 429 || res.status >= 500) {
      await sleep(3000 * attempt)
      continue
    }
    const text = await res.text()
    if (!res.ok) throw new Error(`${method} ${path} → ${res.status}: ${text.slice(0, 400)}`)
    return JSON.parse(text)
  }
  throw new Error(`${method} ${path}: gave up after retries`)
}
const balance = async () => (await api('GET', '/balance')).balance

async function waitFor(kind, id) {
  for (;;) {
    const t = await api('GET', `/${kind}/${id}`)
    if (t.status === 'SUCCEEDED') return t
    if (t.status === 'FAILED' || t.status === 'CANCELED') throw new Error(`${kind} ${id} ${t.status}: ${JSON.stringify(t.task_error ?? {})}`)
    process.stdout.write(`  ${kind} ${id.slice(0, 8)} ${t.status} ${t.progress ?? 0}%\r`)
    await sleep(8000)
  }
}

async function download(url, file) {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`download ${file}: ${res.status}`)
  writeFileSync(join(RAW, file), Buffer.from(await res.arrayBuffer()))
  console.log(`  saved assets/models/raw/${file}`)
}

const dataUri = (file) => `data:image/png;base64,${readFileSync(file).toString('base64')}`

/** Cut a weapon sheet into its two views (side on top, three-quarter below), as PNG data URIs. */
function weaponViews(code) {
  const sheet = join(ROOT, `concept/weapon-${code}.png`)
  const out = join(RAW, `_${code}`)
  execFileSync('python3', ['-I', '-c', `
import sys
from PIL import Image
im = Image.open(sys.argv[1]).convert('RGB')
w, h = im.size
im.crop((0, 0, w, h // 2)).save(sys.argv[2] + '-side.png')
im.crop((0, h // 2, w, h)).save(sys.argv[2] + '-hero.png')
`, sheet, out])
  return [dataUri(`${out}-hero.png`), dataUri(`${out}-side.png`)]
}

/** Run one paid task unless it already ran; check the balance moved by about the expected price. */
async function paid(key, price, create, kind) {
  if (tasks[key]?.done) return tasks[key]
  if (!tasks[key]?.id) {
    const spent = Object.values(tasks).reduce((s, t) => s + (t.cost ?? 0), 0)
    if (spent + price > approve) throw new Error(`Not approved: ${key} costs ~${price}; ${spent} spent of the ${approve} approved. Pass a larger --approve only with the owner's agreement.`)
    const before = await balance()
    const { result: id } = await create()
    tasks[key] = { id, kind, before, est: price }
    save()
    console.log(`▶ ${key}: task ${id} (~${price} credits)`)
  }
  const t = await waitFor(kind, tasks[key].id)
  const after = await balance()
  tasks[key].cost = tasks[key].before - after
  tasks[key].done = true
  save()
  console.log(`✓ ${key}: cost ${tasks[key].cost} credits (estimated ${price}); balance ${after}`)
  if (tasks[key].cost > price * 1.5) throw new Error(`${key} cost ${tasks[key].cost}, far above the ${price} estimated. Stopping so nothing else is spent.`)
  return { ...tasks[key], task: t }
}

if (step === 'status') {
  console.log('balance', await balance())
  console.log(JSON.stringify(tasks, null, 2))
} else if (step === 'soldier') {
  const shape = DENSE
    ? { geometry_resolution: '4k', texture_resolution: '4k', should_remesh: false, target_formats: ['glb'] }
    : { should_remesh: true, topology: 'triangle', target_polycount: 15000 }
  const r = await paid(TASK_KEYS.model, DENSE ? PRICE.dense : PRICE.multi, () => api('POST', '/multi-image-to-3d', {
    image_urls: ['front', 'side', 'back'].map((v) => dataUri(join(ROOT, `concept/meshy/${NAME}-${v}.png`))),
    ai_model: 'latest', should_texture: true, enable_pbr: true, pose_mode: 'a-pose', ...shape
  }), 'multi-image-to-3d')
  const t = r.task ?? (await api('GET', `/multi-image-to-3d/${r.id}`))
  await download(t.model_urls.glb, `${NAME}.glb`)
} else if (step === 'remesh') {
  // A dense soldier down to game weight; rig and animate then start from this task.
  if (!tasks[TASK_KEYS.model]?.done) throw new Error('Make the soldier first')
  const r = await paid(`${NAME}-remesh`, PRICE.remesh, () => api('POST', '/remesh', {
    input_task_id: tasks[TASK_KEYS.model].id, target_formats: ['glb'], topology: 'triangle', target_polycount: REMESH_TRIS
  }), 'remesh')
  const t = r.task ?? (await api('GET', `/remesh/${r.id}`))
  await download(t.model_urls.glb, `${NAME}_remesh.glb`)
} else if (step === 'rig') {
  if (!tasks[TASK_KEYS.model]?.done) throw new Error('Make the soldier first')
  const r = await paid(TASK_KEYS.rig, PRICE.rig, () => api('POST', '/rigging', { input_task_id: (tasks[`${NAME}-remesh`] ?? tasks[TASK_KEYS.model]).id, height_meters: 1.8 }), 'rigging')
  const t = r.task ?? (await api('GET', `/rigging/${r.id}`))
  await download(t.result.rigged_character_glb_url, `${NAME}_rigged.glb`)
  for (const [name, url] of Object.entries(t.result.basic_animations ?? {})) if (url && name.endsWith('glb_url')) await download(url, `${NAME}_basic_${name.replace('_glb_url', '')}.glb`)
} else if (step === 'animate') {
  if (!tasks[TASK_KEYS.rig]?.done) throw new Error('Rig the soldier first')
  const r = await paid(TASK_KEYS.anim, PRICE.action * ACTIONS.length, () => api('POST', '/animations', { rig_task_id: tasks[TASK_KEYS.rig].id, action_ids: ACTIONS.map((a) => a[0]) }), 'animations')
  const t = r.task ?? (await api('GET', `/animations/${r.id}`))
  await download(t.result.animation_glb_url, `${NAME}_animations.glb`)
  writeFileSync(join(RAW, `${NAME}_animations.json`), JSON.stringify(ACTIONS.map(([id, name]) => ({ id, name })), null, 2) + '\n')
} else if (step === 'actions') {
  // The upper-body clips and the diagonal back runs (tools/blender/actions.py, stride.py).
  if (!tasks[TASK_KEYS.rig]?.done) throw new Error('Rig the soldier first')
  const r = await paid(`${NAME}-actions`, PRICE.action * UPPER_ACTIONS.length, () => api('POST', '/animations', { rig_task_id: tasks[TASK_KEYS.rig].id, action_ids: UPPER_ACTIONS.map((a) => a[0]) }), 'animations')
  const t = r.task ?? (await api('GET', `/animations/${r.id}`))
  await download(t.result.animation_glb_url, `${NAME}_actions.glb`)
} else if (step === 'weapons') {
  for (const code of WEAPONS) {
    const r = await paid(`weapon-${code}`, PRICE.multi, () => api('POST', '/multi-image-to-3d', {
      image_urls: weaponViews(code), ai_model: 'latest', should_texture: true, enable_pbr: true,
      should_remesh: true, topology: 'triangle', target_polycount: code === 'longshot' ? 6000 : 4000
    }), 'multi-image-to-3d')
    const t = r.task ?? (await api('GET', `/multi-image-to-3d/${r.id}`))
    await download(t.model_urls.glb, `weapon_${code}.glb`)
  }
} else {
  console.log('steps: soldier | remesh | rig | animate | actions | weapons | status   (with --approve <credits>)')
}
