// One sheet and one mesh. Coordinates follow the flat faces in build_plans.py.
// Signs are read from the yard, so reverse the vertex order on the opposite end.
export function drillyardLayout() {
  const positions = [], indices = [], uvs = []
  const glass = [0, 4, 1024, 248]
  const sign = (i) => [0, 264 + i * 240, 1024, 232]
  const [white, amber, slate, light] = [0, 1, 2, 3].map(i => [i * 256 + 110, 1000, 24, 10])
  function quad(points, [x, y, w, h]) {
    const k = positions.length / 3
    for (const p of points) positions.push(...p)
    for (const [u, v] of [[x, y], [x + w, y], [x + w, y + h], [x, y + h]]) uvs.push(u / 1024, 1 - v / 1024)
    indices.push(k, k + 1, k + 2, k, k + 2, k + 3)
  }
  function panel([x, z], [u, v], lo, hi, tile) {
    quad([[x, hi, z], [u, hi, v], [u, lo, v], [x, lo, z]], tile)
  }
  function stripe(x0, x1, z0, z1, tile) {
    const y = 0.012
    quad([[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]], tile)
  }
  for (const s of [-1, 1]) {
    // Thresholds on the flat approaches, stopping short of the split ramps.
    for (let i = 0; i < 8; i++) stripe(s * 38, s * 41, 27 + i * 0.9, 27.52 + i * 0.9, white)
    for (let x = 22; x <= 34; x += 4) stripe(s * x, s * (x + 1.65), 32.33, 32.49, amber)
    for (const z of [26.4, 34.45]) stripe(s * 26, s * 44, z, z + 0.12, white)
    // Service lane crossing the open apron from the base ramp to the runway.
    // Break the edge lines at the tower entrance and before the two crates.
    for (const [a, b] of [[-2.5, 15.25], [18.75, 21.5]]) {
      for (const x of [21, 27]) stripe(s * x, s * (x + 0.12), a, b, white)
    }
    for (let z = -1; z < 22; z += 4) stripe(s * 24, s * 24.15, z, z + 1.6, amber)
    for (let i = 0; i < 6; i++) stripe(s * (21.55 + i * 0.9), s * (22.04 + i * 0.9), 1, 3, white)
    // Observation band on the control room's solid front, chamfer and side.
    const front = [[4.62 * s, 17.98], [9.9 * s, 17.98]]
    panel(...(s < 0 ? front.reverse() : front), 3.66, 5.6, sign(0))
    panel([10.62 * s, 17.63], [12.92 * s, 20.84], 3.66, 5.6, glass)
    panel([13.02 * s, 21.1], [13.02 * s, 26.35], 3.66, 5.6, glass)
    panel([4.7 * s, 17.97], [9.8 * s, 17.97], 3.38, 3.45, light)
    // The tower has a doorway below the transom. Keep its opening completely clear.
    const end = (x, a, b, lo, hi, tile) =>
      panel([s * x, s < 0 ? a : b], [s * x, s < 0 ? b : a], lo, hi, tile)
    end(29.98, 15.65, 18.35, 3, 4.38, glass)
    end(29.98, 18.65, 24.3, 2.82, 4.38, sign(1))
    end(35.98, -18.95, -16.65, 4.2, 5.95, glass)
    end(35.98, -10.3, -8.65, 4.2, 5.95, glass)
    end(19.02, -8.7, -17.55, 5.05, 7.35, sign(2))
    // A recessed service band high on the north wall.
    for (let i = 0; i < 4; i++) {
      const x = 14 + i * 7.5
      panel([s * x, 34.98], [s * (x + 7.3), 34.98], 6.1, 7.95, glass)
      panel([s * x, 34.98], [s * (x + 7.3), 34.98], 5.7, 5.95, slate)
      panel([s * x, 34.97], [s * (x + 3), 34.97], 5.76, 5.88, light)
    }
  }
  return { positions, indices, uvs }
}
