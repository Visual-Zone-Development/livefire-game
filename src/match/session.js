// A match from this copy's side: which session it runs on (net online, or a LocalSession for Practice
// and the Shooting Range), the host's Sim, and the collision map.
//
//   game.match.startPractice({ map, size, skill, rules })   offline, bots on both teams (rules: rules.js)
//   game.match.startRange()                                 the Shooting Range
//   game.match.startOnline({ map, size, skill, rules })     the lobby started a match: the host runs the sim
//                                                           with its own choice; everyone else follows the view
//   game.match.rematch(choice?)                             the same match again, or (host) with a new choice
//   game.match.followRematch()                              online guest on Results: back in once the host rematches
//   game.match.end() / update(dt)
//
// In a room on the game server (net.hostedByServer) the server is the host and runs the sim (src/server-rules.js),
// so every copy here follows the view, the leader's included: their rematch is a request to the server.
import { Sim, LocalSession } from '../core/sim.js'
import { createMap } from '../core/map.js'
import { MAPS, DEFAULT_MAP } from '../core/maps.js'
import { matchRules } from '../core/rules.js'
import { setupRow } from '../core/room-setup.js'

export class MatchSession {
  constructor(game) {
    this.game = game
    this.session = null // net (online) or a LocalSession
    this.sim = null // the host's match (null on a client)
    this.map = null // collision map for the current match
    this.mapName = ''
    this.lastMatch = null // the arguments of the match in progress, for a rematch
  }

  /** What the host last published (wire.js), as this copy sees it. */
  get view() {
    return this.session?.view
  }
  get myId() {
    return this.session?.me
  }
  /** Your own row in the view. */
  get mine() {
    return this.view?.p?.[this.myId]
  }
  /** Your team's live pings, which the host sends to your team alone (wire.js, net.mine.pg). */
  get pings() {
    return this.session?.mine?.pg ?? {}
  }
  get online() {
    return this.session === this.game.net
  }

  startPractice({ map, size, skill, rules }) {
    this.game.state.mode = 'practice'
    this.#useLocalSession()
    this.#begin(map, size, skill, { rules })
  }

  /** The Shooting Range: you, every gun and the map's dummies; no rounds (sim.js range). */
  startRange() {
    this.game.state.mode = 'range'
    this.#useLocalSession()
    this.#begin('range', 1, 'normal', { range: true })
  }

  /** Online: the lobby starts the match; the host builds the sim, everyone else follows the view. */
  startOnline({ map = DEFAULT_MAP, size = 4, skill = 'normal', rules } = {}) {
    this.game.state.mode = 'online'
    this.session = this.game.net
    this.#begin(map, size, skill, { rules })
  }

  /**
   * The same match again, or with a new choice ({ map, size, skill, rules }: the host's Change setup).
   * Practice gets a fresh local session; online, only the host runs one and the others follow it.
   */
  rematch(choice = null) {
    const next = choice ? [choice.map, choice.size, choice.skill, { rules: choice.rules }] : this.lastMatch
    if (this.game.state.mode === 'practice') {
      this.#useLocalSession()
      this.#begin(...next)
    } else if (this.game.net.isHost) this.#begin(...next)
    else if (this.game.net.hostedByServer && this.game.net.isLeader) {
      this.game.net.event('rematch', choice && setupRow(choice)) // null: the setup the room already has
    }
  }

  /**
   * Online, a guest on Results: once the host has started the rematch (the match left its results
   * phase), clear the last match on this copy and play. True when it did.
   */
  followRematch() {
    const { state, net } = this.game
    const phase = this.view?.m?.ph
    if (state.mode !== 'online' || net.isHost || !phase || phase === 'results') return false
    this.#reset()
    state.screen = 'playing'
    state.resumeTo = 'playing'
    this.game.world.setMode('match')
    return true
  }

  end() {
    const { game } = this
    if (game.state.mode === 'online') game.net.disconnect()
    this.session = null
    this.sim = null
    game.world.setMode('backdrop')
    game.controls.release()
  }

  /** Online, the match ended or the connection dropped: back to the lobby. */
  backToLobby() {
    const { state, world } = this.game
    if (state.mode !== 'online') return
    if (state.screen === 'playing' || state.screen === 'paused' || state.screen === 'results' || state.screen === 'setup') {
      this.sim = null
      world.setMode('backdrop')
      state.screen = 'lobby'
    }
  }

  /**
   * Show a map and load its rules. The world is always told (it skips a map it already shows): the
   * title screen and Match setup's preview switch the world's map on their own, so it can differ from
   * the game's (issue #3: the rules ran on one map while another was drawn, and you spawned outside it).
   */
  useMap(name) {
    this.game.world.setMap(name)
    if (this.mapName === name && this.map) return
    this.mapName = name
    this.map = createMap(MAPS[name])
  }

  /**
   * Each frame: the host keeps the match running whatever screen it's on (pause can't stop an online
   * match; Practice does pause, since nobody else is waiting).
   */
  update(dt) {
    const { state } = this.game
    const practicePaused = state.mode !== 'online' && (state.screen !== 'playing' || this.game.world?.loading)
    if (this.sim && this.session?.isHost && !practicePaused) this.sim.update(dt)
    this.session?.update?.()
    if (!practicePaused) this.game.feedback.milestones.update(this.view?.m, dt)
  }

  #useLocalSession() {
    this.session = new LocalSession()
    // Listen before the sim starts, so its first events (the spawn, "Round 1") are heard, as online.
    this.session.on('event', (e) => this.game.events.handle(e))
  }

  /** Forget the last match on this copy: medals, your soldier, feedback, pings and the others' bodies. */
  #reset() {
    const { game } = this
    game.tally.reset()
    game.player.newMatch()
    game.feedback.reset()
    game.pings.reset()
    game.others.reset()
  }

  #begin(name, size = 4, skill = 'normal', { range = false, rules } = {}) {
    const { game } = this
    this.lastMatch = [name, size, skill, { range, rules }]
    this.useMap(name)
    this.#reset()
    const ruleSet = rules ?? matchRules()
    // Online, the room keeps the setup the match runs with (wire.js su), so a rematch with a new one reaches everyone.
    if (this.online && this.session.isHost) this.session.state.su = setupRow({ mode: ruleSet.mode, map: name, size, skill, rules: ruleSet })
    if (this.session.isHost) this.sim = new Sim({ net: this.session, map: this.map, mapName: name, teamSize: size, skill, range, rules: ruleSet })
    game.state.screen = 'playing'
    game.state.resumeTo = 'playing'
    game.world.setMode('match')
  }
}
