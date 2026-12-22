import { test } from 'node:test'
import assert from 'node:assert/strict'
import { paceShaders, PACE } from '../src/render/shader-pace.js'

function setup({ native, cost = PACE.budget } = {}) {
  const engine = { caps: { parallelShaderCompile: native }, begin: [], end: [], time: 0, waits: 0 }
  engine.getCaps = () => engine.caps
  engine.onBeginFrameObservable = { add: (f) => engine.begin.push(f) }
  engine.onEndFrameObservable = { add: (f) => engine.end.push(f) }
  engine._finalizePipelineContext = (s) => {
    engine.waits++
    engine.time += cost
    if (s.broken) throw new Error('FRAGMENT SHADER bad')
  }
  engine._isRenderingStateCompiled = () => 'native'
  paceShaders(engine, () => engine.time)
  return { engine, frame: () => engine.begin.forEach((f) => f()), endFrame: () => engine.end.forEach((f) => f()), ready: (s) => engine._isRenderingStateCompiled(s) }
}

test('a slow shader ends the frame\'s share, and the rest follow in later frames', () => {
  const { engine, frame, ready } = setup()
  const shaders = [1, 2, 3].map(() => ({ program: {} }))
  const perFrame = [0, 1, 2].map(() => (frame(), shaders.filter(ready).length))
  assert.deepEqual(perFrame, [1, 2, 3])
  assert.equal(engine.waits, 3, 'a finished shader is not waited for again')
})

test('a frame made slow by its shaders gets no second share', () => {
  const { engine, frame, endFrame, ready } = setup({ cost: PACE.frame * 3 })
  frame()
  assert.equal([1, 2, 3].filter(() => ready({ program: {} })).length, 1)
  endFrame()
  engine.time += PACE.frame
  assert.equal(ready({ program: {} }), true)
})

test('quick shaders share a frame', () => {
  const { frame, ready } = setup({ cost: 1 })
  frame()
  assert.equal([1, 2, 3, 4].filter(() => ready({ program: {} })).length, 4)
})

test('shaders still finish while no frames are drawn', () => {
  const { engine, ready } = setup()
  assert.equal(ready({ program: {} }), true)
  assert.equal(ready({ program: {} }), false)
  engine.time += PACE.frame
  assert.equal(ready({ program: {} }), true)
})

test('a shader that fails to compile is reported, not waited for silently', () => {
  assert.throws(() => setup().ready({ program: {}, broken: true }), /FRAGMENT SHADER/)
})

test('a browser that compiles in the background is left alone', () => {
  const { engine, ready } = setup({ native: { COMPLETION_STATUS_KHR: 1 } })
  assert.equal(ready({}), 'native')
  assert.equal(engine.begin.length, 0)
})
