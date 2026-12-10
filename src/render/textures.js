// Small textures and fades drawn in code.
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture'
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer'

/**
 * A soft round texture: a radial gradient from the centre out to the edge. stops: [[offset, css colour], …];
 * inner: the radius (px) the gradient starts from.
 */
export function radialTexture(scene, name, size, stops, inner = 0) {
  const tex = new DynamicTexture(name, size, scene, false)
  const c = tex.getContext()
  const half = size / 2
  const g = c.createRadialGradient(half, half, inner, half, half, half)
  for (const [at, colour] of stops) g.addColorStop(at, colour)
  c.fillStyle = g
  c.fillRect(0, 0, size, size)
  tex.update()
  tex.hasAlpha = true
  return tex
}

/**
 * Fade a mesh out as it rises, through its vertex alpha (for columns and beams of light drawn with
 * additive blending): stops are [[height from the mesh's bottom, 0..1 of its height], alpha], in order.
 */
export function fadeUp(mesh, stops) {
  const pos = mesh.getVerticesData(VertexBuffer.PositionKind)
  let lo = Infinity
  let hi = -Infinity
  for (let i = 1; i < pos.length; i += 3) {
    lo = Math.min(lo, pos[i])
    hi = Math.max(hi, pos[i])
  }
  const colours = []
  for (let i = 1; i < pos.length; i += 3) {
    const f = (pos[i] - lo) / (hi - lo || 1)
    let a = stops[stops.length - 1][1]
    for (let k = 1; k < stops.length; k++) {
      const [f0, a0] = stops[k - 1]
      const [f1, a1] = stops[k]
      if (f <= f1) {
        a = a0 + (a1 - a0) * ((f - f0) / (f1 - f0 || 1))
        break
      }
    }
    colours.push(1, 1, 1, a)
  }
  mesh.setVerticesData(VertexBuffer.ColorKind, colours)
  mesh.hasVertexAlpha = true
}
