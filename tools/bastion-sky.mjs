// node tools/bastion-sky.mjs (ImageMagick). One half-turn of the sky repeated
// twice so both approaches get the same sunset. Rows run from zenith to horizon.
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { skyColour } from '../src/render/skyline.js'

const theme = JSON.parse(readFileSync(new URL('../concept/maps/themes.json', import.meta.url))).bastion
const width = 2048, height = 512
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
for (let y = 0; y < height; y++) {
  const e = 1 - (y + 0.5) / height
  const sky = skyColour(theme, e)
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
    for (let c = 0; c < 3; c++) {
      const lit = cloud[c] + edge * [0.54, 0.32, 0.17][c]
      const colour = mix(sky[c], lit, body * fade * 0.85) + dusk * [0.15, 0.08, 0.045][c]
      rgb[(y * width + x) * 3 + c] = Math.round(clamp(colour) * 255)
    }
  }
}
const output = fileURLToPath(new URL('../assets/textures/bastion_sky.webp', import.meta.url))
execFileSync('convert', ['-size', width + 'x' + height, '-depth', '8', 'rgb:-', '-quality', '90', output], { input: rgb })
