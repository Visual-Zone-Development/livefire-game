// node tools/bastion-sky.mjs [drillyard] (ImageMagick). Bastion repeats one
// half-turn for both approaches. Drillyard has one sun. Rows run zenith to horizon.
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { skyColour } from '../src/render/skyline.js'

const yard = process.argv[2] === 'drillyard'
const name = yard ? 'drillyard' : 'bastion'
const theme = JSON.parse(readFileSync(new URL('../concept/maps/themes.json', import.meta.url)))[name]
const width = yard ? 4096 : 2048, height = 512
const rgb = Buffer.alloc(width * height * 3)
const clamp = x => Math.max(0, Math.min(1, x))
const smooth = t => t * t * (3 - 2 * t)
const mix = (a, b, t) => a + (b - a) * t
let seed = 123
const random = Float32Array.from({ length: 65536 }, () => {
  seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
  return seed / 4294967296
})
function noise(x, y, period) {
  const i = Math.floor(x), j = Math.floor(y)
  const u = smooth(x - i), v = smooth(y - j)
  const at = (a, b) => random[(Math.imul((a + period) % period, 173) + b * 739) & 65535]
  return mix(mix(at(i, j), at(i + 1, j), u), mix(at(i, j + 1), at(i + 1, j + 1), u), v)
}
function clouds(u, v) {
  let density = 0
  for (let n = 8, k = 0.5; n <= 1024; n *= 2, k *= 0.54) {
    density += k * noise(u * n, v * n, n)
  }
  return density
}
// Drillyard uses a full turn. Babylon sphere U = 3/4 faces north (+Z).
// Fold around the north/south axis so both bases see the same ridges and sunlight.
const ridge = (u, row) => {
  let h = 0
  for (let n = 12, k = 0.11; n <= 1536; n *= 2, k *= 0.59) h += k * noise(u * n, row, n)
  return h
}
const sunHeight = -theme.bake.sun[1] / Math.hypot(...theme.bake.sun)
const ranges = yard && Array.from({ length: width }, (_, x) => {
  const u = Math.abs(((x / width + 0.75) % 1) - 0.5)
  return [0.055 + ridge(u, 12) * 0.8, 0.02 + ridge(u, 24) * 0.75]
})
for (let y = 0; y < height; y++) {
  const e = 1 - (y + 0.5) / height
  const sky = skyColour(theme, yard ? e * 1.22 : e)
  const fade = smooth(clamp(e * 10)) * smooth(clamp((0.82 - e) * 2))
  const dusk = Math.exp(-((e - 0.25) ** 2) * 32)
  for (let x = 0; x < width; x++) {
    const u = (x + 0.5) / width
    // Compress the cloud layers near the horizon and light their lower edges.
    const v = Math.log(e + 0.08) * 0.54 + noise(u * 5, e * 3, 5) * 0.07
    const density = clouds(u, v)
    const body = smooth(clamp((density - 0.41) * 3.5))
    const edge = clamp((density - clouds(u, v - 0.023)) * 5)
    const cloud = [0.35 + dusk * 0.34, 0.44 + dusk * 0.14, 0.62]
    const distance = yard ? Math.hypot((u - 0.75) * 5.7, (e - sunHeight) / 0.91) : 0
    const halo = yard ? Math.exp(-distance * 5) : 0
    const disc = smooth(clamp((0.026 - distance) * 400))
    for (let c = 0; c < 3; c++) {
      const lit = cloud[c] + edge * [0.54, 0.32, 0.17][c]
      let colour = mix(sky[c], lit, body * fade * 0.85) + dusk * [0.15, 0.08, 0.045][c]
      if (yard) {
        colour = mix(sky[c], lit, body * fade * 0.43) + dusk * [0.16, 0.035, -0.06][c]
        const [far, near] = ranges[x]
        const mist = [0.92, 0.77, 0.66][c]
        if (e < far) colour = mix([0.44, 0.49, 0.58][c], mist, clamp((far - e) * 9))
        if (e < near) colour = mix([0.32, 0.39, 0.49][c], mist, clamp((near - e) * 6))
        colour = mix(colour + halo * [1.45, 0.46, -0.12][c], 1, disc)
      }
      rgb[(y * width + x) * 3 + c] = Math.round(clamp(colour) * 255)
    }
  }
}
const output = fileURLToPath(new URL(`../assets/textures/${name}_sky.webp`, import.meta.url))
execFileSync('convert', ['-size', width + 'x' + height, '-depth', '8', 'rgb:-', '-quality', '90', output], { input: rgb })
