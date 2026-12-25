// Where the camera is in a match, and what the 3D world draws: your eyes; when you go down, a death
// cam watching your own body fall (like Halo), then a living teammate's eyes. Also the field of view
// (sprint, slide, zoom, a kill's punch), the sprint's bob, the gun's own fixed field of view (render/view-fov.js) and
// the pose of the gun in your hands.
//
//   game.camera.frame(dt)     after the player's update, before world.render
//   game.camera.spectatingId  the teammate you're watching, if any
import { TUNING, FEEL } from '../core/tuning.js'
import { beatsBetween } from '../render/fpanim.js'
import { reloadBeats } from '../render/fp-clips.js'
import { strideView } from '../render/first-person-feel.js'
import { gunStretch, movementFov, zoomedFov } from '../render/view-fov.js'

const DEG = Math.PI / 180
const NO_STRIDE = { lift: 0, side: 0, roll: 0 }
const DEATH_CAM_TURNS = [0, 1, -1, 2, -2, Math.PI] // sides to try when the view behind the body is blocked

// A brief compression after impact. Peak at 60 ms, capped at 4 cm.
// Only the render camera moves. Scoped aim and reduced shake stay steady.
export function landingDip(speed, age) {
  const u = age / 0.06
  return Math.min(0.04, speed * 0.0035) * u * Math.exp(1 - u)
}

// One tactile cue per frame. If a stall crosses both beats, favour the lock.
export function reloadPulse(beat, code) {
  if (beat === 'chamber') return [0.06, 0.23, 26]
  if (beat !== 'magIn') return null
  if (code === 'hammer') return [0.38, 0.16, 60]
  return code === 'sidearm' ? [0.12, 0.13, 30] : [0.23, 0.14, 42]
}

export class CameraDirector {
  constructor(game) {
    this.game = game
    this.spectatingId = null
    this.downT = 0 // seconds you've been down
    this.deathAt = null // where the death cam looks (eased onto the body)
    this.deathTurn = 0 // which side the death cam settled on
    this.fov = 0 // radians, eased
    this.gunFov = 0 // radians, eased: the view the gun in your hands is drawn in (fixed, but for the zoom)
    this.prevReload = -1
    this.landAge = 1
    this.landSpeed = 0
    this.stride = 0 // 0..1, eased: how much of the sprint's bob the view has
  }

  frame(dt) {
    const { match, player, world, sound, settings, feedback } = this.game
    const v = match.view
    const mine = match.mine
    const down = !!mine && !mine.al && (v.m?.ph === 'live' || v.m?.ph === 'over')
    this.downT = down ? this.downT + dt : 0
    if (!down) this.deathTurn = 0
    const { cam, eyeHeight, deathCam, spectating } = this.#pickCamera(dt, v, mine, down)

    const zoom = !spectating && player.zoom > 1 ? player.zoom : 0
    const ease = 1 - Math.exp(-dt * FEEL.zoomRate)
    const wantFov = this.#targetFov(zoom, deathCam)
    this.fov = this.fov ? this.fov + (wantFov - this.fov) * ease : wantFov
    // the gun's own view: never the setting, a sprint, a slide or a punch; it zooms in step with the world
    const wantGunFov = zoomedFov(FEEL.viewFov * DEG, zoom)
    this.gunFov = this.gunFov ? this.gunFov + (wantGunFov - this.gunFov) * ease : wantGunFov
    const calm = settings.data.reducedShake
    if (player.landedNow) {
      this.landAge = 0
      this.landSpeed = player.landedNow
    }
    if (calm || zoom || !mine?.al || v.m?.ph !== 'live') this.landAge = 1
    this.landAge += dt
    const dip = this.landAge < 0.55 ? landingDip(this.landSpeed, this.landAge) : 0
    // Compress at the ledge, then clear the lip. Leave aim angles alone.
    const vault = !calm && !zoom && !down && player.body.clamber
      ? 0.034 * Math.sin(Math.PI * player.body.clamber.t / TUNING.move.clamberTime) : 0
    // Running: the view takes each footfall. On your own feet only, and gone as soon as you stop, jump or aim.
    const b = player.body
    const running = !calm && !zoom && !spectating && !down && b.sprinting && b.ground
    this.stride += ((running ? 1 : 0) - this.stride) * (1 - Math.exp(-dt * FEEL.sprint.view.rate))
    const run = calm || spectating || down ? NO_STRIDE : strideView(player.steps * Math.PI, this.stride)
    const shake = calm ? 0 : feedback.kick * 0.012
    const shove = calm || spectating ? [0, 0] : player.shove // a blast's jolt (FEEL.blastShove)
    const t = this.game.time
    world.setView({ x: cam.x + Math.cos(cam.yaw) * run.side, y: cam.y + eyeHeight - dip - vault + run.lift, z: cam.z - Math.sin(cam.yaw) * run.side, roll: run.roll, yaw: cam.yaw + Math.sin(t * 60) * shake + shove[1], pitch: cam.pitch + Math.cos(t * 53) * shake + shove[0], fov: this.fov })
    sound.listen(cam.x, cam.y + eyeHeight, cam.z, cam.yaw, match.map)

    const shown = { ...v.p }
    if (spectating) delete shown[spectating]
    world.syncPlayers(shown, down ? null : match.myId) // your own soldier is drawn once you're down (its ragdoll)
    world.setPads(v.pads)
    world.syncDrops(v.dr)
    world.syncGrenades(v.g)
    world.syncRockets(v.r)
    this.#gun(dt, mine, spectating, zoom)
    this.spectatingId = spectating
  }

  /** Your eyes; or, while you're down, the death cam and then a teammate's. */
  #pickCamera(dt, v, mine, down) {
    const { player, match } = this.game
    const own = { cam: player.body, eyeHeight: player.body.eyeHeight, deathCam: null, spectating: null }
    if (!down) return own
    const mates = v.m.ph === 'live' ? Object.entries(v.p ?? {}).filter(([id, p]) => id !== match.myId && p.t === mine.t && p.al) : []
    if (this.downT < TUNING.deathCam.time || !mates.length) {
      const deathCam = this.#deathCam(dt)
      return { cam: deathCam, eyeHeight: 0, deathCam, spectating: null }
    }
    const [id, p] = mates[((player.spectate % mates.length) + mates.length) % mates.length]
    return { cam: { x: p.x, y: p.y, z: p.z, yaw: p.yw, pitch: p.pt }, eyeHeight: p.cr || p.sl ? TUNING.body.crouchEye : TUNING.body.eye, deathCam: null, spectating: id }
  }

  /**
   * From behind where you were facing, looking at your body; if something's in the way there, swing
   * round to the first side with room (the side is kept, so the camera doesn't hop about as the body settles).
   */
  #deathCam(dt) {
    const { world, match, player } = this.game
    const body = player.body
    const at = world.bodyOf(match.myId) ?? [body.x, body.y + 0.9, body.z]
    // ease onto the body, so the camera doesn't jump about with every bounce
    this.deathAt = this.downT <= dt || !this.deathAt ? at : this.deathAt.map((c, i) => c + (at[i] - c) * Math.min(1, dt * 6))
    const from = [this.deathAt[0], this.deathAt[1] + 0.3, this.deathAt[2]]
    const back = TUNING.deathCam.back
    const look = (turn) => {
      const a = body.yaw + Math.PI + turn
      const d = [Math.sin(a), 0.45, Math.cos(a)]
      const len = Math.hypot(...d)
      const dir = d.map((c) => c / len)
      return { dir, room: Math.min(back, match.map.ray(from, dir, back + 0.4) - 0.3) }
    }
    let view = look(this.deathTurn)
    if (view.room < back * 0.6) {
      for (const turn of DEATH_CAM_TURNS) {
        const other = look(turn)
        if (other.room > view.room + 0.4) {
          view = other
          this.deathTurn = turn
        }
        if (view.room >= back * 0.6) break
      }
    }
    const pos = from.map((c, i) => c + view.dir[i] * Math.max(0.6, view.room))
    const dx = this.deathAt[0] - pos[0], dy = this.deathAt[1] - pos[1], dz = this.deathAt[2] - pos[2]
    return { x: pos[0], y: pos[1], z: pos[2], yaw: Math.atan2(dx, dz), pitch: Math.atan2(dy, Math.hypot(dx, dz)) }
  }

  /** The field of view this frame: your setting, widened by sprint and slide, narrowed by zoom. */
  #targetFov(zoom, deathCam) {
    const { settings, player } = this.game
    if (deathCam) return TUNING.deathCam.fov * DEG
    const base = (settings.data.fov ?? TUNING.look.fov) * DEG
    if (zoom > 1) return zoomedFov(base, zoom)
    return base + movementFov(player.body) * DEG + player.fovPunch
  }

  /** The gun in your hands, posed for this frame (viewmodel.js), and your reload's sounds. */
  #gun(dt, mine, spectating, zoom) {
    const { player, world, sound } = this.game
    const b = player.body
    const w = player.arsenal.current
    // Your reload's beats (mag out, mag in, chamber) each make their sound as the hands get there.
    const reload = w.reloading && mine?.al && !spectating ? 1 - w.reloadT / w.def.reload : -1
    const beats = beatsBetween(reloadBeats(w.code), this.prevReload, reload)
    for (const beat of beats) sound.play('reloadBeat', { beat })
    if (beats.length) {
      const pulse = reloadPulse(beats.at(-1), w.code)
      if (pulse) this.game.controls.rumble(...pulse, true)
    }
    this.prevReload = reload
    world.setGun(spectating || !mine?.al ? '' : w.code, {
      dt,
      shieldFx: this.game.feedback.fb,
      reducedShake: this.game.settings.data.reducedShake,
      team: mine?.t ?? 'red',
      stretch: gunStretch(this.fov, this.gunFov), // keeps the gun its size whatever the world's field of view is
      // block-gun fallback (before the models load)
      t: this.game.time,
      bob: b.ground ? Math.min(1, b.speed / TUNING.move.sprint) : 0,
      recoil: player.recoil,
      sprint: b.sprinting ? 1 : 0,
      tilt: b.slideT > 0 ? 0.25 : 0,
      // first-person arms (viewmodel.js)
      speed: b.speed,
      stepPhase: player.steps * Math.PI,
      vx: b.vx, vy: b.vy, vz: b.vz, yaw: b.yaw,
      ground: b.ground,
      clamber: b.clamber ? b.clamber.t / TUNING.move.clamberTime : -1,
      sprinting: b.sprinting,
      sliding: b.slideT > 0,
      landed: player.landedNow,
      reload,
      ammo: w.mag,
      nade: player.nadeT > 0 ? 1 - player.nadeT / TUNING.grenade.throwTime : -1,
      melee: player.meleeT >= 0 ? player.meleeT / TUNING.melee.swing : -1,
      zoom: player.adsT,
      lookVel: player.lookVel,
      hidden: zoom >= 4
    })
    player.landedNow = 0
  }
}
