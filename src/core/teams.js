// The two teams. Red starts at -x, Blue at +x; scores and counts are [red, blue] arrays.
export const TEAMS = ['red', 'blue']
export const TEAM_COLORS = { red: '#ff5a3c', blue: '#2f6bff' } // armour and trim
export const TEAM_TEXT = { red: '#ff5a3c', blue: '#5f8dff' } // text and marks on the dark HUD (Blue lifted to read)

/** 0 for Red, 1 for Blue: the index into [red, blue] arrays. */
export const teamIndex = (team) => (team === 'red' ? 0 : 1)
export const enemyTeam = (team) => (team === 'red' ? 'blue' : 'red')
/** The way a team faces at its spawn: Red looks toward +x, Blue toward -x. */
export const spawnYaw = (team) => (team === 'red' ? Math.PI / 2 : -Math.PI / 2)
