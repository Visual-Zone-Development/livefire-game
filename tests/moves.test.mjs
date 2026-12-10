// The soldier's own clips (tools/blender/moves.py → soldier_moves.glb, moves.json) are current.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { GAIT } from '../src/render/locomotion.js'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url))
const sha = (path) => createHash('sha256').update(read(path)).digest('hex').slice(0, 16)
const info = JSON.parse(read('assets/models/moves.json'))
const RUN = 'run: python -I tools/blender/moves.py'

test('the ready stance and braking step were written from the soldier model and the script as they are now', () => {
  assert.equal(info.soldier, sha('assets/models/soldier.glb'), `soldier.glb changed: ${RUN}`)
  assert.equal(info.script, sha('tools/blender/moves.py'), `moves.py changed: ${RUN}`)
  assert.equal(info.moves, sha('assets/models/soldier_moves.glb'), `soldier_moves.glb isn't the one moves.py wrote: ${RUN}`)
})

test('the braking step lasts as long as the game plays it for', () => {
  assert.ok(Math.abs(info.clips[GAIT.stop.clip].seconds - GAIT.stop.time) < 1e-3, `GAIT.stop.time ${GAIT.stop.time} s, the clip ${info.clips.stop.seconds} s`)
})
