// One static batch. Tile rectangles are in pixels on the 2048px sheet in tools/atrium-atlas.mjs.
// Numeric tiles sample the solid paint swatches along its bottom edge.
export function atriumLayout(plan) {
  const positions = [],
    indices = [],
    uvs = [],
    colors = []
  function face(points, tile, shade = 1) {
    const [x, y, w, h] = typeof tile === 'number' ? [tile * 256 + 80, 1950, 50, 30] : tile
    const k = positions.length / 3
    for (let i = 0; i < 4; i++) {
      positions.push(...points[i])
      uvs.push((x + (i === 1 || i === 2 ? w : 0)) / 2048, 1 - (y + (i > 1 ? h : 0)) / 2048)
      // Vertex colours carry the light falloff, even on the phone's light tier.
      if (Array.isArray(shade)) colors.push(...shade[i], 1)
      else colors.push(shade, shade, shade, 1)
    }
    indices.push(k, k + 1, k + 2, k, k + 2, k + 3)
  }
  function wall(a, b, lo, hi, tile, shade) {
    face(
      [
        [a[0], hi, a[1]],
        [b[0], hi, b[1]],
        [b[0], lo, b[1]],
        [a[0], lo, a[1]],
      ],
      tile,
      shade,
    )
  }
  const polar = (r, t) => [r * Math.cos(t), r * Math.sin(t)]
  const rad = Math.PI / 180
  function band(r, lo, hi, start, end, tile, pieces = 4, shade = 1) {
    for (let j = 0; j < pieces; j++) {
      const t = start + ((end - start) * j) / pieces,
        u = start + ((end - start) * (j + 1)) / pieces
      const tex = Array.isArray(tile) ? [tile[0] + (tile[2] * j) / pieces, tile[1], tile[2] / pieces, tile[3]] : tile
      wall(polar(r, t * rad), polar(r, u * rad), lo, hi, tex, shade)
    }
  }
  function stripe(r, width, h, start, end, color) {
    for (let a = start; a < end; a += 5) {
      const b = Math.min(end, a + 5)
      face(
        [
          [r, a],
          [r, b],
          [r + width, b],
          [r + width, a],
        ].map(([s, t]) => [s * Math.cos(t * rad), h, s * Math.sin(t * rad)]),
        color,
      )
    }
  }
  const falloff = (top, base) => [top, top, base, base]
  const rim = falloff([0.56, 0.65, 0.73], [0.94, 0.98, 1])
  const topLit = falloff([1, 1, 1], [0.52, 0.6, 0.7])
  // Short radial lights and load-bearing ribs beneath the ring.
  for (let i = 0; i < 24; i++) {
    const a = i * 15
    stripe(6.03, 3.96, 3.18, a, a + 14.95, i % 2 ? 1 : 7)
    stripe(6.08, 0.09, 3.165, a, a + 14.8, 4)
    stripe(8.99, 0.39, 3.165, a, a + 14.8, 0)
    stripe(9.04, 0.13, 3.154, a + 0.45, a + 14.5, 2)
    stripe(6.27, 2.65, 3.16, a, a + 0.95, 0)
    if (i % 2) stripe(7.04, 1.42, 3.15, a + 7, a + 8, 2)
  }
  for (const angle of [0, 180]) {
    for (const sign of [-1, 1]) {
      const a = angle + (sign < 0 ? -50 : 17)
      band(10.04, 4.75, 5.398, a, a + 33, 1, 8)
      for (let k = 0; k < 6; k++) {
        const t = a + k * 5.5
        band(10.049, 4.78, 5.37, t + 0.07, t + 5.43, 5, 2, topLit)
        band(10.063, 4.83, 4.94, t + 0.28, t + 5.2, 4, 2)
        band(10.068, 4.845, 4.886, t + 0.42, t + 4.92, 0, 2)
      }
      band(10.046, 5.33, 5.39, a, a + 33, 0, 8)
    }
    band(10.04, 4.615, 4.749, angle - 50, angle + 50, 7, 20)
    for (let k = -4; k < 4; k++) {
      const t = angle + k * 19.5
      band(8.954, 3.51, 4.58, t, t + 19.5, [3, 2, 1530, 508])
    }
    for (let i = -4; i < 4; i++) {
      const a = angle + i * 19.5
      band(10.048, 3.51, 4.6, a, a + 19.5, [3, 2, 1530, 508], 4, rim)
      band(10.055, 3.2, 3.51, a, a + 19.5, 0)
      band(10.066, 3.31, 3.37, a + 0.5, a + 19, 2)
      stripe(9.99, 0.07, 4.605, a, a + 19.5, 4)
    }
    band(10.087, 3.51, 4.6, angle - 10, angle + 10, [3, 514, 1530, 508], 8, rim)
  }
  let column = 0
  for (const x of [-1, 1])
    for (const z of [-1, 1])
      for (const swap of [0, 1]) {
        const cx = x * (swap ? 3.6 : 8.68),
          cz = z * (swap ? 8.68 : 3.6)
        for (let i = 0; i < 4; i++) {
          const point = (d) => [
            cx + 0.61 * Math.cos((i * Math.PI) / 2) + d * Math.sin((i * Math.PI) / 2),
            cz + 0.61 * Math.sin((i * Math.PI) / 2) - d * Math.cos((i * Math.PI) / 2),
          ]
          const shade = i % 2 ? 0.78 : 1
          const columnLight = falloff([shade * 0.89, shade * 0.97, shade], [0.5, 0.56, 0.63])
          wall(point(-0.55), point(0.55), 0.06, 3.194, [1544, 4, 500, 1390], columnLight)
          const digit = (d) => [
            cx + 0.619 * Math.cos((i * Math.PI) / 2) + d * Math.sin((i * Math.PI) / 2),
            cz + 0.619 * Math.sin((i * Math.PI) / 2) - d * Math.cos((i * Math.PI) / 2),
          ]
          wall(
            digit(0.35),
            digit(-0.35),
            2.077,
            2.417,
            [1546 + (column % 2) * 248, 1414 + Math.floor(column / 2) * 124, 240, 116],
            shade,
          )
          wall(point(-0.61), point(-0.55), 0.06, 3.194, 7)
          wall(point(0.55), point(0.61), 0.06, 3.194, 7)
        }
        column++
      }
  for (let i = 0; i < 36; i++) {
    stripe(10.45, 0.1, 0.033, 10 * i, 10 * i + 9.6, 3)
    stripe(10.62, 0.035, 0.014, 10 * i, 10 * i + 9.6, 0)
    stripe(10.74, 0.25, 0.014, 10 * i, 10 * i + 0.4, 3)
    stripe(6.3, 0.09, 3.513, 10 * i, 10 * i + 9.7, 3)
  }
  for (const sign of [-1, 1]) {
    for (let i = 0; i < 6; i++) {
      const x = sign * (12 + 2 * i)
      for (const side of [-1, 1]) {
        const z = side * 1.82
        face(
          [
            [x, 0.035, z],
            [x + 0.24 * sign, 0.035, z],
            [x + 0.55 * sign, 0.035, z + 0.4 * side],
            [x + 0.31 * sign, 0.035, z + 0.4 * side],
          ],
          3,
        )
      }
    }
  }
  for (let s of [-1, 1])
    for (let side of [-1, 1]) {
      for (let i = 0; i < 16; i++) {
        const x = s * (11 + i),
          z = side * 2.35
        face(
          [
            [x, 0.014, z],
            [x + 0.9 * s, 0.014, z],
            [x + 0.9 * s, 0.014, z + 0.08 * side],
            [x, 0.014, z + 0.08 * side],
          ],
          5,
        )
      }
    }
  for (const sign of [-1, 1]) {
    for (let i = 0; i < 8; i++) {
      const a = sign * (-44 + i * 11),
        b = a + 11 * sign,
        z = sign * 28.7
      wall([a, z], [b, z], 5.94, 13, 0)
      wall([a, z], [b, z], 7, 10.3, [3, 1027, 1530, 442], 0.9)
      wall([a, z], [b, z], 10.3, 13, [3, 1475, 1530, 442], 0.65)
    }
    for (let i = 0; i < 5; i++) {
      const a = sign * (28 - i * 11.2),
        b = a - 11.2 * sign,
        x = sign * 44.7
      wall([x, a], [x, b], 5.94, 7, 0)
      wall([x, a], [x, b], 7, 10.3, [3, 1027, 1530, 442])
      wall([x, a], [x, b], 10.3, 13, [3, 1475, 1530, 442], 0.65)
    }
  }
  // Tie the overhead light ring to the gallery.
  for (const sign of [-1, 1])
    for (const x of [-6, 6]) {
      const z = sign * 12.5,
        end = sign * 28.7
      for (const side of [-1, 1]) {
        const edge = x + side * 0.6
        wall([edge, z], [edge, end], 13.15, 14.5, 1)
        wall([edge + side * 0.01, z], [edge + side * 0.01, end], 13.55, 13.75, 4)
      }
      const beam = (w, y, t) =>
        face(
          [
            [x - w, y, z],
            [x + w, y, z],
            [x + w, y, end],
            [x - w, y, end],
          ],
          t,
        )
      beam(0.61, 13.12, 0)
      beam(0.05, 13.1, 2)
    }
  for (let i = 0; i < 24; i++) {
    const a = i * 15
    stripe(10, 4, 13.1, a, a + 15, 7)
    stripe(10.3, 0.25, 13.08, a + 0.3, a + 14.7, 2)
    stripe(13, 0.1, 13.08, a + 0.3, a + 14.7, 4)
    band(14, 13.09, 14.7, a, a + 15, 1)
    band(14.02, 13.3, 13.43, a + 0.3, a + 14.7, 2)
  }
  // Use the authored spiral rather than the staircase of collision wedges.
  for (const ramp of plan.shapes.filter((s) => s.kind === 'spiral')) {
    function point(a, r, offset) {
      const [x, z] = polar(r, (a + ramp.turn) * rad)
      return [x, Math.min(1, (ramp.a0 - a) / (ramp.a0 - ramp.a1)) * ramp.top + offset, z]
    }
    for (let a = ramp.a2; a < ramp.a0; a += 4) {
      const b = Math.min(a + 4, ramp.a0)
      for (const r of [ramp.r0 + 0.18, ramp.r1 - 0.24]) {
        face([point(a, r, 0.016), point(b, r, 0.016), point(b, r + 0.06, 0.016), point(a, r + 0.06, 0.016)], 1)
      }
      if ((a - ramp.a2) % 12 === 0) {
        for (const r of [ramp.r0 + 0.34, ramp.r1 - 0.65]) {
          face([point(a, r, 0.018), point(a + 0.95, r, 0.018), point(a + 0.95, r + 0.31, 0.018), point(a, r + 0.31, 0.018)], 3)
        }
      }
      // Keep the baked strip light visible above the dark reveal.
      if (point(b, 0, -0.23)[1] > 0) {
        for (const r of [ramp.r0 - 0.012, ramp.r1 + 0.012]) {
          face([point(a, r, -0.14), point(b, r, -0.14), point(b, r, -0.23), point(a, r, -0.23)], 1)
        }
      }
    }
  }
  // Inset armored inserts leave the bevels and contact shading of the original cover exposed.
  for (const box of plan.boxes) {
    if (!box.kind.startsWith('cover-')) continue
    const { x0, x1, z0, z1, y0, y1 } = box
    for (const side of [-1, 1])
      for (const alongX of [true, false]) {
        const lo = alongX ? x0 : z0,
          hi = alongX ? x1 : z1
        const edge = alongX ? (side > 0 ? z1 : z0) : side > 0 ? x1 : x0
        const at = (t) => (alongX ? [t, edge + side * 0.012] : [edge + side * 0.012, t])
        if (hi - lo < 1) continue
        const count = Math.ceil((hi - lo) / 2.6)
        for (let i = 0; i < count; i++) {
          const left = lo + 0.105 + ((hi - lo) * i) / count,
            right = lo - 0.105 + ((hi - lo) * (i + 1)) / count
          wall(at(left), at(right), y0 + 0.17, y0 + 0.31, 1)
          wall(at(left), at(right), y1 - 0.45, y1 - 0.19, [6, 60, 372, 368], 0.86)
          wall(at(left), at(left + 0.32), y1 - 0.55, y1 - 0.48, 3)
          if (y1 - y0 > 2) wall(at(left), at(left + 0.38), y0 + 0.39, y0 + 0.68, [46, 1522, 284, 215], 0.8)
        }
      }
  }
  // Recessed service rails flank the approach. The short illuminated
  // sections face the same way as the strips in the team galleries.
  for (const team of [-1, 1]) {
    const light = team < 0 ? [1, 0.32, 0.18] : [0.18, 0.6, 1]
    const dim = light.map(v => v * 0.63)
    for (const side of [-1, 1]) {
      const deck = (a, b, z, w, y, tile, shade) => face([
        [team * a, y, side * z], [team * b, y, side * z],
        [team * b, y, side * (z + w)], [team * a, y, side * (z + w)]
      ], tile, shade)
      deck(10.9, 28.9, 3.48, 0.38, 0.006, 0)
      for (let i = 0; i < 6; i++) {
        const x = 11 + 3 * i
        deck(x, x + 2.8, 3.51, 0.32, 0.01, [400, 150, 345, 135])
        deck(x + 0.08, x + 2.72, 3.51, 0.052, 0.014, 4)
        deck(x + 0.16, x + 1.95, 3.65, 0.12, 0.015, 2, [light, dim, dim, light])
        deck(x + 0.16, x + 1.95, 3.78, 0.046, 0.015, 5, [dim, dim, dim, dim])
      }
    }
  }
  // Service hatches with a shadowed intake on the two broad faces of tall barricades.
  for (const box of plan.boxes) {
    if (box.kind !== 'cover-head') continue
    const { x0, x1, z0, z1, y0 } = box
    const alongX = x1 - x0 > z1 - z0
    for (const side of [-1, 1]) {
      const x = (x0 + x1) / 2, z = (z0 + z1) / 2
      const at = d => alongX ? [x + d, (side > 0 ? z1 : z0) + 0.014 * side]
        : [(side > 0 ? x1 : x0) + 0.014 * side, z + d]
      wall(at(-0.57), at(0.57), y0 + 0.76, y0 + 1.66, [10, 1483, 364, 404], topLit)
      wall(at(-0.57), at(0.57), y0 + 1.66, y0 + 1.69, 4)
    }
  }
  // Equipment bays at the perimeter, below the team lighting.
  for (const side of [-1, 1]) {
    for (let i = 0; i < 16; i++) {
      const x = -44 + i * 5.5
      const z = side * 27.974
      wall([x + 0.08, z], [x + 5.42, z], 4.95, 5.44, [4, 1475, 1530, 442], 0.84)
      if (x >= 16.5 || x <= -22) {
        wall([x + 0.09, z], [x + 5.41, z], 0.16, 0.44, 1)
        wall([x + 0.12, z], [x + 0.41, z], 0.45, 4.94, 4)
        wall([x + 0.62, z], [x + 1.53, z], 3.99, 4.08, 3)
      }
    }
  }
  return { positions, indices, uvs, colors }
}
