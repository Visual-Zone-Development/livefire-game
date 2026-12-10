// Blocks: a 3D level made of boxes (walls, cover, decks) and ramps, seen from above. Each piece has
// a bottom and top height (h0, h1); levels filter what's drawn solid, and a ramp shows which way
// it rises. Flat decks (kind.slab) are drawn see-through so what's under them still shows.
window.LE_SHAPES = window.LE_SHAPES || {}
window.LE_SHAPES.blocks = (E) => {
  const { C, KINDS, P, esc, fmt, HAIR, TEXT } = E
  const LEVELS = C.levels ?? []
  let lvl = LEVELS[0]?.id ?? null
  const kind = (it) => KINDS.get(it.kind) ?? {}
  return {
    visible(it) {
      const L = LEVELS.find((l) => l.id === lvl); if (!L?.h) return 'solid'
      const h0 = it.h0 ?? 0, h1 = it.h1 ?? h0
      return h0 < L.h[1] && h1 > L.h[0] ? 'solid' : 'ghost'
    },
    order: (a, b) => (!!kind(b).slab - !!kind(a).slab) || ((a.h0 ?? 0) - (b.h0 ?? 0)) || ((a.h1 ?? 0) - (b.h1 ?? 0)),
    itemExtra(it, r) {
      let h = ''
      if (it.rise) {
        const cx = (it.x0 + it.x1) / 2, cy = (it.y0 + it.y1) / 2
        const ends = { '+x': [[it.x0, cy], [it.x1, cy]], '-x': [[it.x1, cy], [it.x0, cy]], '+y': [[cx, it.y0], [cx, it.y1]], '-y': [[cx, it.y1], [cx, it.y0]] }[it.rise]
        if (ends) {
          const [a, b] = P(...ends[0]), [c, d] = P(...ends[1])
          h += `<line x1="${a + (c - a) * 0.15}" y1="${b + (d - b) * 0.15}" x2="${a + (c - a) * 0.85}" y2="${b + (d - b) * 0.85}" stroke="#56607a" stroke-width="${HAIR * 2.2}" marker-end="url(#ar)" pointer-events="none"/>`
          h += `<text x="${(a + c) / 2}" y="${(b + d) / 2 - TEXT * 0.5}" font-size="${TEXT}" text-anchor="middle" fill="#56607a">up</text>`
        }
      } else if (it.h1 != null && !kind(it).locked && Math.min(r.w, r.h) >= TEXT * 1.6 && Math.max(r.w, r.h) >= TEXT * 2.5) {
        h += `<text x="${r.x + r.w / 2}" y="${r.y + r.h / 2 + TEXT * 0.35}" font-size="${TEXT}" text-anchor="middle" fill="${kind(it).slab ? '#2c3650' : '#fff'}">${esc(fmt(it.h1))}</text>`
      }
      return h
    },
    renderBar() {
      const bar = document.getElementById('shapebar')
      if (!LEVELS.length) return
      if (!bar.dataset.built) {
        bar.dataset.built = '1'
        bar.innerHTML = `<span class="seg" role="group" aria-label="Level">${LEVELS.map((l) => `<button data-l="${esc(l.id)}">${esc(l.label)}</button>`).join('')}</span>`
        bar.firstChild.onclick = (e) => { const b = e.target.closest('button'); if (b) { lvl = b.dataset.l; E.render() } }
      }
      for (const b of bar.querySelectorAll('[data-l]')) b.setAttribute('aria-pressed', b.dataset.l === lvl)
    },
  }
}
