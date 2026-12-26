// The model UVs span 160 mm per repeat. Each finish has a colour tile
// and a linear PBR tile (roughness in green, metallic multiplier in blue).
export const surfaces = {
  gunmetal: { finish: 'brushed', roughness: 0.49, tint: [0.88, 0.98, 1.08] },
  steel: { finish: 'brushed', roughness: 0.39, tint: [1.17, 1.14, 1.08] },
  dark: { finish: 'brushed', roughness: 0.61, tint: [0.62, 0.68, 0.76] },
  brass: { finish: 'brushed', roughness: 0.47 },
  olive: { finish: 'coated', roughness: 0.69, tint: [1.48, 1.38, 0.93] },
  polymer: { finish: 'moulded', roughness: 0.92 }
}

export function surfacePixels(finish, size) {
  let seed = 1181
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
  const colour = new Uint8ClampedArray(size * size * 4)
  const roughness = new Uint8ClampedArray(colour.length)
  const brushed = finish === 'brushed'
  const moulded = finish === 'moulded'
  // Interpolate a repeating grid of small variations in the coating.
  const grid = Array.from({ length: 256 }, () => random() - 0.5)
  const sample = (x, y) => grid[(y & 15) * 16 + (x & 15)]
  const mix = (a, b, t) => a + (b - a) * t
  for (let y = 0; y < size; y++) {
    const row = brushed ? (random() - 0.5) * 21 : 0
    const v = y * 16 / size, b = Math.floor(v)
    for (let x = 0; x < size; x++) {
      const u = x * 16 / size, a = Math.floor(u)
      const patch = mix(mix(sample(a, b), sample(a + 1, b), u - a),
        mix(sample(a, b + 1), sample(a + 1, b + 1), u - a), v - b)
      const grain = (random() - 0.5) * (brushed ? 32 : moulded ? 74 : 48)
      const i = (y * size + x) * 4
      const value = 222 + row + grain + patch * (brushed ? 14 : 24)
      colour[i] = colour[i + 1] = colour[i + 2] = value
      colour[i + 3] = 255
      roughness[i] = roughness[i + 2] = roughness[i + 3] = 255
      roughness[i + 1] = 216 - row - grain * 0.55 - patch * 54
    }
  }
  // Fine, broken scuffs on hard finishes. Exposed metal catches a
  // tighter highlight along the same line. Wrap across tile boundaries.
  const count = moulded ? 0 : brushed ? 130 : 45
  for (let n = 0; n < count; n++) {
    const x = random() * size, y = random() * size
    const slope = (random() - 0.5) * (brushed ? 0.6 : 1.7)
    const length = 3 + random() ** 3 * size * 0.115
    const bright = random() > 0.25
    for (let j = 0; j < length; j++) {
      if (random() < 0.12) continue
      const i = 4 * (Math.floor(x + j) % size + size * (Math.floor(y + slope * j + size) % size))
      colour[i] = colour[i + 1] = colour[i + 2] = bright ? 255 : 165
      roughness[i + 1] = bright ? 138 : 250
    }
  }
  return { colour, roughness }
}
