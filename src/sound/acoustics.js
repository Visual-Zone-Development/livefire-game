// Sample the space at ear height. Low roofs give a strong early return, and
// nearby walls contribute a smaller share even when the sky is open.
const directions = [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]]
export function enclosure(map, ear) {
  if (!map?.ray) return 0
  let amount = map.ray(ear, [0, 1, 0], 5) < 5 ? 0.65 : 0
  for (const dir of directions) amount += 0.14 * Math.max(0, 1 - map.ray(ear, dir, 7) / 7)
  return Math.min(1, amount)
}

// A clear path past either shoulder keeps a corner from sounding like a solid wall.
export function obstruction(map, ear, pos, lift = 0) {
  if (!map?.clear) return null
  const target = [pos[0], pos[1] + lift, pos[2]]
  if (map.clear(ear, target)) return null
  const dx = pos[0] - ear[0], dz = pos[2] - ear[2]
  const scale = 0.55 / Math.max(0.55, Math.hypot(dx, dz))
  for (const sign of [-1, 1]) {
    const x = dz * scale * sign, z = -dx * scale * sign
    if (map.clear([ear[0] + x, ear[1], ear[2] + z], [target[0] + x, target[1], target[2] + z])) {
      return { cutoff: 2500, gain: 0.71 }
    }
  }
  return { cutoff: 900, gain: 0.5 }
}

// Stereo impulse responses in seconds. Deterministic diffuse reflections leave
// the first transient clear. The outdoor return starts later and dies more slowly.
export function impulse(ctx, covered) {
  const rate = ctx.sampleRate
  const buffer = ctx.createBuffer(2, Math.ceil(rate * (covered ? 0.34 : 0.65)), rate)
  let seed = 483
  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch)
    const first = covered ? 0.016 + 0.007 * ch : 0.116 - 0.021 * ch
    const decay = covered ? 0.055 : 0.1
    for (let i = Math.round(rate * first); i < data.length; i++) {
      seed = Math.imul(seed, 1664525) + 1013904223 | 0
      const t = i / rate - first
      data[i] = (seed / 2147483648) * Math.exp(-t / decay) / Math.sqrt(rate * decay)
    }
    data[Math.round(rate * first)] += 0.6
    data[Math.round(rate * (first * 1.7 + 0.011))] -= 0.32
  }
  return buffer
}

// One shared pair per mixer. Only gun and blast buses send to this return.
export function reflections(ctx, dest) {
  const send = ctx.createBiquadFilter()
  send.type = 'highpass'
  send.frequency.value = 155
  const gains = [false, true].map(covered => {
    const room = ctx.createConvolver()
    room.normalize = false
    room.buffer = impulse(ctx, covered)
    const tone = ctx.createBiquadFilter()
    tone.frequency.value = covered ? 4200 : 1950
    const gain = ctx.createGain()
    gain.gain.value = 0
    send.connect(tone).connect(gain).connect(room).connect(dest)
    return gain.gain
  })
  return {
    send,
    set(amount) {
      gains[0].setTargetAtTime(0.115 * (1 - amount), ctx.currentTime, 0.085)
      gains[1].setTargetAtTime(0.30 * amount, ctx.currentTime, 0.085)
    }
  }
}
