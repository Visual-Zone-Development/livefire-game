// Team Deathmatch's milestones: when each is called, and where its line may be drawn.
import test from 'node:test'
import assert from 'node:assert/strict'
import { MILESTONE, Milestones } from '../src/match/milestones.js'
import { drawMilestone, milestoneBand, milestoneBox, milestoneTitle } from '../src/hud/milestone.js'
import { SCORE } from '../src/hud/scoreboard.js'
import { spectatingTop } from '../src/hud/splash.js'
import * as canvas from '../src/hud/canvas.js'

const view = (more = {}) => ({ md: 'tdm', ph: 'live', sc: [0, 0], lim: 25, t: 300, ...more })
const started = () => {
  const q = new Milestones()
  q.update(view(), 0.1)
  return q
}

test('each team is called once, five kills from the limit, whatever the limit is', () => {
  for (const lim of [15, 25, 40, 50, 60]) {
    const q = new Milestones()
    q.update(view({ lim }), 0.1)
    q.update(view({ lim, sc: [lim - 6, 0] }), 0.1)
    assert.equal(q.now, null)
    q.update(view({ lim, sc: [lim - 5, 0] }), 0.1)
    assert.deepEqual([q.now.id, q.now.team], ['limit', 0])
    q.update(view({ lim, sc: [lim - 4, 0] }), MILESTONE.show)
    assert.equal(q.now, null, 'the next kill does not call it again')
  }
})

test('a blast that jumps past five to go is still called', () => {
  const q = started()
  q.update(view({ sc: [0, 19] }), 0.1)
  q.update(view({ sc: [0, 21] }), 0.1)
  assert.equal(q.now.team, 1)
  assert.equal(milestoneTitle(q.now, view({ sc: [0, 21] }), 'red'), 'ENEMY TEAM · 4 TO WIN')
})

test('the final minute is called once, as the clock passes 1:00', () => {
  const q = started()
  q.update(view({ t: 60.1 }), 0.1)
  assert.equal(q.now, null)
  q.update(view({ t: 59.9 }), 0.1)
  assert.equal(q.now.id, 'time')
  q.update(view({ t: 56 }), MILESTONE.show)
  assert.equal(q.now, null)
})

test('milestones in the same moment show one after the other, the clock first', () => {
  const q = started()
  const m = view({ sc: [20, 20], t: 59.9 })
  const seen = []
  for (let i = 0; i < 4; i++) {
    q.update(m, i ? MILESTONE.show : 0.1)
    seen.push(q.now && (q.now.id === 'time' ? 'time' : q.now.team))
  }
  assert.deepEqual(seen, ['time', 0, 1, null])
})

test('the match ending drops the one showing and any still waiting, and a rematch starts afresh', () => {
  const q = started()
  q.update(view({ sc: [20, 20] }), 0.1)
  q.update(view({ ph: 'over', sc: [25, 20] }), 0.1)
  assert.equal(q.now, null)
  q.update(view({ ph: 'pre' }), 0.1)
  q.update(view(), 0.1)
  assert.equal(q.now, null)
  q.update(view({ sc: [20, 0] }), 0.1)
  assert.equal(q.now.team, 0)
})

test('joining late does not call what already happened', () => {
  const q = new Milestones()
  q.update(view({ sc: [22, 3], t: 40 }), 0.1)
  assert.equal(q.now, null)
  q.update(view({ sc: [22, 20], t: 30 }), 0.1)
  assert.equal(q.now.team, 1, 'what comes next still is')
})

test('Breakout and the range have none', () => {
  for (const other of [{ md: 'elimination' }, { md: 'elimination', range: 1 }]) {
    const q = new Milestones()
    q.update(view({ ...other, lim: 7 }), 0.1)
    q.update(view({ ...other, lim: 7, sc: [6, 0], t: 30 }), 0.1)
    assert.equal(q.now, null)
  }
  assert.doesNotThrow(() => new Milestones().update(undefined, 0.1))
})

test('the words name your side, and follow the score while they show', () => {
  const n = { id: 'limit', team: 0, t: 2 }
  assert.equal(milestoneTitle(n, view({ sc: [20, 0] }), 'red'), 'YOUR TEAM · 5 TO WIN')
  assert.equal(milestoneTitle(n, view({ sc: [21, 0] }), 'blue'), 'ENEMY TEAM · 4 TO WIN')
  assert.equal(milestoneTitle({ id: 'time', t: 2 }, view(), 'red'), 'ONE MINUTE LEFT')
})

test('at every text size and screen the line clears the score, the pickup prompt and the respawn band', (t) => {
  t.after(() => canvas.setSpace(1280, 800))
  for (const [w, h] of [[1280, 800], [1422, 800], [1280, 960]]) {
    canvas.setSpace(w, h)
    for (const ts of [1, 1.25, 1.5]) {
      const band = milestoneBand(ts)
      assert.ok(band.y0 >= canvas.H - 210, `under the prompt at ${ts}`)
      for (const n of [{ id: 'time' }, { id: 'limit', team: 0 }, { id: 'limit', team: 1 }]) {
        const box = milestoneBox(n, ts)
        if (n.id === 'time') assert.ok(box.x1 < canvas.CX + SCORE.gap - 112, `the clock's box clears the bars at ${ts}`)
        assert.ok(band.y1 < box.y0, `the box clears the line at ${ts}`)
        assert.ok(box.y1 < canvas.H && box.y0 < SCORE.y - (SCORE.num * ts) / 2)
      }
      for (const s of [{}, { hint: 'x' }, { seconds: 3, wait: 5 }, { seconds: 3, wait: 5, hint: 'x' }]) assert.ok(milestoneBand(ts, s).y1 < spectatingTop(s))
    }
    const red = milestoneBox({ id: 'limit', team: 0 }), blue = milestoneBox({ id: 'limit', team: 1 })
    assert.ok(red.x1 < milestoneBox({ id: 'time' }).x0 && blue.x0 > milestoneBox({ id: 'time' }).x1)
  }
})

test('with Reduced shake the line is simply there; without it, it opens', () => {
  const drawn = (reduced) => {
    const alphas = []
    const ctx = { save() {}, restore() {}, fillRect() {}, strokeRect() {}, strokeText() {}, measureText: () => ({ width: 200 }), createLinearGradient: () => ({ addColorStop() {} }), fillText() { alphas.push(ctx.globalAlpha) } }
    drawMilestone(ctx, { milestone: { id: 'time', t: MILESTONE.show }, live: true, reduced, m: view(), myTeam: 'red' })
    return alphas[0]
  }
  assert.equal(drawn(true), 1)
  assert.equal(drawn(false), 0)
})
