// The sky gradient and the far structures that give each map its own skyline. Pure: no Babylon,
// no files; backdrop.js draws what these return.
//
//   skyColour(theme, elevation)    → [r, g, b] 0..1 at an elevation of -1 (straight down) .. 1 (zenith)
//   landmarkBoxes(kind)            → { solids, lines }: boxes [x0, x1, y0, y1, z0, z1] far outside the arena
import { clamp } from '../core/math.js'

export function hexRgb(hex) {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
}

const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t)
const smooth = (t) => t * t * (3 - 2 * t)

/** The sky: the horizon colour in a band low down, easing to the zenith above and the haze below. */
export function skyColour(theme, elevation) {
  const { zenith, horizon } = theme.sky
  const h = hexRgb(horizon)
  // below the horizon the sky is the haze itself, so the chamber's grid floor fades into it
  if (elevation < 0) return mix(h, hexRgb(theme.fog.color), smooth(clamp(-elevation / 0.1, 0, 1)))
  return mix(h, hexRgb(zenith), smooth(clamp(elevation / 0.6, 0, 1)))
}

const box = (cx, cz, w, d, y0, y1) => [cx - w / 2, cx + w / 2, y0, y1, cz - d / 2, cz + d / 2]

/**
 * The far structures that give each map its own skyline, as boxes. Everything is mirrored across
 * x = 0 like the maps (neither team gets a different view), and north (+z) never looks like south,
 * so the skyline tells you which way you face. Grid's is mirrored both ways, like Grid.
 */
export function landmarkBoxes(kind) {
  const solids = []
  const lines = []
  const both = (f) => [-1, 1].forEach(f)
  if (kind === 'masts') {
    // North: three relay masts, the middle one tallest, each with cross arms and a lit spine.
    for (const [x, h] of [[-44, 74], [0, 104], [44, 74]]) {
      solids.push(box(x, 100, 6, 6, -12, h), box(x, 100, 24, 2.6, h * 0.62, h * 0.62 + 2.6), box(x, 100, 14, 2.2, h * 0.8, h * 0.8 + 2.2))
      lines.push(box(x, 96.8, 0.35, 0.4, 6, h - 4))
    }
    // Behind each base, on the line you fight along: a pair of shorter pylons.
    both((s) => {
      solids.push(box(s * 112, 22, 7, 7, -12, 58), box(s * 112, -22, 7, 7, -12, 46), box(s * 112, 0, 5, 40, -12, 18))
      lines.push(box(s * 108.3, 22, 0.4, 0.35, 6, 54), box(s * 108.3, -22, 0.4, 0.35, 6, 42))
    })
    // South: a long low stepped wall.
    solids.push(box(0, -124, 150, 10, -12, 20))
    both((s) => solids.push(box(s * 52, -122, 34, 12, -12, 30), box(s * 92, -120, 16, 14, -12, 42)))
    lines.push(box(0, -118.6, 150, 0.4, 16.6, 16.9))
  } else if (kind === 'keep') {
    // North: a stepped keep. Behind each base: a pair of buttress slabs. South: a low battlement.
    for (const [w, y0, y1] of [[96, -12, 22], [64, 22, 44], [34, 44, 62], [10, 62, 84]]) solids.push(box(0, 112, w, 26, y0, y1))
    lines.push(box(0, 98.6, 60, 0.4, 40.7, 41), box(0, 98.6, 30, 0.4, 58.7, 59))
    both((s) => {
      // A pair of relay towers linked by a lit skybridge, with a second tier behind.
      for (const [z, h] of [[-29, 39], [29, 48]]) {
        solids.push(box(s * 108, z, 14, 12, -12, h), box(s * 108, z, 9, 7, h, h + 5),
          box(s * 108, z, 1, 1, h + 5, h + 14), box(s * 108, z, 19, 16, h - 7, h - 4))
        lines.push(box(s * 98.3, z, 0.4, 14, h - 5, h - 4.7))
        for (const side of [-1, 1]) {
          solids.push(box(s * 101, z + side * 5, 4, 2, -12, h - 7))
          lines.push(box(s * 98.9, z + side * 5, 0.25, 0.25, 12, h - 10))
        }
      }
      solids.push(box(s * 108, 0, 7, 46, 27, 30))
      lines.push(box(s * 104.4, 0, 0.3, 45, 29, 29.3))
      for (const [z, h] of [[-78, 33], [-59, 21], [-47, 28], [-15, 20], [10, 17], [48, 32], [64, 25], [71, 43]]) {
        solids.push(box(s * 142, z, 9, 8, -12, h), box(s * 142, z, 4, 3, h, h + 5))
      }
      for (let i = 0; i < 4; i++) solids.push(box(s * (14 + i * 26), -112, 14, 10, -12, 12 + (i % 2) * 7))
    })
  } else if (kind === 'lattice') {
    // Four corner monoliths and a ring of floating cubes, the same from every side.
    both((sx) => both((sz) => {
      solids.push(box(sx * 84, sz * 84, 12, 12, -12, 86))
      lines.push(box(sx * 77.6, sz * 84, 0.4, 0.35, 2, 82), box(sx * 84, sz * 77.6, 0.35, 0.4, 2, 82))
      for (const [a, b, y, size] of [[30, 96, 34, 7], [62, 104, 52, 9], [0, 100, 44, 6]]) {
        solids.push(box(sx * a, sz * b, size, size, y, y + size), box(sx * b, sz * a, size, size, y, y + size))
      }
    }))
  } else if (kind === 'span') {
    // North: a tall gantry, two towers joined by a lit beam, with a shorter pair outside it. Behind
    // each base: a broad low arch. South: a row of low stacks stepping down from the middle.
    both((s) => {
      solids.push(box(s * 30, 108, 9, 9, -12, 92), box(s * 70, 104, 7, 7, -12, 56))
      lines.push(box(s * 30, 103.3, 0.4, 0.35, 6, 88), box(s * 70, 100.3, 0.4, 0.35, 6, 52))
      solids.push(box(s * 110, 24, 8, 8, -12, 44), box(s * 110, -24, 8, 8, -12, 44))
      lines.push(box(s * 105.8, 24, 0.4, 0.35, 4, 40), box(s * 105.8, -24, 0.4, 0.35, 4, 40))
      for (let i = 0; i < 3; i++) solids.push(box(s * (16 + i * 30), -114, 16, 12, -12, 26 - i * 7))
    })
    solids.push(box(0, 108, 69, 5, 70, 76))
    lines.push(box(0, 105.3, 52, 0.4, 72.8, 73.2))
    both((s) => solids.push(box(s * 110, 0, 8, 56, 44, 50)))
  } else if (kind === 'arcade') {
    // North: a long arcade, seven tall piers under one lit beam, the middle bay highest. Behind each
    // base: a single slab tower. South: two low terraces stepping back.
    for (let i = -3; i <= 3; i++) solids.push(box(i * 24, 110, 7, 7, -12, 58))
    solids.push(box(0, 110, 151, 7, 58, 66), box(0, 110, 31, 7, 66, 80))
    lines.push(box(0, 106.3, 144, 0.4, 61.6, 62), box(0, 106.3, 26, 0.4, 76, 76.4))
    both((s) => {
      solids.push(box(s * 112, 0, 10, 22, -12, 70))
      lines.push(box(s * 106.8, 0, 0.4, 0.35, 8, 64))
    })
    solids.push(box(0, -112, 120, 10, -12, 14), box(0, -124, 80, 10, -12, 24))
  } else if (kind === 'cranes') {
    // North: two tall cranes reaching toward each other over a long shed. Behind each base: a rank of
    // three silos. South: a row of sheds with stepped roofs, tallest at the ends.
    both((s) => {
      // Open boom and twin mast, with a counterweight, cab and suspended hook.
      for (const x of [42, 50]) solids.push(box(s * x, 112, 2, 6, -12, 66))
      for (let y = 18; y <= 66; y += 8) solids.push(box(s * 46, 112, 10, 6, y, y + 1.3))
      for (const y of [55, 60]) solids.push(box(s * 36, 112, 56, 4, y, y + 1))
      for (let x = 8; x <= 64; x += 4) solids.push(box(s * x, 112, 0.65, 4, 56, 60))
      solids.push(box(s * 60, 112, 9, 8, 47, 55), box(s * 39, 112, 6, 7, 50, 55),
        box(s * 46, 112, 2, 2, 67, 73), box(s * 14, 112, 0.5, 0.5, 36, 55), box(s * 14, 112, 4, 4, 33, 36))
      lines.push(box(s * 46, 112, 2, 2, 73, 74), box(s * 39, 108.3, 5, 0.35, 52, 53),
        box(s * 36, 109.8, 52, 0.4, 55.3, 55.7))
      for (const [z, h] of [[-22, 40], [0, 52], [22, 40]]) {
        solids.push(box(s * 112, z, 14, 15, -12, h), box(s * 112, z, 8, 9, h, h + 4))
        lines.push(box(s * 104.8, z, 0.4, 12, h - 4.4, h - 4))
      }
      for (let i = 0; i < 3; i++) {
        const x = s * (20 + i * 36), h = 14 + i * 6
        solids.push(box(x, -116, 30, 14, -12, h), box(x + s * 8, -116, 12, 14, h, h + 6))
      }
    })
    solids.push(box(0, 124, 150, 10, -12, 26))
    lines.push(box(0, 118.8, 150, 0.4, 22, 22.4))
  } else if (kind === 'gates') {
    // Square arches receding downrange (+x), and a plain block behind the firing line.
    for (const [x, h, half] of [[52, 26, 26], [84, 34, 32], [120, 44, 40]]) {
      solids.push(box(x, -half, 5, 5, -12, h), box(x, half, 5, 5, -12, h), box(x, 0, 5, half * 2 + 5, h, h + 5))
      lines.push(box(x - 2.7, 0, 0.4, half * 2 - 6, h - 0.65, h - 0.35))
    }
    solids.push(box(-70, 0, 14, 70, -12, 24))
  }
  return { solids, lines }
}
