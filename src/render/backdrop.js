// What's outside the arena: the sky, the chamber's grid floor far below, the far skyline that is
// each map's landmark, and a few drifting motes. All of it comes from the map's theme (themes.js)
// and is unlit, so it costs four draw calls and no light.
//
//   const backdrop = new Backdrop(scene, look)
//   backdrop.show(theme)      build it for a map's theme (the old one is dropped)
//   backdrop.follow(camera)   each frame: the sky and the motes stay around the camera
//   backdrop.setMotes(on)     off in the light tier
import { Texture } from '@babylonjs/core/Materials/Textures/texture'
import { Mesh } from '@babylonjs/core/Meshes/mesh'
import { TransformNode } from '@babylonjs/core/Meshes/transformNode'
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer'
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder'
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder'
import { CreateLineSystem } from '@babylonjs/core/Meshes/Builders/linesBuilder'
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial'
import { ParticleSystem } from '@babylonjs/core/Particles/particleSystem'
import '@babylonjs/core/Particles/particleSystemComponent'
import { Vector3 } from '@babylonjs/core/Maths/math.vector'
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color'
import { skyColour, landmarkBoxes, hexRgb } from './skyline.js'
import { radialTexture } from './textures.js'

const SKY_RADIUS = 380 // inside the cameras' far plane (400)
const GRID_DEPTH = -12
const GRID_REACH = 160
const MOTE_BOX = 16 // metres around the camera the motes live in
// How bright each face of a far block is: tops catch the sky, the rest fall away.
const FACE_SHADE = [0.82, 0.82, 0.7, 0.7, 1.15, 0.5] // +z, -z, +x, -x, top, bottom

export class Backdrop {
  constructor(scene, look) {
    this.scene = scene
    this.look = look
    this.root = null
    this.sky = null
    this.motes = null
    this.motesOn = true
    this.dot = radialTexture(scene, 'mote', 32, [[0, 'rgba(255,255,255,1)'], [0.5, 'rgba(255,255,255,0.35)'], [1, 'rgba(255,255,255,0)']])
  }

  show(theme) {
    const { scene, look } = this
    for (const m of this.root?.getChildMeshes() ?? []) look.unlit.delete(m)
    this.root?.dispose(false, true)
    this.motes?.dispose(false)
    const root = (this.root = new TransformNode('backdrop', scene))
    const dull = (mesh) => {
      mesh.parent = root
      mesh.isPickable = false
      look.unlit.add(mesh) // drawn black in the glow pass
      return mesh
    }
    this.sky = dull(this.#sky(theme))
    dull(this.#grid(theme))
    const { solids, lines } = landmarkBoxes(theme.backdrop.kind)
    if (solids.length) dull(this.#blocks('skyline', solids, theme.backdrop.tint, true, theme.backdrop.kind === 'keep')).freezeWorldMatrix()
    if (lines.length) {
      // the lit seams on the far blocks are the one part of the backdrop that glows
      const lit = this.#blocks('skyline-lines', lines, theme.backdrop.lines, false)
      lit.parent = root
      lit.isPickable = false
      lit.freezeWorldMatrix()
    }
    this.motes = this.#motes(theme)
    this.setMotes(this.motesOn)
  }

  follow(camera) {
    if (!this.sky) return
    this.sky.position.copyFrom(camera.globalPosition)
    this.motes.emitter.copyFrom(camera.globalPosition)
  }

  setMotes(on) {
    if (on === this.motesOn && this.motes?.isStarted() === on) return
    this.motesOn = on
    if (!this.motes) return
    if (on) this.motes.start()
    else {
      this.motes.stop()
      this.motes.reset()
    }
  }

  /** A sphere around the camera, coloured by height: void below, the horizon band, the zenith. */
  #sky(theme) {
    const sky = CreateSphere('sky', { diameter: SKY_RADIUS * 2, segments: 24, sideOrientation: Mesh.BACKSIDE }, this.scene)
    const pos = sky.getVerticesData(VertexBuffer.PositionKind)
    const colours = []
    const sunrise = theme.backdrop.kind === 'cranes'
    const textured = sunrise || theme.backdrop.kind === 'keep'
    const uv = sky.getVerticesData(VertexBuffer.UVKind)
    const horizon = skyColour(theme, 0)
    for (let i = 0, j = 0; i < pos.length; i += 3, j += 2) {
      const elevation = pos[i + 1] / SKY_RADIUS
      if (textured) {
        if (!sunrise) uv[j] *= 2
        uv[j + 1] = 1 - elevation
        // Below the horizon the final texel row fades into the chamber haze.
        const fade = skyColour(theme, Math.min(0, elevation))
        colours.push(...fade.map((v, c) => v / horizon[c]), 1)
      } else colours.push(...skyColour(theme, elevation), 1)
    }
    sky.setVerticesData(VertexBuffer.ColorKind, colours)
    sky.material = this.#flat('sky', '#ffffff')
    if (textured) {
      sky.setVerticesData(VertexBuffer.UVKind, uv)
      const url = sunrise
        ? new URL('../../assets/textures/drillyard_sky.webp', import.meta.url).href
        : new URL('../../assets/textures/bastion_sky.webp', import.meta.url).href
      const clouds = new Texture(url, this.scene, false, false)
      clouds.wrapV = Texture.CLAMP_ADDRESSMODE
      sky.material.diffuseTexture = clouds
    }
    sky.applyFog = false
    return sky
  }

  /** The sim chamber's faint grid floor, far below the arena, fading into the haze. */
  #grid(theme) {
    const lines = []
    for (let i = -GRID_REACH; i <= GRID_REACH; i += 8) {
      lines.push([new Vector3(i, GRID_DEPTH, -GRID_REACH), new Vector3(i, GRID_DEPTH, GRID_REACH)])
      lines.push([new Vector3(-GRID_REACH, GRID_DEPTH, i), new Vector3(GRID_REACH, GRID_DEPTH, i)])
    }
    const grid = CreateLineSystem('grid', { lines }, this.scene)
    grid.color = Color3.FromHexString(theme.grid)
    grid.alpha = 0.5
    grid.freezeWorldMatrix()
    return grid
  }

  /** Boxes merged into one mesh in one flat colour, each face shaded by which way it points. */
  #blocks(name, boxes, hex, shaded, haze = false) {
    const meshes = boxes.map(([x0, x1, y0, y1, z0, z1]) => {
      const faceColors = FACE_SHADE.map((k) => (shaded ? new Color4(k, k, k, 1) : new Color4(1, 1, 1, 1)))
      const b = CreateBox(name, { width: x1 - x0, height: y1 - y0, depth: z1 - z0, faceColors }, this.scene)
      if (haze) {
        // Lower floors and the distant second row recede into blue mist.
        const positions = b.getVerticesData(VertexBuffer.PositionKind)
        const colours = b.getVerticesData(VertexBuffer.ColorKind)
        for (let i = 1, j = 0; i < positions.length; i += 3, j += 4) {
          const height = positions[i] + (y0 + y1) / 2
          const k = Math.max(0, 1 - height / 38) * 0.52 + (Math.abs(x0 + x1) > 260 ? 0.36 : 0)
          for (let c = 0; c < 3; c++) colours[j + c] += k
        }
        b.setVerticesData(VertexBuffer.ColorKind, colours)
      }
      b.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)
      return b
    })
    const merged = Mesh.MergeMeshes(meshes, true, true)
    merged.name = name
    merged.material = this.#flat(name, hex)
    merged.applyFog = false // the tint is already the colour the haze leaves it; fog would black it out at this range
    return merged
  }

  #flat(name, hex) {
    const m = new StandardMaterial(`backdrop-${name}`, this.scene)
    m.disableLighting = true
    m.diffuseColor = Color3.Black()
    m.specularColor = Color3.Black()
    m.emissiveColor = Color3.FromHexString(hex)
    return m
  }

  /** A few slow specks in the air around you, so the chamber isn't dead still. */
  #motes(theme) {
    const ps = new ParticleSystem('motes', theme.motes.count, this.scene)
    const [r, g, b] = hexRgb(theme.motes.color)
    ps.particleTexture = this.dot
    ps.emitter = new Vector3(0, 2, 0)
    ps.minEmitBox = new Vector3(-MOTE_BOX, -1.5, -MOTE_BOX)
    ps.maxEmitBox = new Vector3(MOTE_BOX, 7, MOTE_BOX)
    ps.blendMode = ParticleSystem.BLENDMODE_ADD
    ps.color1 = new Color4(r, g, b, 0.5)
    ps.color2 = new Color4(r, g, b, 0.25)
    ps.colorDead = new Color4(r, g, b, 0)
    ps.addColorGradient(0, new Color4(r, g, b, 0))
    ps.addColorGradient(0.2, new Color4(r, g, b, 0.45))
    ps.addColorGradient(0.8, new Color4(r, g, b, 0.45))
    ps.addColorGradient(1, new Color4(r, g, b, 0))
    ps.minSize = 0.02
    ps.maxSize = 0.05
    ps.minLifeTime = 6
    ps.maxLifeTime = 11
    ps.emitRate = theme.motes.count / 8
    ps.direction1 = new Vector3(-0.06, 0.03, -0.06)
    ps.direction2 = new Vector3(0.06, 0.12, 0.06)
    ps.minEmitPower = 0.6
    ps.maxEmitPower = 1.4
    ps.gravity = new Vector3(0, 0, 0)
    ps.preWarmCycles = 200
    ps.preWarmStepOffset = 4
    return ps
  }
}
