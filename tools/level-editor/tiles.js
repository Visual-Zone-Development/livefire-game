// Tiles: a grid level stored as rows of characters (one per cell, a legend of tile kinds), with
// markers and pieces on top. Paint and erase with a tile brush; a jump rule draws what a player
// can reach and flags what they can't (reach.js).
window.LE_SHAPES = window.LE_SHAPES || {}
window.LE_SHAPES.tiles = (E) => {
  const { C, KINDS, P, esc, HAIR, GRID } = E
  const EMPTY = C.emptyChar ?? '.'
  const BYCHAR = new Map(C.kinds.filter((k) => k.tile).map((k) => [k.char, k]))
  const JUMP = C.rules?.jump
  let painting = null, hoverCell = null, showReach = !!JUMP, cache = null
  const rows = () => E.level.rows
  const cols = () => Math.max(...rows().map((r) => r.length))
  const cellAt = (w) => [Math.floor(w.x - C.bounds.x0), Math.floor(w.y - C.bounds.y0)]
  const setCell = (c, r, ch) => {
    const R = rows(); if (r < 0 || r >= R.length || c < 0 || c >= cols()) return false
    const line = R[r].padEnd(cols(), EMPTY); if (line[c] === ch) return false
    R[r] = line.slice(0, c) + ch + line.slice(c + 1); return true
  }
  const brushChar = () => (E.S.brush ? KINDS.get(E.S.brush)?.char ?? EMPTY : EMPTY)
  function paint(w) {
    const [c, r] = cellAt(w), ch = brushChar()
    let did = setCell(c, r, ch)
    if (E.mirrorOn() && C.mirror === 'x') did = setCell(cols() - 1 - c, r, ch) || did
    if (E.mirrorOn() && C.mirror === 'y') did = setCell(c, rows().length - 1 - r, ch) || did
    if (did) { cache = null; E.render() }
  }
  function reachInfo() {
    if (!JUMP) return null
    const key = rows().join('\n') + JSON.stringify(E.level.items.filter((it) => it.kind === JUMP.start))
    if (cache?.key === key) return cache
    const start = E.level.items.find((it) => it.kind === JUMP.start)
    const solid = (ch) => { const k = BYCHAR.get(ch); return !!k && k.solid !== false }
    const deadly = (ch) => !!BYCHAR.get(ch)?.deadly
    const res = start ? jumpReach(rows(), { solid, deadly }, JUMP, [Math.floor(start.x - C.bounds.x0), Math.floor(start.y - C.bounds.y0)]) : { reach: new Set(), stand: new Set() }
    cache = { key, start, ...res }
    return cache
  }
  const arc = (c, r, dir) => {
    const pts = []
    for (let i = 0; i <= 16; i++) { const t = i / 16; pts.push(P(c + 0.5 + dir * (JUMP.across + 1) * t, r + 1 - JUMP.up * 4 * t * (1 - t) - 0.5).join(',')) }
    return `<polyline points="${pts.join(' ')}" fill="none" stroke="#2b9348" stroke-width="${HAIR * 2}" stroke-dasharray="${HAIR * 4} ${HAIR * 3}" pointer-events="none"/>`
  }
  return {
    init() {
      const lv = E.level; lv.rows ??= []
      const w = Math.max(C.bounds.x1 - C.bounds.x0, cols() || 0)
      for (let r = 0; r < C.bounds.y1 - C.bounds.y0; r++) lv.rows[r] = (lv.rows[r] ?? '').padEnd(w, EMPTY)
    },
    drawUnder() {
      let h = ''
      rows().forEach((line, r) => {
        let c = 0
        while (c < line.length) {
          const ch = line[c]; let e = c + 1
          while (e < line.length && line[e] === ch) e++
          const k = BYCHAR.get(ch)
          if (k) {
            if (k.image) for (let i = c; i < e; i++) { const q = E.rectOf({ x0: C.bounds.x0 + i, x1: C.bounds.x0 + i + 1, y0: C.bounds.y0 + r, y1: C.bounds.y0 + r + 1 }); h += `<image href="${esc(k.image)}" x="${q.x}" y="${q.y}" width="${q.w}" height="${q.h}" preserveAspectRatio="none" style="image-rendering:pixelated" pointer-events="none"/>` }
            else { const q = E.rectOf({ x0: C.bounds.x0 + c, x1: C.bounds.x0 + e, y0: C.bounds.y0 + r, y1: C.bounds.y0 + r + 1 }); h += `<rect x="${q.x}" y="${q.y}" width="${q.w}" height="${q.h}" fill="${esc(k.colour)}" pointer-events="none"/>` }
          }
          c = e
        }
      })
      const orig = E.orig.rows ?? []
      rows().forEach((line, r) => { for (let c = 0; c < line.length; c++) if ((orig[r]?.[c] ?? EMPTY) !== line[c]) { const q = E.rectOf({ x0: C.bounds.x0 + c, x1: C.bounds.x0 + c + 1, y0: C.bounds.y0 + r, y1: C.bounds.y0 + r + 1 }); h += `<rect x="${q.x + HAIR}" y="${q.y + HAIR}" width="${q.w - 2 * HAIR}" height="${q.h - 2 * HAIR}" fill="none" stroke="var(--sel)" stroke-width="${HAIR * 1.5}" pointer-events="none"/>` } })
      return h
    },
    drawOver() {
      const info = showReach && reachInfo(); if (!info) return ''
      let h = ''
      for (const k of info.stand) {
        const [c, r] = k.split(',').map(Number), ok = info.reach.has(k)
        const [a, b] = P(C.bounds.x0 + c, C.bounds.y0 + r + 1), [d, e] = P(C.bounds.x0 + c + 1, C.bounds.y0 + r + 1)
        h += `<line x1="${a}" y1="${b}" x2="${d}" y2="${e}" stroke="${ok ? '#2b9348' : '#e5383b'}" stroke-width="${HAIR * 3}" opacity="${ok ? 0.8 : 0.6}" pointer-events="none"/>`
      }
      if (hoverCell && info.stand.has(hoverCell.join(','))) h += arc(C.bounds.x0 + hoverCell[0], C.bounds.y0 + hoverCell[1], 1) + arc(C.bounds.x0 + hoverCell[0], C.bounds.y0 + hoverCell[1], -1)
      return h
    },
    hover(w) { const next = w ? cellAt(w) : null; if (String(next) === String(hoverCell)) return false; hoverCell = next; return showReach },
    pointerDown(e, w) { if (E.S.tool !== 'brush') return false; painting = true; paint(w); return true },
    pointerMove(e, w) { if (painting) paint(w) },
    pointerUp() { painting = null; cache = null },
    renderBar() {
      const bar = document.getElementById('shapebar')
      if (!bar.dataset.built) {
        bar.dataset.built = '1'
        bar.innerHTML = `<span class="seg"><button id="tsel">Select</button><button id="tbrush">Paint</button></span>${JUMP ? '<label class="tog"><input type="checkbox" id="treach" checked> Show jump reach</label>' : ''}`
        document.getElementById('tsel').onclick = () => { E.S.tool = 'select'; E.markPalette(); E.render() }
        document.getElementById('tbrush').onclick = () => { E.S.tool = 'brush'; E.S.brush ??= C.kinds.find((k) => k.tile)?.id ?? null; E.S.sel = null; E.markPalette(); E.render() }
        const t = document.getElementById('treach'); if (t) t.onchange = () => { showReach = t.checked; E.render() }
      }
      document.getElementById('tsel').setAttribute('aria-pressed', E.S.tool !== 'brush')
      document.getElementById('tbrush').setAttribute('aria-pressed', E.S.tool === 'brush')
    },
    toolHelp() {
      const k = E.S.brush ? KINDS.get(E.S.brush) : null
      return E.S.tool === 'brush' ? `<p class="muted">Painting <b>${esc(k?.label ?? 'empty (erase)')}</b>: click or drag across cells. Pick another tile on the right, or press Select (Esc) to move pieces.</p>`
        : JUMP ? `<p class="muted">Green ledges can be reached from the start (a jump rises ${JUMP.up} cells and clears a ${JUMP.across}-cell gap); red ones can't. Hover a ledge to see the jump.</p>` : ''
    },
    checks() {
      const info = reachInfo(); if (!info) return []
      if (!info.start) return [{ msg: `Place a ${KINDS.get(JUMP.start)?.label ?? JUMP.start} to check what can be reached.` }]
      const out = []
      for (const it of E.level.items) {
        if (!(JUMP.reach ?? []).includes(it.kind)) continue
        const x = 'x' in it ? it.x : (it.x0 + it.x1) / 2, y = 'y' in it ? it.y : (it.y0 + it.y1) / 2
        const c = Math.floor(x - C.bounds.x0), r = Math.floor(y - C.bounds.y0)
        let ok = false
        for (const k of info.reach) { const [c2, r2] = k.split(',').map(Number); if (Math.abs(c2 - c) <= Math.ceil((JUMP.across + 1) / 2) && r2 - r >= 0 && r2 - r <= JUMP.up) { ok = true; break } }
        if (!ok) out.push({ msg: `${KINDS.get(it.kind)?.label ?? it.kind} at column ${c}, row ${r} can't be reached from the start (a jump rises ${JUMP.up} and clears a ${JUMP.across}-cell gap).`, at: [x, y] })
      }
      return out
    },
    changes() {
      const orig = E.orig.rows ?? [], tally = new Map(); let n = 0, c0 = Infinity, c1 = -1, r0 = Infinity, r1 = -1
      rows().forEach((line, r) => { for (let c = 0; c < line.length; c++) { const a = orig[r]?.[c] ?? EMPTY, b = line[c]; if (a === b) continue; n++; c0 = Math.min(c0, c); c1 = Math.max(c1, c); r0 = Math.min(r0, r); r1 = Math.max(r1, r); const key = `${BYCHAR.get(a)?.label ?? 'empty'} → ${BYCHAR.get(b)?.label ?? 'empty'}`; tally.set(key, (tally.get(key) ?? 0) + 1) } })
      if (!n) return []
      const span = (w, a, b) => (a === b ? `${w} ${a}` : `${w}s ${a}–${b}`)
      return [`Painted ${n} cell${n > 1 ? 's' : ''} in ${span('column', c0, c1)}, ${span('row', r0, r1)}: ${[...tally].map(([k, v]) => `${v} ${k}`).join(', ')}`]
    },
  }
}
