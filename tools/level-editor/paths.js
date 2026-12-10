// Paths: tracks, enemy routes, rails and rivers as lines of points with a width. Drag a point to
// move it, drag the path to move all of it, double-click it to add a point, Delete removes the
// selected point. Rules can ask for a minimum width and a widest-allowed bend (minRadius).
window.LE_SHAPES = window.LE_SHAPES || {}
window.LE_SHAPES.paths = (E) => {
  const { C, KINDS, P, esc, fmt, r3, HAIR, GRID } = E
  let drag = null
  const paths = () => E.level.paths
  const find = (id) => paths().find((p) => p.id === id)
  const d = (p) => p.pts.map((q, i) => `${i ? 'L' : 'M'}${P(...q).join(' ')}`).join('') + (p.closed ? 'Z' : '')
  const kind = (p) => KINDS.get(p.kind) ?? { label: p.kind, colour: '#888' }
  const radius = (a, b, c) => {
    const ab = Math.hypot(b[0] - a[0], b[1] - a[1]), bc = Math.hypot(c[0] - b[0], c[1] - b[1]), ca = Math.hypot(a[0] - c[0], a[1] - c[1])
    const area = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) / 2
    return area < 1e-9 ? Infinity : (ab * bc * ca) / (4 * area)
  }
  return {
    init() { E.level.paths ??= [] },
    drawUnder() {
      return paths().map((p) => {
        const k = kind(p), sel = E.S.sel === p.id
        return `<path class="pa" data-path="${p.id}" d="${d(p)}" fill="none" stroke="${esc(k.colour)}" stroke-width="${p.width}" stroke-linejoin="round" stroke-linecap="round" opacity="${sel ? 0.95 : 0.75}"><title>${esc(k.label)}</title></path>`
          + `<path d="${d(p)}" fill="none" stroke="${sel ? 'var(--sel)' : '#fff'}" stroke-width="${HAIR * (sel ? 2.5 : 1.2)}" stroke-dasharray="${HAIR * 6} ${HAIR * 5}" pointer-events="none"/>`
      }).join('')
    },
    drawOver() {
      let h = ''
      const orig = new Map((E.orig.paths ?? []).map((p) => [p.id, p]))
      for (const p of paths()) {
        const o = orig.get(p.id)
        if (o && JSON.stringify(o.pts) !== JSON.stringify(p.pts)) h += `<path class="orig" d="${d(o)}"/>`
        if (E.S.sel !== p.id) continue
        p.pts.forEach((q, i) => { const [a, b] = P(...q); h += `<circle class="hd" data-pt="${p.id}:${i}" cx="${a}" cy="${b}" r="${GRID * (E.S.selPt === i ? 0.45 : 0.32)}"${E.S.selPt === i ? ' style="fill:var(--sel)"' : ''}/>` })
      }
      return h
    },
    pointerDown(e, w) {
      const pt = e.target.closest('[data-pt]'), pa = e.target.closest('[data-path]')
      if (pt) { const [id, i] = pt.dataset.pt.split(':'); E.S.sel = id; E.S.selPt = +i; drag = { id, i: +i, w, o: E.clone(find(id).pts) }; E.render(); return true }
      if (pa) { E.S.sel = pa.dataset.path; E.S.selPt = null; drag = { id: E.S.sel, i: null, w, o: E.clone(find(E.S.sel).pts) }; E.render(); return true }
      return false
    },
    pointerMove(e, w) {
      if (!drag) return
      const p = find(drag.id), dx = E.snap(w.x - drag.w.x), dy = E.snap(w.y - drag.w.y)
      p.pts = drag.o.map((q, i) => (drag.i == null || i === drag.i ? [r3(q[0] + dx), r3(q[1] + dy)] : q))
      E.render()
    },
    pointerUp() { drag = null },
    dblclick(e, w) {
      const pa = e.target.closest('[data-path]'); if (!pa) return false
      const p = find(pa.dataset.path); let best = null
      const n = p.closed ? p.pts.length : p.pts.length - 1
      for (let i = 0; i < n; i++) {
        const a = p.pts[i], b = p.pts[(i + 1) % p.pts.length], vx = b[0] - a[0], vy = b[1] - a[1], L = vx * vx + vy * vy || 1
        const t = Math.max(0, Math.min(1, ((w.x - a[0]) * vx + (w.y - a[1]) * vy) / L)), q = [a[0] + vx * t, a[1] + vy * t]
        const dist = Math.hypot(w.x - q[0], w.y - q[1]); if (!best || dist < best.dist) best = { i, q, dist }
      }
      E.checkpoint(); p.pts.splice(best.i + 1, 0, [E.snap(best.q[0]), E.snap(best.q[1])]); E.S.sel = p.id; E.S.selPt = best.i + 1
      return true
    },
    inspector(box, id) {
      const p = find(id); if (!p) return false
      const same = C.kinds.filter((k) => k.path)
      box.innerHTML = `<h2>${esc(kind(p).label)}</h2><div class="ins"><span>width</span><input type="number" step="any" id="pw" style="grid-column:span 2">
        ${same.length > 1 ? `<span>kind</span><select id="pk" style="grid-column:span 2">${same.map((k) => `<option value="${esc(k.id)}">${esc(k.label)}</option>`).join('')}</select>` : ''}
        <span>loop</span><label class="tog" style="grid-column:span 2"><input type="checkbox" id="pc"> joins back to its start</label></div>
        <p class="muted">${p.pts.length} points${E.S.selPt != null ? `; point ${E.S.selPt + 1} at ${fmt(p.pts[E.S.selPt][0])}, ${fmt(p.pts[E.S.selPt][1])}` : ''}. Double-click the path to add a point.</p>
        <div class="row">${E.S.selPt != null && p.pts.length > 2 ? '<button id="pdelpt">Delete point</button>' : ''}<button id="pdel">Delete path</button></div>`
      const pw = document.getElementById('pw'); pw.value = p.width
      pw.onchange = () => { const v = parseFloat(pw.value); if (v > 0) { E.checkpoint(); p.width = v; E.commit() } }
      const pk = document.getElementById('pk'); if (pk) { pk.value = p.kind; pk.onchange = () => { E.checkpoint(); p.kind = pk.value; E.commit() } }
      const pc = document.getElementById('pc'); pc.checked = !!p.closed; pc.onchange = () => { E.checkpoint(); p.closed = pc.checked; E.commit() }
      document.getElementById('pdelpt')?.addEventListener('click', () => this.remove(id, E.S.selPt))
      document.getElementById('pdel').onclick = () => this.remove(id, null)
      return true
    },
    remove(id, pt) {
      const p = find(id); if (!p) return false
      E.checkpoint()
      if (pt != null && p.pts.length > 2) { p.pts.splice(pt, 1); E.S.selPt = null }
      else { E.level.paths = paths().filter((q) => q !== p); E.S.sel = null }
      E.commit(); return true
    },
    addPath(k, x, y) {
      E.checkpoint()
      const g = GRID * 3, p = { id: 'p' + Date.now().toString(36), kind: k.id, width: k.width ?? GRID, closed: false, pts: [[E.snap(x - g), E.snap(y)], [E.snap(x), E.snap(y)], [E.snap(x + g), E.snap(y)]] }
      paths().push(p); E.S.sel = p.id; E.S.selPt = null; E.commit()
    },
    checks() {
      const out = [], R = C.rules ?? {}
      for (const p of paths()) {
        const k = kind(p)
        if (R.minWidth && p.width < R.minWidth) out.push({ msg: `${k.label} is ${fmt(p.width)} wide; at least ${R.minWidth} is needed.`, at: p.pts[0] })
        if (!R.minRadius) continue
        const n = p.pts.length
        for (let i = 0; i < n; i++) {
          if (!p.closed && (i === 0 || i === n - 1)) continue
          const rad = radius(p.pts[(i - 1 + n) % n], p.pts[i], p.pts[(i + 1) % n])
          if (rad < R.minRadius) out.push({ msg: `${k.label} bends too tightly at point ${i + 1} (radius ${fmt(rad)}, at least ${R.minRadius}).`, at: p.pts[i] })
        }
      }
      return out
    },
    changes() {
      const out = [], orig = new Map((E.orig.paths ?? []).map((p) => [p.id, p])), ids = new Set(paths().map((p) => p.id))
      for (const p of paths()) {
        const o = orig.get(p.id), k = kind(p)
        if (!o) { out.push(`Added: ${k.label} with ${p.pts.length} points`); continue }
        const bits = []
        if (o.pts.length !== p.pts.length) bits.push(`${p.pts.length > o.pts.length ? 'added' : 'removed'} ${Math.abs(p.pts.length - o.pts.length)} point(s)`)
        const moved = p.pts.filter((q, i) => o.pts[i] && (o.pts[i][0] !== q[0] || o.pts[i][1] !== q[1])).length
        if (moved && o.pts.length === p.pts.length) bits.push(`moved ${moved} point(s)`)
        if (o.width !== p.width) bits.push(`width ${fmt(o.width)} → ${fmt(p.width)}`)
        if (!!o.closed !== !!p.closed) bits.push(p.closed ? 'now a loop' : 'no longer a loop')
        if (o.kind !== p.kind) bits.push(`now ${k.label}`)
        if (bits.length) out.push(`Changed: ${kind(o).label}: ${bits.join(', ')}`)
      }
      for (const o of orig.values()) if (!ids.has(o.id)) out.push(`Removed: ${kind(o).label}`)
      return out
    },
  }
}
