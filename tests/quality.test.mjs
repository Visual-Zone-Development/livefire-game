import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isSoftwareRenderer, createSlowWatch, EASE } from '../src/render/quality.js'

test('CPU renderers are recognised, real GPUs are not', () => {
  for (const r of ['ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)', 'llvmpipe (LLVM 15.0.7, 256 bits)', 'Software Rasterizer']) assert.ok(isSoftwareRenderer(r), r)
  for (const r of ['ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Direct3D11 vs_5_0 ps_5_0)', 'AMD Custom GPU 0405 (vangogh, LLVM 15.0.7, DRM 3.54)', 'Apple M2', '']) assert.ok(!isSoftwareRenderer(r), r)
})

test('frames that stay slow trip the watch; a hitch or a fast machine never does', () => {
  const run = (dts) => {
    const w = createSlowWatch()
    return dts.some((dt) => w.frame(dt))
  }
  const loading = Array(300).fill(1 / 60) // 5 s
  assert.equal(run([...loading, ...Array(600).fill(1 / 60)]), false, '60 fps stays put')
  assert.equal(run([...loading, 2, ...Array(600).fill(1 / 60)]), false, 'one 2 s hitch does not count')
  assert.equal(run([...loading, ...Array(60).fill(0.2)]), true, '5 fps for 12 s trips it')
  assert.equal(run(Array(15).fill(0.25)), false, 'slow loading frames in the first seconds are ignored')
})

test('High is eased when frames stay under 45 a second; 60 and a hitch leave it alone', () => {
  const run = (dts) => {
    const w = createSlowWatch(EASE)
    return dts.some((dt) => w.frame(dt))
  }
  const loading = Array(300).fill(1 / 60) // 5 s
  assert.equal(run([...loading, ...Array(600).fill(1 / 60)]), false, '60 fps stays on High')
  assert.equal(run([...loading, ...Array(600).fill(1 / 50)]), false, '50 fps stays on High')
  assert.equal(run([...loading, 0.5, ...Array(600).fill(1 / 60)]), false, 'a hitch does not count')
  assert.equal(run([...loading, ...Array(200).fill(1 / 35)]), true, '35 fps for a few seconds eases it')
  assert.equal(run([...loading, ...Array(200).fill(1 / 30)]), true, 'so does a steady 30')
})
