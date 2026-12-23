// The match on PushPlay's dedicated game server (apps/game-server in the launcher's repo): the same Sim a
// hosting player's copy runs, with the server as the host, so nobody has the host's head start. The server
// bundles this file and what it imports; nothing here may touch Babylon or the DOM (src/core/ never does).
//
// The room's leader (net.isLeader: its longest-standing player) sets the match up and says when to go again.
// Their copy sends two events the relay's games never see, each with a setupRow (core/room-setup.js):
//   setup     in the room, whenever their choice changes; everyone reads it from net.state.su
//   rematch   on Results: with a new setup, or null for the same match again
// Everything else a copy sends is a report for the Sim ('shot', 'melee', 'nade'…: core/wire.js).
import { Sim } from './core/sim.js'
import { createMap } from './core/map.js'
import { MAPS } from './core/maps.js'
import { setupFrom, setupRow } from './core/room-setup.js'

const maps = {} // each map's collision data, built once for every room

/** The room as the Sim's `net`. Each match gets its own, so a finished one hears no more reports. */
function link(room) {
  return {
    isHost: true,
    state: room.state,
    get inputs() { return room.inputs },
    get players() { return room.players },
    slot: (id) => room.slot(id),
    event: (name, data) => room.event(name, data),
    privateView: (id) => room.privateView(id),
    on: (type, fn) => type === 'event' && (room.data.report = fn)
  }
}

/** Begin a match with a shared row; anything missing or senseless in it becomes Match setup's own default. */
function begin(room, row) {
  const choice = setupFrom(row ?? {})
  room.state.su = setupRow(choice)
  const map = (maps[choice.map] ??= createMap(MAPS[choice.map]))
  room.data.sim = new Sim({ net: link(room), map, mapName: choice.map, teamSize: choice.size, skill: choice.skill, rules: choice.rules })
}

export default {
  minPlayers: 2,
  maxPlayers: 8,
  tickRate: 60,

  start: (room) => begin(room, room.state.su),

  update: (room, dt) => room.data.sim.update(dt),

  event(room, { name, data, from, isLeader }) {
    if (name === 'setup') {
      const choice = isLeader && !room.started && setupFrom(data)
      if (choice) room.state.su = setupRow(choice)
    } else if (name === 'rematch') {
      if (isLeader && room.state.m?.ph === 'results') begin(room, data ?? room.state.su)
    } else room.data.report?.({ name, data, from })
  },

  /** A bot takes over their soldier. */
  leave: (room, id) => room.data.sim?.leave(id)
}
