#!/usr/bin/env node
// Builds a map markup page for the owner from a map's plan (concept/maps/<map>.json): the arena
// from above, with Red and Blue spawn views, height levels, mirroring and a palette of the
// pieces the plan uses. The owner drags, resizes, adds and notes; Save gives back the changes,
// which are then made in concept/maps/build_plans.py (the only source of map geometry).
//   node tools/map-editor.mjs bastion [out.html]
// The page is built by tools/level-editor/ (a copy of the game-craft level-editor skill's editor).
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { TEAM_COLORS } from '../src/core/teams.js'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const U = 3 // the upper level's floor, as in build_plans.py

// Every piece kind a plan uses, in palette order. size is a new piece's [width, depth], h its
// [bottom, top]. Kinds the owner can't add are locked (the arena's frame) or hidden (Blue's
// twins, which mirroring makes).
export const KINDS = [
  { id: 'wall', label: 'Wall', colour: '#7d8597', size: [4, 0.5], h: [0, 2.5] },
  { id: 'wall-red', label: 'Red wall', colour: TEAM_COLORS.red, size: [0.5, 4], h: [0, 2.5] },
  { id: 'wall-blue', label: 'Blue wall', colour: TEAM_COLORS.blue, size: [0.5, 4], h: [0, 2.5], hidden: true },
  { id: 'cover-waist', label: 'Waist cover', colour: '#e0b85c', size: [2, 1], h: [0, 1.1] },
  { id: 'cover-head', label: 'Head cover', colour: '#b0773e', size: [1.5, 1.5], h: [0, 2.4] },
  { id: 'crate', label: 'Crate', colour: '#c99a5a', size: [1.2, 1.2], h: [0, 1.1] },
  { id: 'pillar', label: 'Pillar', colour: '#4a505c', size: [0.6, 0.6], h: [0, U - 0.3] },
  { id: 'railing', label: 'Railing', colour: '#5c6e86', size: [4, 0.15], h: [U, U + 1.1] },
  { id: 'catwalk', label: 'Upper floor', colour: '#9fb3d6', size: [4, 4], h: [U - 0.3, U], slab: true },
  { id: 'platform', label: 'Core deck', colour: '#b7aee0', size: [4, 4], h: [U - 0.3, U], slab: true },
  { id: 'roof', label: 'Roof', colour: '#9db3ad', size: [4, 4], h: [5.4, 5.7], slab: true },
  { id: 'ramp', label: 'Ramp', colour: '#d9dde5', size: [6, 3], h: [0, U], rise: true },
  { id: 'tower', label: 'Tower', colour: '#6c7a89', size: [5, 5], h: [0, U] },
  { id: 'trench', label: 'Trench floor', colour: '#c3c8d2', size: [5, 5], h: [-1.5, -1.5], slab: true },
  { id: 'outer', label: 'Outer wall', colour: '#3b404a', locked: true },
  { id: 'outer-red', label: 'Red end wall', colour: '#9a3a2b', locked: true },
  { id: 'outer-blue', label: 'Blue end wall', colour: '#2b569a', locked: true },
  { id: 'spawn-red', label: 'Red spawn', marker: true, colour: TEAM_COLORS.red, r: 0.55 },
  { id: 'spawn-blue', label: 'Blue spawn', marker: true, colour: TEAM_COLORS.blue, r: 0.55, hidden: true },
  { id: 'goal-red', label: 'Red goal', marker: true, symbol: 'square', colour: TEAM_COLORS.red, r: 0.8, locked: true },
  { id: 'goal-blue', label: 'Blue goal', marker: true, symbol: 'square', colour: TEAM_COLORS.blue, r: 0.8, locked: true },
  { id: 'core', label: 'Core', marker: true, symbol: 'diamond', colour: '#8a5cf0', r: 0.9 },
  { id: 'dummy', label: 'Dummy', marker: true, symbol: 'square', colour: '#9aa3b0', r: 0.5 },
  { id: 'dummy-move', label: 'Moving dummy', marker: true, symbol: 'square', colour: '#f28c28', r: 0.5 },
  { id: 'pad', label: 'Weapon pad', marker: true, symbol: 'diamond', colour: '#ffd166', r: 0.6, labelled: true, showLabel: true },
  { id: 'respawn', label: 'Come-back spot', marker: true, colour: '#c8d0dc', r: 0.5 }, // Team Deathmatch respawn points (Circuit, Atrium, Drillyard)
]
const TEAMED = new Set(['spawn', 'goal'])
// offered in the palette only on a map that already has one
const SPECIAL = new Set(['tower', 'trench', 'platform', 'roof', 'core', 'dummy', 'dummy-move', 'respawn'])

/** The editor input ({ config, level }) for a map plan. The plan's z becomes the editor's y. */
export function editorInput(plan) {
  const [w, d] = plan.size
  const items = []
  for (const b of plan.boxes) if (b.kind !== 'floor') items.push({ kind: b.kind, x0: b.x0, x1: b.x1, y0: b.z0, y1: b.z1, h0: b.y0, h1: b.y1 })
  for (const r of plan.ramps) items.push({ kind: 'ramp', x0: r.x0, x1: r.x1, y0: r.z0, y1: r.z1, h0: r.y0, h1: r.y1, rise: r.rise === '+z' ? '+y' : r.rise === '-z' ? '-y' : r.rise })
  for (const q of plan.points) {
    if (q.kind.startsWith('route-')) continue // bot routes follow the layout; they aren't marked up
    if (TEAMED.has(q.kind)) items.push({ kind: `${q.kind}-${q.team}`, x: q.x, y: q.z })
    else if (q.kind.startsWith('pad-')) items.push({ kind: 'pad', x: q.x, y: q.z, label: q.kind.slice(4) })
    else items.push({ kind: q.kind, x: q.x, y: q.z })
  }
  const count = (kind) => items.filter((it) => it.kind === kind).length
  const twoTeams = count('spawn-red') > 0 && count('spawn-blue') > 0
  const config = {
    id: `livefire-${plan.name}`,
    title: `${plan.name} layout`,
    // A half-turn map (Bastion): the editor can only mirror, so each side is edited on its own.
    intro: plan.twin === 'half-turn'
      ? 'Blue\'s side of this map is Red\'s turned half a turn, so edits here are not copied across: change the Red side and Blue\'s will be made to match. Drag pieces, resize them, add new ones, or leave a note. Press Save when it shows what you want.'
      : 'Drag pieces to move them, drag the handles to resize them, and add new ones from the right; your edits are copied to the other side while Mirror is on. Leave a note where words are easier. Press Save when it shows what you want.',
    shape: 'blocks', unit: 'm', grid: 1, snap: [0.5, 0.25, 1], axes: ['x', 'z'],
    bounds: { x0: -w / 2, y0: -d / 2, x1: w / 2, y1: d / 2 },
    views: [
      { id: 'red', label: 'From Red spawn', rotate: 270, flipV: true, hint: 'you look up the screen from the Red spawn; your left is north' },
      { id: 'blue', label: 'From Blue spawn', rotate: 90, flipV: true, hint: 'you look up the screen from the Blue spawn; your left is south' },
      { id: 'north', label: 'North up', flipV: true },
    ],
    mirror: twoTeams && plan.twin !== 'half-turn' ? 'x' : undefined, // the practice range has one spawn, so it isn't mirrored
    mirrorKinds: { 'wall-red': 'wall-blue', 'spawn-red': 'spawn-blue', 'outer-red': 'outer-blue', 'goal-red': 'goal-blue' },
    riseNames: { '+x': 'toward Blue', '-x': 'toward Red', '+y': 'north', '-y': 'south' },
    levels: [{ id: 'all', label: 'All levels' }, { id: 'ground', label: 'Ground', h: [-2, U - 0.4] }, { id: 'upper', label: `Upper (${U} m)`, h: [U - 0.35, 99] }],
    labels: [{ text: 'RED', x: -w / 2 + 1.2, y: 0, colour: TEAM_COLORS.red }, { text: 'BLUE', x: w / 2 - 1.2, y: 0, colour: TEAM_COLORS.blue }],
    kinds: KINDS.map((k) => (SPECIAL.has(k.id) && !count(k.id) ? { ...k, hidden: true } : k)),
    // each side keeps the spawns it has, and a map with a Core keeps exactly one
    rules: { count: Object.fromEntries(['spawn-red', 'spawn-blue', 'core'].filter((k) => count(k)).map((k) => [k, k === 'core' ? [1, 1] : [count(k), count(k)]])) },
    keyHelp: 'Lighter, see-through slabs are the 3 m floors. Numbers are a piece\'s top height in metres; arrows show which way a ramp rises.',
  }
  return { config, level: { items, notes: [] } }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const map = process.argv[2]
  if (!map) { console.error('usage: node tools/map-editor.mjs <map> [out.html]'); process.exit(2) }
  const { checkInput, buildPage } = await import('./level-editor/build.mjs')
  const { writeFileSync, mkdirSync } = await import('node:fs')
  const input = editorInput(JSON.parse(readFileSync(resolve(ROOT, 'concept/maps', map + '.json'), 'utf8')))
  const problems = checkInput(input)
  if (problems.length) { console.error(problems.join('\n')); process.exit(1) }
  const out = resolve(process.argv[3] ?? resolve(ROOT, 'tools/level-editor/out', map + '.html'))
  mkdirSync(dirname(out), { recursive: true })
  writeFileSync(out, buildPage(input))
  console.log(`wrote ${out}`)
}
