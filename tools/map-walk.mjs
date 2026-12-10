#!/usr/bin/env node
// Builds a first-person walkthrough page of a map's plan (concept/maps/<map>.json), so the owner can
// walk a layout before it is baked: flat-coloured blocks, the game's own body size, walk, sprint and
// jump numbers (core/tuning.js), a pull-up onto ledges, a corner map and a timer from the spawn.
//   node tools/map-walk.mjs bastion [out.html] [plan.json]
// It is a look at the layout only: no guns, bots or lighting, and its collision is simpler than the game's.
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { TUNING } from '../src/core/tuning.js'
import { TEAM_COLORS } from '../src/core/teams.js'
import { KINDS } from './map-editor.mjs'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')

/** What the page needs: the plan, the body and movement numbers it walks with, and a colour per kind. */
export function walkInput(plan) {
  const { radius, height, crouchHeight, eye, crouchEye, stepHeight } = TUNING.body
  const { walk, sprint, crouchSpeed, gravity, jumpVel, clamberReach, clamberTime } = TUNING.move
  const colours = { floor: '#8f97a4', 'team-red': TEAM_COLORS.red, 'team-blue': TEAM_COLORS.blue }
  for (const k of KINDS) if (!k.marker) colours[k.id] = k.colour
  return {
    plan: { name: plan.name, size: plan.size, boxes: plan.boxes, ramps: plan.ramps, points: plan.points },
    body: { radius, height, crouchHeight, eye, crouchEye, stepHeight },
    move: { walk, sprint, crouchSpeed, gravity, jumpVel, clamberReach, clamberTime },
    colours,
  }
}

/** The page's HTML for a plan. */
export function walkPage(plan) {
  const esc = (s) => String(s).replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`)
  return readFileSync(resolve(ROOT, 'tools/map-walk/page.html'), 'utf8')
    .replace('__TITLE__', () => esc(`${plan.name} walkthrough`))
    .replace('__DATA__', () => JSON.stringify(walkInput(plan)).replace(/</g, '\\u003c'))
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const map = process.argv[2]
  if (!map) { console.error('usage: node tools/map-walk.mjs <map> [out.html] [plan.json]'); process.exit(2) }
  const { writeFileSync, mkdirSync } = await import('node:fs')
  const plan = JSON.parse(readFileSync(resolve(process.argv[4] ?? resolve(ROOT, 'concept/maps', map + '.json')), 'utf8'))
  const out = resolve(process.argv[3] ?? resolve(ROOT, 'tools/level-editor/out', map + '-walk.html'))
  mkdirSync(dirname(out), { recursive: true })
  writeFileSync(out, walkPage(plan))
  console.log(`wrote ${out}`)
}
