// The Play online screen in the menus' own style (hud/ui.js): the kit's lobby.js does the same job but
// draws centred plain text, and it's a kit file (no edits), so this is our own screen over the same net
// calls. It works with a controller, keyboard, mouse or touch (the kit's createMenu handles all of them).
//
//   const online = new LobbyScreen({ net, input, settings })
//   online.open()                              from the title
//   online.matchChoice()                       what the host set the match up as (match-setup.js); a guest
//                                              reads it from the room (core/room-setup.js, net.state.su)
//   online.reloadSetup()                       the host changed the setup elsewhere (Change setup after a match)
//   const r = online.update(dt)                'start' (the match began) | 'back' | null
//   online.draw(ctx, W, H, { left, prompts })  prompts: the game's prompt-bar drawer
//
// PushPlay's build check plays two copies with nobody at the controls (window.__kitNetTest): game.js
// hands that run to the kit's lobby, whose auto quick-match and auto-start the check relies on.
import { createMenu } from '../menu.js'
import { header, drawMenu, drawTabs, panel, slant, UI } from '../hud/ui.js'
import { font } from '../hud/canvas.js'
import { column, presetTabs, tallColumn } from './menus.js'
import { clockLine, presetHint } from './presets.js'
import { MatchSetup } from './match-setup.js'
import { setupRow, setupFrom, setupLines } from '../core/room-setup.js'

const MENU_DESC = {
  quick: 'Join the first open game, or open one if there is none',
  host: 'Open a room and wait for friends to join it',
  join: 'Pick one of the open games'
}
const REFRESH_EVERY = 2000 // ms between refreshes of the open games
const ROOMS_SHOWN = 6

const at = (width, y, extra = {}) => ({ ...column(width), height: 54, gap: 4, y, ...extra })

/** A line of quiet text under a menu. */
function note(ctx, text, x, y, color = UI.quiet) {
  ctx.save()
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  ctx.font = font(600, 22)
  ctx.fillStyle = color
  ctx.fillText(text, x, y)
  ctx.restore()
}

export class LobbyScreen {
  constructor({ net, input, settings }) {
    this.net = net
    this.input = input
    this.settings = settings
    // The host sets the match up in the room (the mode, map, teams, bots and rules) and shares it in the
    // room's state, so the others see it change as the host picks (room-setup.js).
    this.setup = null
    this.shared = '' // the setup last sent to the game server, and its room (#shareSetup)
    this.reloadSetup()
    this.page = 'menu' // menu | browse | rules (the room and the connecting / error states come from net)
    this.started = false
    this.refreshedAt = 0
    this.roomsKey = ''
    this.mainMenu = createMenu(
      [
        { id: 'quick', label: 'Quick match' },
        { id: 'host', label: 'Host a game' },
        { id: 'join', label: 'Join a game' },
        { id: 'back', label: 'Back' }
      ],
      at(440, 300)
    )
    this.errorMenu = createMenu([{ id: 'retry', label: 'Try again' }, { id: 'back', label: 'Back' }], at(440, 360))
    this.waitMenu = createMenu([{ id: 'cancel', label: 'Cancel' }], at(440, 360))
    this.roomMenu = null
    this.roomMenuKey = ''
    this.browseMenu = createMenu([{ id: 'back', label: 'Back' }], at(560, 300))
  }

  /** Which page shows: 'room', 'connecting', 'error', 'browse' or 'menu'. */
  get screen() {
    const net = this.net
    if (net.room) return this.page === 'rules' && net.isLeader ? 'rules' : 'room'
    if (this.page === 'rules') this.page = 'menu' // the room is gone
    if (net.status === 'connecting') return 'connecting'
    if (net.status === 'error') return 'error'
    return this.page
  }

  get activeMenu() {
    switch (this.screen) {
      case 'room': return this.roomMenu
      case 'rules': return this.setup.menu
      case 'browse': return this.browseMenu
      case 'error': return this.errorMenu
      case 'connecting': return this.waitMenu
      default: return this.mainMenu
    }
  }

  open() {
    this.page = 'menu'
    this.started = false
    this.net.error = ''
    this.mainMenu.select('quick')
  }

  /** Build the host's setup rows from the saved settings (again, after Change setup saved new ones). */
  reloadSetup() {
    this.setup = new MatchSetup({ saved: this.settings.data, layout: { ...tallColumn(600), y: 206, tabs: presetTabs(138) }, first: null, last: { id: 'back', label: 'Done' } })
  }

  update(dt = 1 / 60) {
    this.#shareSetup()
    if (this.net.status === 'playing') {
      if (this.started) return null
      this.started = true
      return 'start'
    }
    this.started = false // a match ended: the next one starts again
    switch (this.screen) {
      case 'connecting':
        return this.#updateConnecting(dt)
      case 'error':
        return this.#updateError(dt)
      case 'room':
        return this.#updateRoom(dt)
      case 'rules':
        return this.#updateRules(dt)
      case 'browse':
        return this.#updateBrowse(dt)
      default:
        return this.#updateMenu(dt)
    }
  }

  /**
   * The leader shares its setup while the room is open. As the host, it writes the state (only changes go
   * out: net.js sends diffs); on the game server it asks the server to (server-rules.js), once per change.
   */
  #shareSetup() {
    const net = this.net
    if (!net.isLeader || net.status !== 'room') return void (this.shared = '')
    const row = setupRow(this.setup.choice())
    if (net.isHost) return void (net.state.su = row)
    const key = `${net.room} ${JSON.stringify(row)}`
    if (key === this.shared) return
    this.shared = key
    net.event('setup', row)
  }

  draw(ctx, W, H, { left, prompts }) {
    const page = this.screen
    if (page === 'connecting') {
      header(ctx, left, 120, { eyebrow: 'Online', title: 'Play online', sub: 'Connecting…', size: 72 })
      drawMenu(ctx, this.waitMenu)
      prompts([['a', 'Choose'], ['b', 'Cancel']])
    } else if (page === 'error') {
      header(ctx, left, 120, { eyebrow: 'Online', title: 'Play online', sub: this.net.error || 'Something went wrong.', size: 72 })
      drawMenu(ctx, this.errorMenu)
      prompts([['a', 'Choose'], ['b', 'Back']])
    } else if (page === 'room') this.#drawRoom(ctx, W, left, prompts)
    else if (page === 'rules') {
      header(ctx, left, 56, { eyebrow: `Room ${this.net.room} · ${this.setup.mapNote()}`, title: 'Match settings', size: 60 })
      drawTabs(ctx, this.setup.tabRects(), this.setup.preset)
      drawMenu(ctx, this.setup.menu, { font: font(700, 24) })
      prompts([...presetHint(this.input), ['left', 'Change'], ['b', 'Done']])
    }
    else if (page === 'browse') this.#drawBrowse(ctx, H, left, prompts)
    else {
      header(ctx, left, 120, { eyebrow: 'Online', title: 'Play online', sub: 'Up to four against four. Bots fill the empty places.', size: 72 })
      drawMenu(ctx, this.mainMenu, { desc: MENU_DESC })
      if (this.net.error) note(ctx, this.net.error, left + 4, H - 130, UI.accent)
      prompts([['a', 'Choose'], ['b', 'Back']])
    }
  }

  // ---- each page's input --------------------------------------------------------------------------

  #updateConnecting(dt) {
    const c = this.waitMenu.update(this.input, dt)
    return c === 'cancel' || c === 'back' ? this.#leave() : null
  }

  #updateError(dt) {
    const c = this.errorMenu.update(this.input, dt)
    if (c === 'back') return this.#leave()
    if (c === 'retry') {
      this.net.error = ''
      this.net.status = 'idle'
      this.page = 'menu'
    }
    return null
  }

  #updateRoom(dt) {
    const net = this.net
    const c = this.#roomActions().update(this.input, dt)
    if (c === 'start' && net.isLeader && net.players.length >= net.minPlayers) net.start()
    if (c === 'rules' && net.isLeader) this.page = 'rules'
    if (c === 'leave' || c === 'back') net.leave()
    return null
  }

  /** The host's match settings: Done (or Back) returns to the room and remembers them. */
  #updateRules(dt) {
    if (this.setup.update(this.input, dt) === 'back') {
      this.setup.saveTo(this.settings.data)
      this.settings.save?.()
      this.page = 'room'
    }
    return null
  }

  /** What the host set up: the map, team size, bots and rules its match starts with. */
  matchChoice() {
    return this.net.isLeader ? this.setup.choice() : this.roomChoice() ?? this.setup.choice()
  }

  /** The setup the host is sharing, as this copy sees it; null until it arrives. */
  roomChoice() {
    return setupFrom(this.net.view?.su ?? this.net.state?.su)
  }

  #updateBrowse(dt) {
    const net = this.net
    const t = performance.now()
    if (t - this.refreshedAt > REFRESH_EVERY && net.status === 'online') {
      this.refreshedAt = t
      net.refresh()
    }
    const c = this.#browseRows().update(this.input, dt)
    if (c === 'back') {
      this.page = 'menu'
      this.mainMenu.select('join')
    } else if (c?.startsWith('room:')) void net.join(c.slice(5))
    return null
  }

  #updateMenu(dt) {
    const net = this.net
    const c = this.mainMenu.update(this.input, dt)
    if (c) net.error = ''
    if (c === 'quick') void net.quickMatch()
    if (c === 'host') void net.host()
    if (c === 'join') {
      this.page = 'browse'
      this.refreshedAt = 0
      this.roomsKey = '-'
      void net.connect()
    }
    return c === 'back' ? this.#leave() : null
  }

  #leave() {
    this.net.disconnect()
    this.page = 'menu'
    return 'back'
  }

  // ---- menus that change with the room ------------------------------------------------------------

  /** The room's actions: Start (the host, once enough have joined) and Leave. */
  #roomActions() {
    const net = this.net
    const ready = net.players.length >= net.minPlayers
    const key = `${net.isLeader}:${ready}`
    if (this.roomMenu && key === this.roomMenuKey) return this.roomMenu
    this.roomMenuKey = key
    const items = net.isLeader ? [{ id: 'start', label: 'Start match', disabled: !ready }, { id: 'rules', label: 'Match settings' }, { id: 'leave', label: 'Leave room' }] : [{ id: 'leave', label: 'Leave room' }]
    this.roomMenu = createMenu(items, at(440, 300))
    return this.roomMenu
  }

  /** The open games as menu rows (rebuilt when the list changes, keeping the selected room). */
  #browseRows() {
    const rooms = this.net.rooms
    const key = rooms.map((r) => `${r.id}:${r.players}`).join(',')
    if (key === this.roomsKey) return this.browseMenu
    this.roomsKey = key
    const keep = this.browseMenu.selected?.id
    const items = rooms.slice(0, ROOMS_SHOWN).map((r) => ({ id: `room:${r.id}`, label: `Room ${r.id}`, count: `${r.players} / ${r.max}` }))
    items.push({ id: 'back', label: 'Back' })
    this.browseMenu = createMenu(items, at(560, 300))
    if (keep && keep !== 'back') this.browseMenu.select(keep) // otherwise the first room, once there are any
    return this.browseMenu
  }

  // ---- drawing ------------------------------------------------------------------------------------

  #drawRoom(ctx, W, left, prompts) {
    const net = this.net
    const ready = net.players.length >= net.minPlayers
    const sub = net.status === 'reconnecting' ? 'Reconnecting…' : net.isLeader ? (ready ? 'Start when everyone is in' : 'Waiting for someone to join') : 'Waiting for the host to start'
    header(ctx, left, 120, { eyebrow: `Room ${net.room}`, title: net.isLeader ? 'Your room' : 'In a room', sub, size: 72 })
    const actions = this.#roomActions()
    drawMenu(ctx, actions)
    this.#drawPlayers(ctx, W)
    // how others get in, under the actions
    const last = actions.rect(actions.items.length - 1)
    // the match: the host's own choice, or the one the host is sharing (live, as the host changes it)
    const choice = net.isLeader ? this.setup.choice() : this.roomChoice()
    const [what, how] = choice ? setupLines(choice) : ['The host picks the mode, map and bots', '']
    note(ctx, what, left + 4, last.y + last.h + 40, UI.ink)
    if (how) note(ctx, how, left + 4, last.y + last.h + 72, UI.ink)
    if (choice) note(ctx, clockLine(choice), left + 4, last.y + last.h + 104, UI.ink)
    note(ctx, `Friends can join with Quick match, or Join a game → Room ${net.room}`, left + 4, last.y + last.h + 148)
    prompts(net.isLeader && ready ? [['a', 'Choose'], ['b', 'Leave']] : [['b', 'Leave']])
  }

  #drawBrowse(ctx, H, left, prompts) {
    const net = this.net
    const menu = this.#browseRows()
    header(ctx, left, 120, { eyebrow: 'Online', title: 'Open games', sub: net.rooms.length ? 'Pick a room to join' : 'Looking for open games…', size: 72 })
    drawMenu(ctx, menu)
    // each room's head count, right-aligned on its row
    ctx.save()
    ctx.textBaseline = 'middle'
    ctx.textAlign = 'right'
    ctx.font = font(700, 24)
    menu.items.forEach((it, i) => {
      if (!it.count) return
      const r = menu.rect(i)
      ctx.fillStyle = it === menu.selected ? UI.dark : UI.quiet
      ctx.fillText(it.count, r.x + r.w - 65, r.y + r.h / 2 + 1)
    })
    ctx.restore()
    if (!net.rooms.length) {
      const last = menu.rect(menu.items.length - 1)
      note(ctx, 'No open games yet. Go back and host one, or try Quick match.', left + 4, last.y + last.h + 40)
    }
    if (net.error) note(ctx, net.error, left + 4, H - 130, UI.accent)
    prompts([['a', 'Join'], ['b', 'Back']])
  }

  /** The room's players on a glass panel to the right: one angled row each, then the open places. */
  #drawPlayers(ctx, W) {
    const net = this.net
    const x = 700, y = 120, w = Math.min(500, W - x - 60), rowH = 44, gap = 8
    const rows = net.maxPlayers
    panel(ctx, x, y, w, 70 + rows * (rowH + gap) + 12)
    ctx.save()
    ctx.textBaseline = 'middle'
    ctx.textAlign = 'left'
    ctx.font = font(700, 22)
    ctx.letterSpacing = '4px'
    ctx.fillStyle = UI.quiet
    ctx.fillText('PLAYERS', x + 28, y + 36)
    ctx.textAlign = 'right'
    ctx.fillStyle = UI.ink
    ctx.fillText(`${net.players.length} / ${net.maxPlayers}`, x + w - 28, y + 36)
    for (let i = 0; i < rows; i++) {
      const id = net.players[i]
      const ry = y + 70 + i * (rowH + gap)
      const rx = x + 22, rw = w - 56
      slant(ctx, rx, ry, rw, rowH, 0)
      if (id) this.#drawPlayerRow(ctx, id, i, rx, ry, rw, rowH)
      else {
        ctx.setLineDash([6, 6])
        ctx.strokeStyle = UI.line
        ctx.lineWidth = 1.5
        ctx.stroke()
        ctx.setLineDash([])
        ctx.textAlign = 'left'
        ctx.letterSpacing = '1px'
        ctx.font = font(600, 20)
        ctx.fillStyle = UI.quiet
        ctx.fillText('Open place · a bot plays here', rx + 26, ry + rowH / 2 + 1)
      }
    }
    ctx.restore()
  }

  /** One player's row: you in white with the accent edge, others on glass; 'away' if their tab is hidden. */
  #drawPlayerRow(ctx, id, i, rx, ry, rw, rowH) {
    const me = id === this.net.me
    const away = this.net.away?.includes(id)
    ctx.fillStyle = me ? 'rgba(244,246,250,0.94)' : 'rgba(10,15,24,0.55)'
    ctx.fill()
    if (me) {
      ctx.fillStyle = UI.accent
      slant(ctx, rx, ry, 8, rowH, 0)
      ctx.fill()
    } else {
      ctx.strokeStyle = UI.line
      ctx.lineWidth = 1.5
      ctx.stroke()
    }
    ctx.globalAlpha = away ? 0.5 : 1
    ctx.textAlign = 'left'
    ctx.letterSpacing = '2px'
    ctx.font = font(700, 22)
    ctx.fillStyle = me ? UI.dark : UI.ink
    ctx.fillText(`${i === 0 ? 'HOST' : `PLAYER ${i + 1}`}${me ? '  (YOU)' : ''}`, rx + 26, ry + rowH / 2 + 1)
    if (away) {
      ctx.textAlign = 'right'
      ctx.font = font(600, 20)
      ctx.fillText('away', rx + rw - 18, ry + rowH / 2 + 1)
    }
    ctx.globalAlpha = 1
  }
}
