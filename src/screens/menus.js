// Every menu outside the match: what's on each, and where it sits. The kit's menu.js handles input
// and layout; hud/ui.js draws them in the cover-art style (screens.js).
import { createMenu } from '../menu.js'
import { input } from '../input.js'
import { createSettingsScreen } from '../settings.js'
import { TUNING } from '../core/tuning.js'
import { PAD_DEFAULTS } from '../core/aim.js'
import { MatchSetup } from './match-setup.js'
import { setupLook, settingsLook } from './menu-layout.js'
import { PREVIEW_TOP } from './reticle-preview.js'
import { W } from '../hud/canvas.js'

/** Menus sit in a column on the left, over the title shot's open side. */
export const LEFT = 80
export const column = (width) => ({ x: LEFT + width / 2, width, height: 58, gap: 10 })

/** Where match setup's menu and its map panel start (px from the top). */
export const SETUP_TOP = 210

/** One line about the selected title item, under the menu. */
export const TITLE_DESC = {
  play: 'Team up with friends for a 4v4 online match.',
  practice: 'Pick the mode, map, team size and rules, then play',
  range: 'Try every gun on target dummies, with no clock',
  howto: 'The controls for the device in your hands',
  settings: 'Sound, controls, look speed and graphics',
  'quit-to-library': 'Back to your games'
}

/** A page of up to ten value rows: a little tighter than the main menus, so Back clears the hints. */
export const tallColumn = (width) => ({ ...column(width), height: 50, gap: 5, y: 158 })
/** Match setup's preset tabs, across the top of its rows (y: under the title). */
export const presetTabs = (y) => ({ x: LEFT, y, w: 240, h: 44, gap: 10 })
/** Match setup's rows: up to nine of them beside the map panel. */
export const setupColumn = () => ({ ...column(440), look: setupLook, y: SETUP_TOP, tabs: presetTabs(148) })

/**
 * The results screen's buttons, bottom right as on the design canvas. Their place follows the
 * screen's right edge, and a kit menu can't be moved, so game.js builds a new one when the window
 * changes shape.
 */
export function resultsMenu() {
  return createMenu(
    [
      { id: 'rematch', label: 'Rematch' },
      { id: 'setup', label: 'Change setup' }, // Practice only: game.js greys it out online
      { id: 'title', label: 'Quit to title' }
    ],
    { ...column(360), x: W - 96 - 180, y: 562, height: 50, gap: 3 }
  )
}

export function createMenus({ settings, audio }) {
  const options = { ...column(480), height: 62, gap: 2 }
  const title = createMenu(
    [
      // PushPlay's check needs an online game's first item to open the lobby.
      { id: 'play', label: 'Play online' },
      { id: 'practice', label: 'Play vs bots' },
      { id: 'range', label: 'Shooting range' },
      { id: 'howto', label: 'How to play' },
      { id: 'settings', label: 'Settings' }
    ],
    { ...options, y: 268 }
  )
  // Play vs bots: the mode, map, teams, bots and the mode's rules (match-setup.js). Narrow enough to
  // leave the right side for the map panel (setup-panel.js), and tight enough for nine rows.
  const setup = new MatchSetup({ saved: settings.data, layout: setupColumn() })
  const pause = createMenu(
    [
      { id: 'resume', label: 'Resume' },
      { id: 'howto', label: 'How to play' },
      { id: 'settings', label: 'Settings' },
      { id: 'title', label: 'Quit to title' }
    ],
    { ...options, y: 316 }
  )
  const results = resultsMenu()
  const settingsScreen = createSettingsScreen({
    settings,
    audio,
    x: LEFT + 340,
    y: 214,
    width: 680,
    extra: [
      { id: 'quality', label: 'Graphics', type: 'choice', value: settings.data.quality, options: [{ value: 'high', label: 'High' }, { value: 'low', label: 'Low (Performance)' }] },
      { id: 'controls', label: 'Controls' }, // opens the Controls page (all of it doesn't fit on one screen)
      ...(audio.ctx ? [{ id: 'restartAudio', label: 'Restart audio' }] : []) // by hand, for browsers that don't report gaps
    ]
  })
  settingsScreen.menu.place({ look: settingsLook })
  // The Controls and Controller pages: values land in settings.data and are saved on Back, like the kit's settings.
  const item = (it) => ({
    ...it,
    value: settings.data[it.id] ?? it.value,
    onChange: (v) => {
      settings.data[it.id] = v
      it.onChange?.(v)
    }
  })
  const speed = (id, label, value = 5) => item({ id, label, type: 'range', value, min: 1, max: 10, step: 1, format: (v) => `${v}` })
  const holdOrToggle = (id, label, value = false) => item({ id, label, type: 'choice', value, options: [{ value: true, label: 'Toggle' }, { value: false, label: 'Hold' }] })
  const controls = createMenu(
    [
      speed('look', 'Mouse / key look speed'),
      speed('lookY', 'Up and down speed'),
      item({ id: 'fov', label: 'Field of view', type: 'range', value: TUNING.look.fov, min: 65, max: 110, step: 1, format: (v) => `${v}°` }),
      item({ id: 'invert', label: 'Invert look', type: 'toggle', value: false }),
      holdOrToggle('crouchToggle', 'Crouch'),
      holdOrToggle('zoomToggle', 'Zoom'),
      holdOrToggle('keySprintToggle', 'Keyboard sprint'), // a controller's own is on its page
      { id: 'reticle', label: 'Reticle' }, // opens the Reticle page
      { id: 'controller', label: 'Controller' }, // opens the Controller page
      { id: 'back', label: 'Back' }
    ],
    tallColumn(680)
  )
  // How large the reticle draws and how dark its outline is, beside a live preview (reticle-preview.js).
  const reticle = createMenu(
    [
      item({ id: 'reticleSize', label: 'Size', type: 'choice', value: 'normal', options: [{ value: 'normal', label: 'Normal' }, { value: 'large', label: 'Large' }, { value: 'xl', label: 'Extra large' }] }),
      item({ id: 'reticleOutline', label: 'Outline', type: 'choice', value: 'normal', options: [{ value: 'normal', label: 'Normal' }, { value: 'strong', label: 'Strong' }] }),
      { id: 'reset', label: 'Reset to normal' },
      { id: 'back', label: 'Back' }
    ],
    { ...column(400), y: PREVIEW_TOP, height: 56, gap: 4 }
  )
  // Everything the stick does (aim.js padLookRates, stickShape and aimAssist read these).
  const controller = createMenu(
    [
      speed('padLook', 'Look speed: across', PAD_DEFAULTS.padLook),
      speed('padLookY', 'Look speed: up and down', PAD_DEFAULTS.padLookY),
      speed('padZoomLook', 'Look speed: zoomed', PAD_DEFAULTS.padZoomLook),
      item({ id: 'padAccel', label: 'Look acceleration', type: 'choice', value: PAD_DEFAULTS.padAccel, options: [{ value: 'off', label: 'Off' }, { value: 'low', label: 'Low' }, { value: 'normal', label: 'Normal' }, { value: 'high', label: 'High' }] }),
      item({ id: 'deadzone', label: 'Stick dead zone', type: 'range', value: PAD_DEFAULTS.deadzone, min: 0, max: 25, step: 1, format: (v) => `${v}%` }),
      item({ id: 'aimAssist', label: 'Aim assist', type: 'toggle', value: true }),
      holdOrToggle('sprintToggle', 'Sprint', true),
      item({ id: 'rumble', label: 'Rumble', type: 'toggle', value: true }),
      // Auto: input.js asks which button is A on a controller that could have it either way (an 8BitDo in its Switch mode).
      item({ id: 'faceButtons', label: 'Swap A/B and X/Y', type: 'choice', value: 'auto', options: [{ value: 'auto', label: 'Auto' }, { value: 'off', label: 'Off' }, { value: 'on', label: 'On' }], onChange: (v) => input.setFaceButtons(v) }),
      { id: 'back', label: 'Back' }
    ],
    tallColumn(680)
  )
  return { title, setup, pause, results, settingsScreen, controls, reticle, controller }
}

/** The Reticle page's Reset: both rows back to Normal, as if the player had changed them. */
export function resetReticle(menu) {
  for (const it of menu.items) {
    if (it.type !== 'choice') continue
    it.value = 'normal'
    it.onChange(it.value)
  }
}
