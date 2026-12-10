// Which standing spots of a tile level a player can get to with a given jump, from a start cell.
// A guide, not the game's physics: it ignores walls in the middle of a jump and moving platforms,
// so a gap it calls clearable is checked in the game itself. Pure: no page, no DOM.
//
//   jumpReach(rows, { solid, deadly }, { up, across }, [startCol, startRow])
//     rows    level rows top to bottom, one character per cell
//     solid   (ch) => true for cells you can stand on and can't pass through
//     deadly  (ch) => true for cells that kill (spikes, lava): never a place to stand
//     up      how many cells a full jump rises; across: the widest gap of open cells it clears
//   → { reach: Set of "c,r" standing spots reached, stand: Set of every standing spot }
// A standing spot is an open cell with a solid cell under it. Off the sides is wall; off the
// bottom is a pit.
function jumpReach(rows, { solid, deadly = () => false }, { up, across }, [sc, sr]) {
  const H = rows.length, Wd = Math.max(0, ...rows.map((r) => r.length))
  const ch = (c, r) => rows[r]?.[c] ?? ''
  const S = (c, r) => (c < 0 || c >= Wd ? true : r < 0 || r >= H ? false : solid(ch(c, r)))
  const D = (c, r) => r >= 0 && r < H && c >= 0 && c < Wd && deadly(ch(c, r))
  const standAt = (c, r) => r >= 0 && r + 1 < H && !S(c, r) && !D(c, r) && S(c, r + 1) && !D(c, r + 1)
  const stand = new Set()
  for (let r = 0; r < H; r++) for (let c = 0; c < Wd; c++) if (standAt(c, r)) stand.add(c + ',' + r)
  // falling from an open cell: the first spot it lands on, or null (a pit or something deadly)
  const land = (c, r) => { for (let y = Math.max(r, 0); y < H; y++) { if (S(c, y) || D(c, y)) return null; if (standAt(c, y)) return y } return null }
  const reach = new Set(), queue = []
  const visit = (c, r) => { const k = c + ',' + r; if (stand.has(k) && !reach.has(k)) { reach.add(k); queue.push([c, r]) } }
  const r0 = land(sc, sr); if (r0 != null) visit(sc, r0)
  const FALL = Math.max(12, up * 4)
  while (queue.length) {
    const [c, r] = queue.shift()
    for (const dc of [-1, 1]) if (!S(c + dc, r)) { const y = land(c + dc, r); if (y != null) visit(c + dc, y) } // walk, or walk off
    if (S(c, r - 1)) continue // no room to jump
    for (let r2 = r - up; r2 <= r + FALL && r2 < H; r2++) {
      const span = across + 1 + Math.max(0, Math.floor((r2 - r) / 2)) // clear `across` open cells; falling further carries further
      for (let dc = -span; dc <= span; dc++) if (dc !== 0 || r2 !== r) visit(c + dc, r2)
    }
  }
  return { reach, stand }
}
