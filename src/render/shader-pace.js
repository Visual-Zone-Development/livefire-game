// Spreads shader compiling over frames in a browser that can't do it in the background.
//
// Most browsers compile shaders off the game's thread (KHR_parallel_shader_compile), and Babylon leaves
// a mesh out until its shader is done. Without that, Babylon waits for each shader the moment something
// needs it, and the 20 or so that a match brings in froze a slow machine for seconds in one frame. This
// gives such a browser the same path: shaders are handed over at once and collected a few a frame.
//
//   paceShaders(engine)    once, before anything is drawn

export const PACE = {
  budget: 8, // milliseconds of waiting for shaders a frame may hold (always at least one shader)
  frame: 100 // milliseconds after which a new share starts even if no frame was drawn
}

export function paceShaders(engine, now = () => performance.now()) {
  const caps = engine.getCaps()
  if (caps.parallelShaderCompile) return
  caps.parallelShaderCompile = {} // Babylon takes its background path; the check below stands in for the browser's
  const collected = new WeakSet()
  let spent = 0, since = now(), drawing = false
  const share = () => {
    spent = 0
    since = now()
  }
  engine.onBeginFrameObservable.add(() => {
    drawing = true
    share()
  })
  engine.onEndFrameObservable.add(() => { drawing = false })
  engine._isRenderingStateCompiled = (shader) => {
    if (shader._isDisposed || !shader.program) return false
    if (collected.has(shader)) return true
    const start = now()
    if (!drawing && start - since >= PACE.frame) share() // never inside a frame: a slow one would get share after share
    if (spent >= PACE.budget) return false
    try {
      engine._finalizePipelineContext(shader) // waits for this one; throws if it didn't compile, as Babylon expects
      collected.add(shader)
    } finally {
      spent += now() - start
    }
    return true
  }
}
