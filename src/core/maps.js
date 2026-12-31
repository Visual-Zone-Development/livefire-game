// The maps, from the floor plans that concept/maps/build_plans.py writes (the only source of map
// geometry; the Blender script reads the same files).
import bastion from '../../concept/maps/bastion.json'
import atrium from '../../concept/maps/atrium.json'
import drillyard from '../../concept/maps/drillyard.json'
import circuit from '../../concept/maps/circuit.json'
import grid from '../../concept/maps/grid.json'
import relay from '../../concept/maps/relay.json'
import range from '../../concept/maps/range.json'

export const MAPS = { relay, bastion, circuit, atrium, drillyard, grid, range } // MAP_NAMES (map-names.js) lists the ones you can pick for a match; the range has its own menu item
export { MAP_INFO, MAP_NAMES, DEFAULT_MAP, matchMap, mapsFor, mapPlays, teamSizes, mapTag } from './map-names.js'
