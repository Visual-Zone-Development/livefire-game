// Flush paint and inset fixtures. All coordinates describe the west approach in
// concept/maps/bastion.json. Rotate it around the Core for the other team.
export function bastionLayout() {
  const batch = () => ({ positions: [], indices: [], uvs: [] })
  const paint = batch(), lamps = batch(), spill = batch()
  for (const s of [1, -1]) {
    // Corners follow the artwork clockwise from top left. UVs in atlas pixels.
    function strip(point, left, right, top, bottom, v0, v1, u0 = 0, u1 = 1024, data = paint) {
      const n = data.positions.length / 3
      for (const [u, v] of [[left, top], [right, top], [right, bottom], [left, bottom]]) {
        const [x, y, z] = point(u, v)
        data.positions.push(x * s, y, z * s)
      }
      data.indices.push(n, n + 1, n + 2, n, n + 2, n + 3)
      data.uvs.push(u0 / 1024, v0 / 1024, u1 / 1024, v0 / 1024, u1 / 1024, v1 / 1024, u0 / 1024, v1 / 1024)
    }
    function fixture(face, centre, y, width, reach) {
      const h = width * 0.06
      strip(face, centre - width / 2, centre + width / 2, y - h * 0.85, y - reach, 0, 1024, 0, 1024, spill)
      strip(face, centre - width / 2, centre + width / 2, y + h, y - h, 362, 482)
      strip(face, centre - width * 0.41, centre + width * 0.41, y + h * 0.32, y - h * 0.19, 0, 1, 0, 1, lamps)
    }
    const wall = (x) => (u, y) => [x - 0.004, y, -u]
    const ramp = (x, z) => [x, (x + 10) / 2 + 0.005, z]
    const floor = (x, z) => [x, 0.005, z]
    const side = s === 1 ? 0 : 512
    strip(wall(-4), 2.36, 3.52, 4.91, 4.11, 0, 340, side, side + 512)
    fixture(wall(-4), 2.93, 5.05, 1.34, 1.08)
    fixture(wall(-4), -2.93, 3.78, 1.34, 0.53)
    strip(wall(-1), -0.78, 0.78, 3.94, 3.48, 850, 1024, 232, 792)
    fixture(wall(-1), 0, 3.32, 1.35, 0.25)
    // Short pools on the deck and at the feet of the side covers.
    const deck = (z, x) => [x, 3.005, z]
    strip(deck, -0.88, 0.88, -1.02, -2.44, 0, 1024, 0, 1024, spill)
    for (const d of [-1, 1]) {
      strip((z, x) => floor(x, z), d * 6 - 1.72, d * 6 + 1.72, -8.78, -10.9, 0, 1024, 0, 1024, spill)
      strip(floor, -8.73, -7.27, d * 4.22, d * 3.03, 0, 1024, 0, 1024, spill)
      const z = 1.8 * d
      strip(ramp, -9.88, -4.12, z - 0.085, z + 0.085, 504, 618)
      strip(floor, -11.46, -10.12, z - 0.09, z + 0.09, 636, 738)
      strip(floor, -18, -12.55, z - 0.09, z + 0.09, 636, 738)
      const lane = d * 3.47
      strip(floor, -17, -4.2, lane - 0.095, lane + 0.095, 636, 738)
      const cover = wall(-8.75)
      fixture(cover, d * 6, 2.13, 2.98, 1.72)
      strip(cover, d * 6 - 0.8, d * 6 + 0.8, 1.89, 0.82, 0, 340, side, side + 512)
      strip(cover, d * 6 - 1.22, d * 6 + 1.22, 0.51, 0.36, 764, 824)
      const flank = (u, y) => [-8 + d * u, y, d * 4.246]
      fixture(flank, 0, 2.14, 1.27, 1.22)
      strip(flank, -0.42, 0.42, 1.15, 0.66, 860, 1002, 0, 230)
      strip(flank, -0.59, 0.59, 0.53, 0.4, 764, 824, 0, 540)
    }
    strip((z, x) => floor(x, z), -1.55, 1.55, -10.34, -10.15, 764, 824)
  }
  return [paint, lamps, spill]
}
