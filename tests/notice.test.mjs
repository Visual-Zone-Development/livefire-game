// The medal popup and the kill feed: what shows, in what order, and where it may be drawn.
import test from 'node:test'
import assert from 'node:assert/strict'
import { Feedback, NOTICE_TIME, FEED_TIME } from '../src/match/feedback.js'
import { MatchEvents } from '../src/match/events.js'
import { MEDALS, Tally } from '../src/core/medals.js'
import { drawNotice, noticeBox, noticeTitle } from '../src/hud/notice.js'
import { drawBadge, drawMedal } from '../src/hud/medals.js'
import { drawFeed, FEED } from '../src/hud/feed.js'
import { WARN, warningCrosses } from '../src/hud/nade-warn.js'
import * as canvas from '../src/hud/canvas.js'

const TEXT = [1, 1.25, 1.5]
const SPACES = [[1280, 800], [1422, 800], [1280, 960]]

/** A canvas that records the words and filled shapes put on it, in screen units. */
function recorder() {
  const words = [], fills = [], stack = []
  let at = { x: 0, y: 0, k: 1, a: 1 }, path = [], size = 20
  const pt = (x, y) => path.push([at.x + x * at.k, at.y + y * at.k])
  const ctx = {
    words, fills, fillStyle: '', strokeStyle: '',
    set font(f) { size = +/ (\d+)px/.exec(f)[1] }, get font() { return `700 ${size}px x` },
    set globalAlpha(a) { at.a = a }, get globalAlpha() { return at.a },
    save() { stack.push({ ...at }) }, restore() { at = stack.pop() },
    translate(x, y) { at.x += x * at.k; at.y += y * at.k }, scale(k) { at.k *= k }, rotate() {},
    beginPath() { path = [] }, closePath() {}, moveTo: pt, lineTo: pt, clip() {},
    arc(x, y, r) { pt(x - r, y - r); pt(x + r, y + r) }, rect(x, y, w, h) { pt(x, y); pt(x + w, y + h) },
    bezierCurveTo(a, b, c, d, x, y) { pt(x, y) }, quadraticCurveTo(a, b, x, y) { pt(x, y) },
    fill() { fills.push({ style: ctx.fillStyle, pts: path }) }, stroke() { fills.push({ line: ctx.strokeStyle, pts: path }) },
    fillRect(x, y, w, h) { path = []; pt(x, y); pt(x + w, y + h); fills.push({ style: ctx.fillStyle, pts: path }) },
    strokeText() {}, drawImage() {},
    measureText: (s) => ({ width: s.length * size * 0.5 }),
    fillText(s, x, y, max = Infinity) {
      const w = Math.min(max, s.length * size * 0.5), x0 = x - (ctx.textAlign === 'center' ? w / 2 : ctx.textAlign === 'right' ? w : 0)
      words.push({ s, x0: at.x + x0, x1: at.x + x0 + w, y: at.y + y, size, color: ctx.fillStyle, a: at.a })
    },
    createLinearGradient: () => ({ addColorStop() {} })
  }
  return ctx
}
const notice = (n) => ({ chain: 1, head: false, medal: null, victim: 'Kestrel', t: NOTICE_TIME - 0.6, ...n })

function match() {
  const feedback = new Feedback({})
  const game = { feedback, tally: new Tally(), time: 0, sound: { play() {} }, match: { myId: 'me', session: true, view: { p: { me: { n: 'Me', t: 'blue' }, a: { n: 'Ash', t: 'red' }, b: { n: 'Birch', t: 'red' }, c: { n: 'Cedar', t: 'red' }, d: { n: 'Dale', t: 'red' }, mate: { n: 'Moss', t: 'blue' } } } } }
  const events = new MatchEvents(game)
  return { feedback, game, kill: (by, to, more = {}) => events.handle({ name: 'kill', data: { by, to, code: 'smg', ...more } }) }
}

test('a First Blood that a double kill talks over is shown after it, one popup at a time', () => {
  const { feedback, game, kill } = match()
  kill('me', 'a')
  assert.equal(feedback.elimination.medal, 'first-blood')
  feedback.tick(0.2)
  game.time = 0.2
  kill('me', 'b')
  assert.equal(feedback.elimination.medal, 'double', 'the chain shows the moment it grows')
  feedback.tick(NOTICE_TIME + 0.01)
  assert.equal(feedback.elimination.medal, 'first-blood', 'then the medal it cut short')
  assert.equal(feedback.elimination.t, NOTICE_TIME, 'with its full time')
  feedback.tick(NOTICE_TIME + 0.01)
  assert.equal(feedback.elimination, null)
})

test('a medal already read is not shown twice, and a chain never queues its own steps', () => {
  const { feedback, game, kill } = match()
  kill('me', 'a')
  feedback.tick(1)
  game.time = 1
  kill('me', 'b')
  kill('me', 'c')
  assert.equal(feedback.elimination.medal, 'triple')
  feedback.tick(NOTICE_TIME + 0.01)
  assert.equal(feedback.elimination, null)
})

test('a plain kill waits for the medal on screen, and a new match forgets the queue', () => {
  const { feedback, kill } = match()
  kill('me', 'a')
  kill('b', 'me') // you die: your chain ends
  kill('me', 'c', { code: 'frag' }) // and your grenade lands
  assert.equal(feedback.elimination.medal, 'first-blood')
  feedback.tick(NOTICE_TIME + 0.01)
  assert.equal(feedback.elimination.medal, 'grenadier')
  kill('b', 'me')
  kill('me', 'd')
  feedback.reset()
  assert.equal(feedback.elimination, null)
  feedback.tick(0.1)
  assert.equal(feedback.elimination, null)
})

test('every medal has its own mark, in the popup and on the results screen', () => {
  const seen = new Map()
  for (const id of [...MEDALS.map((m) => m.id), 'multi']) {
    const ctx = recorder()
    drawBadge(ctx, id, 38)
    const shape = JSON.stringify(ctx.fills.map((f) => f.pts))
    assert.ok(!seen.has(shape), `${id} looks like ${seen.get(shape)}`)
    seen.set(shape, id)
    for (const { pts } of ctx.fills) for (const [x, y] of pts) assert.ok(Math.hypot(x, y) <= 38 * 1.2, `${id} stays inside its badge`)
  }
  const ctx = recorder()
  drawMedal(ctx, { id: 'double', name: 'Double Kill', count: 3 }, 100, 100, 32, 1, 160)
  assert.equal(ctx.words.at(-1).s, 'Double Kill ×3')
})

test('the popup names the medal or the kill, and counts a long chain', () => {
  assert.equal(noticeTitle({ chain: 5, medal: 'multi' }), '5× MULTI KILL')
  assert.equal(noticeTitle({ chain: 1, medal: 'beatdown' }), 'BEAT DOWN')
  assert.equal(noticeTitle({ chain: 1, medal: null, head: true }), 'HEADSHOT')
  assert.equal(noticeTitle({ chain: 1, medal: null, head: false }), 'ELIMINATION')
})

test('the popup stays under the shield\'s warnings, clear of the sight and inside the screen', () => {
  for (const [w, h] of SPACES) {
    canvas.setSpace(w, h)
    for (const ts of TEXT) for (const aside of [false, true]) for (const victim of ['Kestrel', 'W'.repeat(40)]) {
      const ctx = recorder(), box = noticeBox(ts, aside)
      drawNotice(ctx, { live: true, ts, elimination: notice({ medal: 'triple', chain: 3, head: true, victim, aside }) })
      const ys = ctx.fills.flatMap((f) => f.pts.map((p) => p[1]))
      assert.ok(Math.min(...ys) >= 58 + 44 + Math.round(30 * ts), 'under SHIELD DOWN')
      assert.ok(Math.max(...ys) < canvas.CY - 90, 'clear of the sight')
      for (const word of ctx.words) {
        assert.ok(word.x0 >= Math.max(32, box.x0) && word.x1 <= box.x1, `"${word.s}" inside its box at ${ts}`)
        assert.ok(word.y < canvas.CY - 100)
      }
    }
  }
  canvas.setSpace(1280, 800)
})

test('the popup steps aside for a grenade ahead of you, and stays aside', () => {
  for (const ts of TEXT) {
    const box = noticeBox(ts, false), away = noticeBox(ts, true)
    assert.ok(warningCrosses({ angle: 0 }, box, ts), 'straight ahead')
    assert.ok(!warningCrosses({ angle: Math.PI }, box, ts), 'behind you it can stay')
    for (let a = 0; a < 360; a += 3) assert.ok(!warningCrosses({ angle: a * Math.PI / 180 }, away, ts), `aside is clear of a warning at ${a}°`)
  }
  assert.ok(WARN.ring > 0)
})

test('the feed draws every kind of death: guns, frags, melee, headshots, team kills and no killer', () => {
  const line = (f) => { const ctx = recorder(); drawFeed(ctx, { ts: 1, feed: [{ by: 'Ash', byTeam: 'red', to: 'Moss', toTeam: 'blue', code: 'smg', head: false, mine: false, t: FEED_TIME - 1, ...f }] }); return ctx }
  const RED = FEED.fill.red, BLUE = FEED.fill.blue
  const halves = (ctx) => ctx.fills.filter((f) => f.style === RED || f.style === BLUE).map((f) => f.style)
  for (const code of ['smg', 'sidearm', 'carbine', 'scattergun', 'longshot', 'hammer', 'ranger', 'anvil', 'frag', 'melee']) {
    const ctx = line({ code })
    assert.deepEqual(ctx.words.map((w) => w.s), ['Ash', 'Moss'])
    assert.deepEqual(halves(ctx), [RED], 'the killer\'s half in their colour')
  }
  assert.ok(line({ code: 'frag' }).fills.length > line({}).fills.length, 'a frag has its own mark')
  assert.ok(line({ code: 'melee' }).fills.length > line({}).fills.length, 'so does a punch')
  assert.ok(line({ head: true }).fills.length > line({}).fills.length, 'and a headshot')
  assert.deepEqual(halves(line({ byTeam: 'blue' })), [BLUE], 'a team kill keeps its two halves')
  const alone = line({ by: '', byTeam: undefined, code: 'frag' })
  assert.deepEqual(alone.words.map((w) => w.s), ['Moss'], 'no killer: just the victim')
  assert.deepEqual(halves(alone), [])
  assert.ok(line({ mine: true }).fills.some((f) => f.line === canvas.HUD.accent), 'yours is outlined')
  assert.ok(!line({}).fills.some((f) => f.line === canvas.HUD.accent))
})

test('your own grenade kills you: the feed says You once, with no killer', () => {
  const { feedback, kill } = match()
  kill('me', 'me', { code: 'frag' })
  assert.equal(feedback.elimination, null)
  assert.deepEqual([feedback.feed[0].by, feedback.feed[0].to, feedback.feed[0].mine], ['', 'You', true])
  kill('gone', 'a')
  assert.equal(feedback.feed[1].by, '')
})

test('the feed shows four lines at most, newest last, clear of the popup at every text size', () => {
  for (const [w, h] of SPACES) {
    canvas.setSpace(w, h)
    for (const ts of TEXT) {
      const ctx = recorder()
      const feed = [1, 2, 3, 4, 5, 6].map((i) => ({ by: `Killer the ${i}th`, byTeam: 'red', to: 'Somebody Long', toTeam: 'blue', code: 'longshot', head: true, t: FEED_TIME - 1 }))
      drawFeed(ctx, { ts, feed })
      assert.deepEqual(ctx.words.filter((x) => x.s.startsWith('Killer')).map((x) => x.s.at(-3)), ['3', '4', '5', '6'])
      const popup = noticeBox(ts, false)
      const xs = ctx.fills.flatMap((f) => f.pts.map((p) => p[0])), ys = ctx.fills.flatMap((f) => f.pts.map((p) => p[1]))
      assert.ok(Math.min(...xs) >= popup.x1, `clear of the popup at ${ts}`)
      assert.ok(Math.max(...xs) <= w - 40)
      assert.ok(Math.min(...ys) >= 92, 'under the pause button')
    }
  }
  canvas.setSpace(1280, 800)
})
