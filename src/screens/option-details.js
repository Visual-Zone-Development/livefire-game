import { font, W } from '../hud/canvas.js'
import { section, UI } from '../hud/ui.js'

const help = {
  master: 'Change the volume of all game audio together.',
  music: 'Adjust the music independently of gunfire, footsteps and other sound effects.',
  sfx: 'Change the volume of weapons, movement and menu sounds.',
  reducedShake: 'Soften camera shake from impacts and explosions.',
  textScale: 'Adjust the size of text in the combat HUD and on the match results.',
  quality: 'Use Low for smoother play on less powerful hardware. High enables additional lighting effects.',
  controls: 'Adjust look speed, field of view and controller settings.',
  look: 'Adjust how fast you turn left and right with the mouse or keyboard.',
  lookY: 'Adjust how fast you look up and down with the mouse or keyboard.',
  fov: 'A wider view shows more of the arena and makes distant targets appear smaller.',
  invert: 'Reverse the vertical direction of your aim.',
  reticle: 'Make the reticle larger or give it a darker outline, and see it on light and dark.',
  controller: 'Fine-tune stick response, aim assist and button layout.',
  padLook: 'Adjust horizontal aim speed on the right stick.',
  padLookY: 'Adjust vertical aim speed on the right stick.',
  padZoomLook: 'Set the stick sensitivity while zoomed in.',
  padAccel: 'Increase turning speed when you push the stick to its edge.',
  deadzone: 'Raise this if your view drifts with the stick at rest.',
  aimAssist: 'Help the right stick track targets near your reticle.',
  crouchToggle: 'Hold crouch, or press once to crouch and again to stand. Works on every device.',
  zoomToggle: 'Hold zoom, or press once to zoom in and again to zoom out. Works on every device.',
  keySprintToggle: 'Hold the sprint key, or press it once to run until you stop.',
  sprintToggle: 'Choose whether to hold the sprint button or press it once.',
  rumble: 'Enable vibration on compatible controllers.',
  faceButtons: 'Change the face button layout if your controller has A on the right.',
  restartAudio: 'Start the sound again if it has cut out.',
  back: 'Save changes and return to the previous screen.'
}

const wave = [
  6, 11, 22, 18, 9, 31, 42, 29, 19, 36, 67, 58, 47, 29, 22, 57, 85, 72, 48, 34, 28, 40, 51, 28, 20, 14, 19, 27, 23, 36, 41, 64, 79, 39, 27, 19,
  43, 34, 27, 13, 20, 35, 42, 30, 21, 14, 18, 8, 5
]

/** What the chosen row does; `note` is how Restart audio went. */
export function optionDetails(ctx, item, note = '') {
  if (!help[item?.id]) return
  const x = 870,
    width = Math.min(410, W - x - 70)
  const audio = ['master', 'music', 'sfx'].includes(item.id)
  ctx.save()
  section(ctx, x, 195, width, audio ? 'Audio' : 'About this setting')
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  if (audio) {
    const step = width / wave.length
    wave.forEach((height, i) => {
      ctx.fillStyle = i < wave.length * item.value ? '#ff704b' : '#697c90'
      ctx.fillRect(x + i * step, 304 - height / 2, step * 0.54, height)
    })
  }
  let y = audio ? 398 : 264
  ctx.font = font(700, 36)
  ctx.fillStyle = UI.ink
  ctx.fillText(item.label, x, y, width)
  ctx.font = font(600, 23)
  ctx.fillStyle = '#cad6e5'
  y += 48
  let line = ''
  for (const word of ((item.id === 'restartAudio' && note) || help[item.id]).split(' ')) {
    const next = line ? line + ' ' + word : word
    if (ctx.measureText(next).width > width) {
      ctx.fillText(line, x, y)
      line = word
      y += 31
    } else line = next
  }
  ctx.fillText(line, x, y)
  ctx.restore()
}
