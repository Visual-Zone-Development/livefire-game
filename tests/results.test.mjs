import { test } from 'node:test'
import assert from 'node:assert/strict'
import { drawResults } from '../src/screens/results.js'
import { setSpace, W, H } from '../src/hud/canvas.js'
import { MEDALS } from '../src/core/medals.js'

// The kit's input module listens to the page as it loads.
globalThis.addEventListener ??= () => {}
globalThis.document ??= { addEventListener() {}, hidden: false }
const { resultsMenu } = await import('../src/screens/menus.js')

// A stand-in 2D context that notes every word drawn and the box it takes. Widths are Rajdhani's
// average; the match is drawn in Chromium for the real ones.
globalThis.Path2D ??= class {}
const sizeOf = (font) => Number(/(\d+(?:\.\d+)?)px/.exec(font)[1])
function recorder() {
  const words = []
  const state = { font: '700 20px x', textAlign: 'left', textBaseline: 'middle', letterSpacing: '0px', globalAlpha: 1 }
  const saved = []
  let at = [0, 0]
  const width = (s) => [...String(s)].length * (sizeOf(state.font) * 0.5 + parseFloat(state.letterSpacing))
  const own = {
    save: () => saved.push([{ ...state }, at]),
    restore: () => { const [s, p] = saved.pop(); Object.assign(state, s); at = p },
    translate: (x, y) => (at = [at[0] + x, at[1] + y]),
    measureText: (s) => ({ width: width(s) }),
    createLinearGradient: () => ({ addColorStop() {} }),
    fillText(s, x, y, max = Infinity) {
      const w = Math.min(width(s), max), size = sizeOf(state.font)
      const left = at[0] + x - (state.textAlign === 'right' ? w : state.textAlign === 'center' ? w / 2 : 0)
      const mid = at[1] + y - (state.textBaseline === 'alphabetic' ? size * 0.33 : 0)
      words.push({ s: String(s), size, squeeze: w / width(s), x0: left, x1: left + w, y0: mid - size * 0.34, y1: mid + size * 0.34 })
    }
  }
  const ctx = new Proxy(own, { get: (o, k) => o[k] ?? (k in state ? state[k] : () => {}), set: (o, k, v) => ((state[k] = v), true) })
  return { ctx, words }
}

const NAMES = ['Bartholomew the Third', 'WWWWWWWWWWWWWWWW', 'Ana', 'Longshot Larry', 'Maximilian_2026', 'Bo', 'Bot Kestrel', 'Bot Marlow']
function board({ ts, medals = MEDALS.length, size = [1280, 800] }) {
  setSpace(...size)
  const p = Object.fromEntries(NAMES.map((n, i) => ['p' + i, { n, t: i < 4 ? 'red' : 'blue', k: 28 - i, d: 10 + i }]))
  const got = MEDALS.slice(0, medals).map((m) => ({ ...m, count: 12 }))
  const tally = { medals: () => got, stats: () => ({ heads: 12, best: 10 }) }
  const { ctx, words } = recorder()
  const menu = resultsMenu()
  drawResults(ctx, { view: { m: { sc: [50, 48] }, p }, myId: 'p0', tally, menu, age: 9, mode: 'Team Deathmatch', map: 'Atrium', ts })
  return { words, menu, find: (s) => words.find((w) => w.s === s) }
}
test.after(() => setSpace(1280, 800))

test('the results screen follows Text size: labels, team scores, player rows and medal names', () => {
  const normal = board({ ts: 1 }), large = board({ ts: 1.5 })
  for (const s of ['PLAYER', 'MEDALS', 'YOUR MEDALS', 'RED', 'Ana', '28']) {
    assert.equal(large.find(s).size, Math.round(normal.find(s).size * 1.5), s)
  }
  const caption = (b) => b.words.find((w) => /^Grenadier/.test(w.s)).size
  assert.equal(caption(large), caption(normal) * 1.5)
})

for (const ts of [1.25, 1.5])
  for (const size of [[1280, 800], [1422, 800], [1280, 960]])
    for (const medals of [0, 1, 4, 5, 8])
      test(`a full 4 v 4 with ${medals} medals at ${ts}× on ${size.join(' × ')}: nothing overlaps, leaves the screen or gets squashed`, () => {
        const { words, menu } = board({ ts, medals, size })
        for (const w of words) {
          assert.ok(w.x0 >= 47 && w.x1 <= W - 47 && w.y0 >= 0 && w.y1 <= H - 76, `${w.s} is on screen`)
          assert.ok(w.squeeze >= 0.7, `${w.s} is squeezed to ${w.squeeze.toFixed(2)}`)
        }
        words.forEach((a, i) => words.slice(i + 1).forEach((b) => {
          assert.ok(a.x1 <= b.x0 || b.x1 <= a.x0 || a.y1 <= b.y0 || b.y1 <= a.y0, `"${a.s}" and "${b.s}" overlap`)
        }))
        for (const n of NAMES) assert.ok(words.some((w) => w.s === n || w.s === `${n} (you)`), `${n} is written in full`)
        const buttons = menu.rect(0)
        const under = words.filter((w) => w.y0 > 560 && !menu.items.some((it) => it.label.toUpperCase() === w.s))
        assert.ok(under.every((w) => w.x1 <= buttons.x), 'the medals stay clear of the buttons')
      })
