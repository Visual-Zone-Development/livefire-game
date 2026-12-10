// Level editor core: views, pan and zoom, selection, moving and resizing pieces, the palette,
// notes, mirroring, undo, checks, the changes list and saving. The shape files (tiles, blocks,
// objects, paths) add what their kind of level needs. build.mjs inlines them before this file,
// with {config, level} as JSON (references/config.md says what each field means).
{
const INPUT = JSON.parse(document.getElementById('le-data').textContent)
const C = INPUT.config
const KINDS = new Map(C.kinds.map((k) => [k.id, k]))
const $ = (id) => document.getElementById(id)
const svg = $('map')
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)
const r3 = (v) => Math.round(v * 1000) / 1000
const fmt = (v) => String(r3(v)).replace('-', '−')
const clone = (o) => JSON.parse(JSON.stringify(o))
const B = C.bounds
const AX = C.axes ?? ['x', 'y']
const UNIT = C.unit ?? ''
const GRID = C.grid ?? 1
const HAIR = C.hair ?? GRID * 0.06
const SIZE = Math.max(B.x1 - B.x0, B.y1 - B.y0)
const TEXT = C.textSize ?? GRID * 0.55

// ---- level and ids ----
let nextId = 1
function ensureIds(lv) {
  lv.items ??= []; lv.notes ??= []
  for (const it of lv.items) it.id ??= 'i' + nextId++
  for (const p of lv.paths ?? []) p.id ??= 'p' + nextId++
}
ensureIds(INPUT.level)
const ORIG = clone(INPUT.level)
// Which level this page was built from: drafts and saves made against another build are not loaded.
const BASE = (() => { let h = 5381; for (const ch of JSON.stringify(INPUT.level)) h = (h * 33 + ch.charCodeAt(0)) | 0; return (h >>> 0).toString(36) })()
let level = clone(INPUT.level)
const S = { view: C.views?.[0]?.id ?? 'plain', sel: null, selPt: null, tool: 'select', brush: null, zoom: { k: 1, x: 0, y: 0 }, hover: null }
const VIEWS = C.views?.length ? C.views : [{ id: 'plain', label: 'Plan', rotate: 0, flipV: false }]
const isMarker = (it) => KINDS.get(it.kind)?.marker || ('x' in it && !('x0' in it))
const kindOf = (it) => KINDS.get(it.kind) ?? { id: it.kind, label: it.kind, colour: '#888' }

// ---- mirror ----
const MIR = C.mirror ?? null // 'x' or 'y': mirrored about the middle of the bounds on that axis
const MC = MIR === 'y' ? (B.y0 + B.y1) / 2 : (B.x0 + B.x1) / 2
const swapKind = (k) => C.mirrorKinds?.[k] ?? Object.entries(C.mirrorKinds ?? {}).find(([, v]) => v === k)?.[0] ?? k
const flipRise = (r) => (MIR === 'x' ? { '+x': '-x', '-x': '+x' } : { '+y': '-y', '-y': '+y' })[r] ?? r
function mirrorGeom(it) {
  const g = { kind: swapKind(it.kind) }
  if (isMarker(it)) { g.x = it.x; g.y = it.y; g[MIR] = r3(2 * MC - it[MIR]); return g }
  Object.assign(g, { x0: it.x0, x1: it.x1, y0: it.y0, y1: it.y1 })
  g[MIR + '0'] = r3(2 * MC - it[MIR + '1']); g[MIR + '1'] = r3(2 * MC - it[MIR + '0'])
  if (it.rise) g.rise = flipRise(it.rise)
  return g
}
const GEO = ['kind', 'x', 'y', 'x0', 'x1', 'y0', 'y1', 'h0', 'h1', 'rise', 'rot', 'label']
const fp = (it) => GEO.map((k) => (typeof it[k] === 'number' ? it[k].toFixed(3) : it[k] ?? '')).join('|')
function pairTwins(lv) {
  if (!MIR) return
  const by = new Map(lv.items.map((it) => [fp(it), it]))
  for (const it of lv.items) it.twin = by.get(fp({ ...it, ...mirrorGeom(it) }))?.id ?? null
}
pairTwins(level)
const mirrorOn = () => MIR && $('mirror').checked
const twinOf = (it) => (it.twin && it.twin !== it.id ? level.items.find((q) => q.id === it.twin) : null)

// ---- views: screen = P(map); a view rotates by 0/90/180/270 and may flip the vertical axis ----
const view = () => VIEWS.find((v) => v.id === S.view) ?? VIEWS[0]
function P(x, y) {
  const v = view(), a = x, b = v.flipV ? -y : y, t = (((v.rotate ?? 0) % 360) + 360) % 360
  return t === 0 ? [a, b] : t === 90 ? [-b, a] : t === 180 ? [-a, -b] : [b, -a]
}
function W(sx, sy) {
  const v = view(), t = (((v.rotate ?? 0) % 360) + 360) % 360
  const [a, b] = t === 0 ? [sx, sy] : t === 90 ? [sy, -sx] : t === 180 ? [-sx, -sy] : [-sy, sx]
  return [a, v.flipV ? -b : b]
}
function rectOf(o) { const [a, b] = P(o.x0, o.y0), [c, d] = P(o.x1, o.y1); return { x: Math.min(a, c), y: Math.min(b, d), w: Math.abs(c - a), h: Math.abs(d - b) } }
function baseBox() { const r = rectOf(B), m = SIZE * 0.04; return { x: r.x - m, y: r.y - m, w: r.w + 2 * m, h: r.h + 2 * m } }
function viewBox() { const b = baseBox(), k = S.zoom.k, w = b.w / k, h = b.h / k; return { x: b.x + (b.w - w) / 2 + S.zoom.x, y: b.y + (b.h - h) / 2 + S.zoom.y, w, h } }
function toMap(e) {
  const pt = svg.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY
  const q = pt.matrixTransform(svg.getScreenCTM().inverse()), [x, y] = W(q.x, q.y)
  return { x, y, sx: q.x, sy: q.y }
}
const step = () => +$('snap').value
const snap = (v) => r3(Math.round(v / step()) * step())

// ---- the shape this game uses ----
const API = { C, KINDS, S, P, W, rectOf, esc, fmt, r3, clone, snap, step, HAIR, TEXT, GRID, get level() { return level }, get orig() { return ORIG }, checkpoint, commit, render, mirrorOn, select, warnAt: null }
const SHAPE = (window.LE_SHAPES?.[C.shape] ?? (() => ({})))(API)

// ---- undo ----
const past = [], future = []
const snapshot = () => JSON.stringify(level)
function checkpoint() { const s = snapshot(); if (past.at(-1) === s) return; past.push(s); if (past.length > 200) past.shift(); future.length = 0 }
function commit() { saveLocal(); render() }
function restore(s) { level = JSON.parse(s); if (S.sel && !findAny(S.sel)) S.sel = null }
function undo() { if (!past.length) return; future.push(snapshot()); restore(past.pop()); commit() }
function redo() { if (!future.length) return; past.push(snapshot()); restore(future.pop()); commit() }
const findItem = (id) => level.items.find((it) => it.id === id)
const findAny = (id) => findItem(id) ?? level.notes.find((n) => n.id === id) ?? level.paths?.find((p) => p.id === id)
function select(id, pt = null) { S.sel = id; S.selPt = pt; render() }

// ---- drawing ----
function render() {
  const vb = viewBox()
  svg.setAttribute('viewBox', `${vb.x} ${vb.y} ${vb.w} ${vb.h}`)
  svg.style.setProperty('--hair', HAIR)
  const fl = rectOf(B), g = GRID
  let h = `<defs><pattern id="g" width="${g}" height="${g}" patternUnits="userSpaceOnUse" x="${fl.x}" y="${fl.y}"><path d="M${g} 0H0V${g}" fill="none" stroke="var(--grid)" stroke-width="${HAIR * 0.7}"/></pattern>`
  h += `<marker id="ar" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="3" markerHeight="3" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="#56607a"/></marker></defs>`
  h += `<rect x="${fl.x}" y="${fl.y}" width="${fl.w}" height="${fl.h}" fill="var(--floor)"/><rect x="${fl.x}" y="${fl.y}" width="${fl.w}" height="${fl.h}" fill="url(#g)"/>`
  if (MIR) {
    const [a, b] = MIR === 'x' ? [P(MC, B.y0), P(MC, B.y1)] : [P(B.x0, MC), P(B.x1, MC)]
    h += `<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="#8a5cf0" stroke-width="${HAIR}" stroke-dasharray="${HAIR * 6} ${HAIR * 4}"/>`
  }
  h += SHAPE.drawUnder?.() ?? ''
  const ids = new Set(level.items.map((it) => it.id))
  for (const o of ORIG.items) {
    const it = ids.has(o.id) ? findItem(o.id) : null
    if (it && fp(it) === fp(o)) continue
    if (isMarker(o)) { const [a, b] = P(o.x, o.y); h += `<circle class="orig" cx="${a}" cy="${b}" r="${GRID * 0.5}"/>` }
    else { const r = rectOf(o); h += `<rect class="orig" x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}"/>` }
  }
  const order = [...level.items].sort((a, b) => (isMarker(a) - isMarker(b)) || (SHAPE.order?.(a, b) ?? 0))
  for (const it of order) h += isMarker(it) ? drawMarker(it) : drawRect(it)
  h += SHAPE.drawOver?.() ?? ''
  for (const w of WARN) if (w.at) { const [a, b] = P(...w.at); h += `<circle cx="${a}" cy="${b}" r="${GRID * 0.9}" fill="none" stroke="var(--bad)" stroke-width="${HAIR * 2.5}"><title>${esc(w.msg)}</title></circle>` }
  for (const l of C.labels ?? []) { const [a, b] = P(l.x, l.y); h += `<text x="${a}" y="${b}" font-size="${TEXT * 1.4}" font-weight="700" fill="${esc(l.colour ?? 'currentColor')}" text-anchor="middle" dominant-baseline="middle">${esc(l.text)}</text>` }
  for (const n of level.notes) {
    const [a, b] = P(n.x, n.y), txt = n.text || 'Note', w = Math.min(TEXT * 24, TEXT * 0.6 * Math.min(txt.length, 38) + TEXT * 2)
    h += `<g class="note" data-id="${n.id}"><rect x="${a}" y="${b - TEXT * 2}" width="${w}" height="${TEXT * 2}" rx="${TEXT * 0.4}" fill="#ffe066" stroke="${S.sel === n.id ? 'var(--sel)' : '#a8860a'}" stroke-width="${HAIR * (S.sel === n.id ? 3 : 1)}"/><circle cx="${a}" cy="${b}" r="${TEXT * 0.5}" fill="#a8860a"/><text x="${a + TEXT * 0.8}" y="${b - TEXT * 0.6}" font-size="${TEXT * 1.1}" fill="#3d3000">${esc(txt.length > 38 ? txt.slice(0, 37) + '…' : txt)}</text></g>`
  }
  const s = S.sel && findItem(S.sel)
  if (s && !isMarker(s)) for (const [hx, hy] of [['x0', 'y0'], ['x0', null], ['x0', 'y1'], [null, 'y0'], [null, 'y1'], ['x1', 'y0'], ['x1', null], ['x1', 'y1']]) {
    const x = hx ? s[hx] : (s.x0 + s.x1) / 2, y = hy ? s[hy] : (s.y0 + s.y1) / 2, [a, b] = P(x, y), r = GRID * 0.3
    h += `<rect class="hd" data-h="${hx ?? ''},${hy ?? ''}" x="${a - r}" y="${b - r}" width="${2 * r}" height="${2 * r}" rx="${r * 0.3}"/>`
  }
  svg.innerHTML = h
  for (const b of $('views').children) b.setAttribute('aria-pressed', b.dataset.v === S.view)
  $('undo').disabled = !past.length; $('redo').disabled = !future.length
  SHAPE.renderBar?.()
  if (!keepInspector) inspector()
  checks(); changes()
}
function drawRect(it) {
  const k = kindOf(it), r = rectOf(it), vis = SHAPE.visible?.(it) ?? 'solid'
  const cls = ['pc', k.slab && 'slab', vis === 'ghost' && 'ghost', k.locked && 'lock', S.sel === it.id && 'sel'].filter(Boolean).join(' ')
  let h = `<rect class="${cls}" data-id="${it.id}" x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" fill="${esc(k.colour ?? '#888')}"><title>${esc(describe(it))}</title></rect>`
  if (k.image && vis !== 'ghost') h += `<image href="${esc(k.image)}" x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" preserveAspectRatio="none" pointer-events="none" style="image-rendering:pixelated"/>`
  if (vis !== 'ghost') h += SHAPE.itemExtra?.(it, r) ?? ''
  return h
}
function drawMarker(it) {
  const k = kindOf(it), [a, b] = P(it.x, it.y), r = (k.r ?? 0.5) * GRID, sel = S.sel === it.id
  const st = `stroke="${sel ? 'var(--sel)' : '#fff'}" stroke-width="${HAIR * (sel ? 3 : 1.6)}"`
  const vis = SHAPE.visible?.(it) ?? 'solid', cls = `pc${vis === 'ghost' ? ' ghost' : ''}${k.locked ? ' lock' : ''}`
  const body = k.symbol === 'diamond' ? `<path d="M${a} ${b - r}L${a + r} ${b}L${a} ${b + r}L${a - r} ${b}z"`
    : k.symbol === 'square' ? `<rect x="${a - r}" y="${b - r}" width="${2 * r}" height="${2 * r}"`
    : k.symbol === 'flag' ? `<path d="M${a - r * 0.6} ${b + r}V${b - r}L${a + r} ${b - r * 0.5}L${a - r * 0.6} ${b}"`
    : `<circle cx="${a}" cy="${b}" r="${r}"`
  let h = `<g class="${cls}" data-id="${it.id}" style="stroke:none">${body} fill="${esc(k.colour ?? '#888')}" ${st}><title>${esc(describe(it))}</title></${body.startsWith('<path') ? 'path' : body.startsWith('<rect') ? 'rect' : 'circle'}>`
  if (k.image) h += `<image href="${esc(k.image)}" x="${a - r}" y="${b - r}" width="${2 * r}" height="${2 * r}" style="image-rendering:pixelated"/>`
  if (k.showLabel) h += `<text x="${a}" y="${b + r + TEXT * 1.1}" font-size="${TEXT}" text-anchor="middle" fill="currentColor">${esc(it.label ?? k.label)}</text>`
  return h + '</g>'
}
function describe(it) {
  const k = kindOf(it), name = it.label ? `${k.label} “${it.label}”` : k.label
  if (isMarker(it)) return `${name} at ${AX[0]} ${fmt(it.x)}, ${AX[1]} ${fmt(it.y)}`
  let s = `${name}, ${AX[0]} ${fmt(it.x0)}…${fmt(it.x1)}, ${AX[1]} ${fmt(it.y0)}…${fmt(it.y1)}`
  if (it.h0 != null) s += `, ${fmt(it.h0)}–${fmt(it.h1)} ${UNIT} high`
  if (it.rise) s += `, rising ${riseName(it.rise)}`
  return s
}
const riseName = (r) => C.riseNames?.[r] ?? `toward ${r}`

// ---- inspector ----
let keepInspector = false
function softRender() { keepInspector = true; render(); keepInspector = false }
function inspector() {
  const box = $('inspector'), id = S.sel
  if (!id) { box.innerHTML = `<h2>Selected</h2><p class="muted">${esc(C.selectHelp ?? 'Click something on the level to change it.')}</p>${SHAPE.toolHelp?.() ?? ''}`; return }
  const note = level.notes.find((n) => n.id === id)
  if (note) {
    box.innerHTML = `<h2>Note</h2><textarea id="ntext" rows="3" placeholder="What should change here?"></textarea><div class="row"><button id="ndel">Delete note</button></div>`
    $('ntext').value = note.text
    $('ntext').onfocus = () => checkpoint()
    $('ntext').oninput = (e) => { note.text = e.target.value; saveLocal(); softRender() }
    $('ndel').onclick = () => { checkpoint(); level.notes = level.notes.filter((n) => n !== note); S.sel = null; commit() }
    return
  }
  if (SHAPE.inspector?.(box, id)) return
  const it = findItem(id); if (!it) { box.innerHTML = ''; return }
  const k = kindOf(it), marker = isMarker(it)
  const same = C.kinds.filter((q) => !q.locked && !q.tile && !q.path && !!q.marker === marker && !!q.rise === !!k.rise)
  const twin = !mirrorOn() ? '' : it.twin === it.id ? ' It sits across the middle, so it stays centred.' : twinOf(it) ? ' Its copy on the other side follows it.' : ''
  const num = (f) => `<input type="number" step="any" data-f="${f}" aria-label="${f}">`
  let rows = marker ? `<span>${AX[0]}, ${AX[1]}</span>${num('x')}${num('y')}` : `<span></span><span>from</span><span>to</span><span>${AX[0]}</span>${num('x0')}${num('x1')}<span>${AX[1]}</span>${num('y0')}${num('y1')}`
  if (it.h0 != null) rows += `<span>height</span>${num('h0')}${num('h1')}`
  if (k.rise) rows += `<span>rises</span><select id="rise" style="grid-column:span 2">${['+x', '-x', '+y', '-y'].map((r) => `<option value="${r}">${esc(riseName(r))}</option>`).join('')}</select>`
  if (same.length > 1) rows += `<span>kind</span><select id="kind" style="grid-column:span 2">${same.map((q) => `<option value="${esc(q.id)}">${esc(q.label)}</option>`).join('')}</select>`
  if (k.labelled) rows += `<span>label</span><input id="ilabel" style="grid-column:span 2" type="text">`
  box.innerHTML = `<h2>${esc(k.label)}</h2><div class="ins">${rows}</div>
    <p class="muted">${marker ? '' : `${fmt(it.x1 - it.x0)} × ${fmt(it.y1 - it.y0)} ${esc(UNIT)}.`}${twin}</p>
    <div class="row">${marker ? '' : '<button id="rot">Rotate 90°</button>'}<button id="dup">Duplicate</button><button id="del">Delete</button></div>`
  for (const inp of box.querySelectorAll('input[data-f]')) {
    inp.value = r3(it[inp.dataset.f])
    inp.onchange = () => { const v = parseFloat(inp.value); if (!Number.isFinite(v)) return; checkpoint(); it[inp.dataset.f] = v; fix(it, inp.dataset.f); commit() }
  }
  if ($('rise')) { $('rise').value = it.rise; $('rise').onchange = (e) => { checkpoint(); it.rise = e.target.value; fix(it); commit() } }
  if ($('kind')) { $('kind').value = it.kind; $('kind').onchange = (e) => { checkpoint(); it.kind = e.target.value; fix(it); commit() } }
  if ($('ilabel')) { $('ilabel').value = it.label ?? ''; $('ilabel').onfocus = () => checkpoint(); $('ilabel').oninput = (e) => { it.label = e.target.value; saveLocal(); softRender() } }
  $('rot') && ($('rot').onclick = rotate); $('dup').onclick = duplicate; $('del').onclick = remove
}

// ---- editing pieces ----
function fix(it, edge) {
  if (!isMarker(it)) {
    if (it.x0 > it.x1) [it.x0, it.x1] = [it.x1, it.x0]
    if (it.y0 > it.y1) [it.y0, it.y1] = [it.y1, it.y0]
    if (it.h0 != null && it.h0 > it.h1) [it.h0, it.h1] = [it.h1, it.h0]
  }
  if (!mirrorOn() || !it.twin) return
  if (it.twin === it.id) { // across the middle: keep it centred on the mirror line
    if (isMarker(it)) { it[MIR] = MC; return }
    const lo = MIR + '0', hi = MIR + '1'
    const half = edge === lo ? MC - it[lo] : edge === hi ? it[hi] - MC : (it[hi] - it[lo]) / 2
    it[lo] = r3(MC - Math.abs(half)); it[hi] = r3(MC + Math.abs(half))
    return
  }
  const t = twinOf(it)
  if (t) Object.assign(t, mirrorGeom(it), { h0: it.h0, h1: it.h1, label: it.label })
  if (t && t.h0 == null) { delete t.h0; delete t.h1 }
  if (t && t.label == null) delete t.label
}
function addItem(kindId, x, y) {
  const k = KINDS.get(kindId)
  checkpoint()
  let it
  if (k.marker) it = { id: 'i' + nextId++, kind: k.id, x: snap(x), y: snap(y) }
  else {
    const [w, d] = k.size ?? [GRID, GRID]
    it = { id: 'i' + nextId++, kind: k.id, x0: snap(x - w / 2), y0: snap(y - d / 2) }
    it.x1 = r3(it.x0 + w); it.y1 = r3(it.y0 + d)
    if (k.h) { it.h0 = k.h[0]; it.h1 = k.h[1] }
    if (k.rise) it.rise = typeof k.rise === 'string' ? k.rise : MIR === 'y' ? '+y' : '+x'
  }
  level.items.push(it)
  if (mirrorOn()) {
    const across = isMarker(it) ? Math.abs(it[MIR] - MC) < GRID * 0.25 : it[MIR + '0'] < MC && it[MIR + '1'] > MC
    if (across) { it.twin = it.id; fix(it) }
    else { const t = { ...it, ...mirrorGeom(it), id: 'i' + nextId++, twin: it.id }; it.twin = t.id; level.items.push(t) }
  }
  S.sel = it.id; commit()
}
function rotate() {
  const it = findItem(S.sel); if (!it || isMarker(it)) return
  checkpoint()
  const cx = (it.x0 + it.x1) / 2, cy = (it.y0 + it.y1) / 2, w = it.x1 - it.x0, d = it.y1 - it.y0
  Object.assign(it, { x0: r3(cx - d / 2), x1: r3(cx + d / 2), y0: r3(cy - w / 2), y1: r3(cy + w / 2) })
  if (it.rise) it.rise = { '+x': '+y', '+y': '-x', '-x': '-y', '-y': '+x' }[it.rise]
  fix(it); commit()
}
function duplicate() {
  const it = findItem(S.sel); if (!it) return
  if (isMarker(it)) return addItem(it.kind, it.x + GRID, it.y + GRID)
  checkpoint()
  const d = it.y1 - it.y0 + GRID * 0.5, c = { ...clone(it), id: 'i' + nextId++, y0: r3(it.y0 + d), y1: r3(it.y1 + d), twin: null }
  level.items.push(c)
  if (mirrorOn()) { const t = { ...c, ...mirrorGeom(c), id: 'i' + nextId++, twin: c.id }; if (fp(t) === fp(c)) c.twin = c.id; else { c.twin = t.id; level.items.push(t) } }
  S.sel = c.id; commit()
}
function remove() {
  if (SHAPE.remove?.(S.sel, S.selPt)) return
  const it = findAny(S.sel); if (!it) return
  checkpoint()
  if (level.notes.includes(it)) level.notes = level.notes.filter((n) => n !== it)
  else level.items = level.items.filter((q) => q !== it && !(mirrorOn() && q.id === it.twin && q.id !== it.id))
  S.sel = null; commit()
}

// ---- pointer: select, move, resize, pan; shapes may take the pointer first (painting, path points) ----
let drag = null
svg.addEventListener('pointerdown', (e) => {
  const w = toMap(e)
  if (e.button === 1 || panKey || S.tool === 'pan') { drag = { kind: 'pan', sx: e.clientX, sy: e.clientY, z: { ...S.zoom } }; svg.setPointerCapture(e.pointerId); return }
  const hd = e.target.closest('.hd'), pc = e.target.closest('[data-id]')
  if (hd && S.sel) { const [hx, hy] = hd.dataset.h.split(','); drag = { kind: 'size', hx: hx || null, hy: hy || null, before: snapshot() } }
  else if (SHAPE.pointerDown?.(e, w)) { drag = { kind: 'shape', before: snapshot() } }
  else if (pc) { S.sel = pc.dataset.id; S.selPt = null; const it = findAny(S.sel); drag = { kind: 'move', w, o: clone(it), before: snapshot() }; render() }
  else { S.sel = null; render(); return }
  svg.setPointerCapture(e.pointerId); e.preventDefault()
})
svg.addEventListener('pointermove', (e) => {
  const w = toMap(e)
  $('tip').textContent = `${AX[0]} ${fmt(r3(w.x))}, ${AX[1]} ${fmt(r3(w.y))}${view().hint ? ' · ' + view().hint : ''}`
  if (!drag) { if (SHAPE.hover?.(w)) render(); return }
  if (drag.kind === 'pan') { const r = svg.getBoundingClientRect(), vb = viewBox(), s = vb.w / r.width; S.zoom.x = drag.z.x - (e.clientX - drag.sx) * s; S.zoom.y = drag.z.y - (e.clientY - drag.sy) * s; render(); return }
  if (drag.kind === 'shape') { SHAPE.pointerMove?.(e, w); return }
  const it = findAny(S.sel); if (!it) return
  if (drag.kind === 'move') {
    let dx = snap(w.x - drag.w.x), dy = snap(w.y - drag.w.y)
    if (!('x0' in it)) {
      if (level.notes.includes(it)) { it.x = r3(drag.o.x + (w.x - drag.w.x)); it.y = r3(drag.o.y + (w.y - drag.w.y)); render(); return }
      if (mirrorOn() && it.twin === it.id) MIR === 'x' ? (dx = 0) : (dy = 0)
      it.x = r3(drag.o.x + dx); it.y = r3(drag.o.y + dy)
    } else {
      if (mirrorOn() && it.twin === it.id) MIR === 'x' ? (dx = 0) : (dy = 0)
      Object.assign(it, { x0: r3(drag.o.x0 + dx), x1: r3(drag.o.x1 + dx), y0: r3(drag.o.y0 + dy), y1: r3(drag.o.y1 + dy) })
    }
    fix(it, 'move')
  } else if (drag.kind === 'size') {
    const min = step()
    if (drag.hx) it[drag.hx] = drag.hx === 'x0' ? Math.min(snap(w.x), it.x1 - min) : Math.max(snap(w.x), it.x0 + min)
    if (drag.hy) it[drag.hy] = drag.hy === 'y0' ? Math.min(snap(w.y), it.y1 - min) : Math.max(snap(w.y), it.y0 + min)
    fix(it, MIR === 'y' ? drag.hy : drag.hx)
  }
  render()
})
function endDrag(e) {
  if (!drag) return
  if (drag.kind === 'shape') SHAPE.pointerUp?.(e)
  if (drag.before && snapshot() !== drag.before) { past.push(drag.before); if (past.length > 200) past.shift(); future.length = 0; saveLocal() }
  drag = null; render()
}
svg.addEventListener('pointerup', endDrag); svg.addEventListener('pointercancel', endDrag)
svg.addEventListener('dblclick', (e) => { if (SHAPE.dblclick?.(e, toMap(e))) commit() })
const TIP = C.tip ?? 'Drag to move · handles resize · Delete removes · Space-drag or middle-drag pans · wheel zooms'
svg.addEventListener('pointerleave', () => { $('tip').textContent = TIP; if (SHAPE.hover?.(null)) render() })
svg.addEventListener('wheel', (e) => {
  e.preventDefault()
  const before = toMap(e), f = e.deltaY < 0 ? 1.15 : 1 / 1.15
  S.zoom.k = Math.min(12, Math.max(0.5, S.zoom.k * f)); render()
  const after = toMap(e); S.zoom.x += before.sx - after.sx; S.zoom.y += before.sy - after.sy; render()
}, { passive: false })
let panKey = false
$('zin').onclick = () => { S.zoom.k = Math.min(12, S.zoom.k * 1.3); render() }
$('zout').onclick = () => { S.zoom.k = Math.max(0.5, S.zoom.k / 1.3); render() }
$('zfit').onclick = () => { S.zoom = { k: 1, x: 0, y: 0 }; render() }

// ---- palette ----
const ghost = $('drag')
let palDrag = null
function swatch(k) { return `<span class="sw" style="background:${esc(k.colour ?? '#888')}${k.image ? `;background-image:url('${esc(k.image)}')` : ''}"></span>` }
function buildPalette() {
  const groups = [['Tiles', (k) => k.tile], ['Pieces', (k) => !k.tile && !k.path && !k.marker], ['Markers', (k) => k.marker], ['Paths', (k) => k.path]]
  let h = ''
  for (const [name, test] of groups) {
    const ks = C.kinds.filter((k) => test(k) && !k.locked && !k.hidden)
    if (!ks.length) continue
    h += `<h3>${name}</h3>` + ks.map((k) => `<button data-k="${esc(k.id)}" aria-pressed="false">${swatch(k)}${esc(k.label)}</button>`).join('')
    if (name === 'Tiles') h += `<button data-k="" aria-pressed="false"><span class="sw" style="background:repeating-linear-gradient(45deg,#fff 0 3px,#ccc 3px 6px)"></span>Erase</button>`
  }
  h += `<h3>Notes</h3><button data-k="__note"><span class="sw" style="background:#ffe066"></span>Note</button>`
  $('pal').innerHTML = h
  $('key').innerHTML = C.kinds.filter((k) => !k.hidden).map((k) => `<span style="display:flex;gap:8px;align-items:center;font-size:13px">${swatch(k)}${esc(k.label)}</span>`).join('')
  $('keyhelp').textContent = C.keyHelp ?? ''
}
function dropAt(kindId, x, y) {
  if (kindId === '__note') { checkpoint(); const n = { id: 'n' + nextId++, x: r3(x), y: r3(y), text: '' }; level.notes.push(n); S.sel = n.id; commit(); setTimeout(() => $('ntext')?.focus(), 0); return }
  const k = KINDS.get(kindId)
  if (k?.path) { SHAPE.addPath?.(k, x, y); return }
  addItem(kindId, x, y)
}
$('pal').addEventListener('pointerdown', (e) => { const b = e.target.closest('button'); if (!b) return; palDrag = { k: b.dataset.k, x: e.clientX, y: e.clientY, moved: false }; b.setPointerCapture(e.pointerId) })
$('pal').addEventListener('pointermove', (e) => {
  if (!palDrag) return
  if (Math.hypot(e.clientX - palDrag.x, e.clientY - palDrag.y) > 6) palDrag.moved = true
  const k = KINDS.get(palDrag.k)
  if (palDrag.moved && !k?.tile && palDrag.k !== '') { ghost.style.display = 'block'; ghost.textContent = k?.label ?? 'Note'; ghost.style.left = e.clientX + 12 + 'px'; ghost.style.top = e.clientY + 12 + 'px' }
})
$('pal').addEventListener('pointerup', (e) => {
  if (!palDrag) return
  const id = palDrag.k, k = KINDS.get(id), r = svg.getBoundingClientRect()
  ghost.style.display = 'none'
  if (k?.tile || id === '') { S.tool = 'brush'; S.brush = id || null; S.sel = null; markPalette(); render() }
  else if (!palDrag.moved) { const vb = viewBox(), [x, y] = W(vb.x + vb.w / 2, vb.y + vb.h / 2); dropAt(id, ...(C.dropAt?.[S.view] ?? [x, y])) }
  else if (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) { const w = toMap(e); dropAt(id, w.x, w.y) }
  palDrag = null
})
function markPalette() {
  for (const b of $('pal').querySelectorAll('button')) {
    const brushButton = b.dataset.k === '' || !!KINDS.get(b.dataset.k)?.tile
    b.setAttribute('aria-pressed', String(brushButton && S.tool === 'brush' && (b.dataset.k || null) === S.brush))
  }
}
API.markPalette = markPalette

// ---- checks ----
let WARN = []
function checks() {
  const out = []
  const inB = (x, y) => x >= B.x0 - 1e-6 && x <= B.x1 + 1e-6 && y >= B.y0 - 1e-6 && y <= B.y1 + 1e-6
  for (const it of level.items) {
    const k = kindOf(it); if (k.locked) continue
    const ok = isMarker(it) ? inB(it.x, it.y) : inB(it.x0, it.y0) && inB(it.x1, it.y1)
    if (!ok) out.push({ msg: `${k.label} is outside the level.`, at: isMarker(it) ? [it.x, it.y] : [(it.x0 + it.x1) / 2, (it.y0 + it.y1) / 2] })
  }
  for (const [id, [min, max]] of Object.entries(C.rules?.count ?? {})) {
    const n = level.items.filter((it) => it.kind === id).length, k = KINDS.get(id)
    if (n < min) out.push({ msg: `Needs ${min === max ? 'exactly' : 'at least'} ${min} ${k?.label ?? id}${min > 1 ? 's' : ''} (has ${n}).` })
    else if (n > max) out.push({ msg: `Has ${n} ${k?.label ?? id}s; ${max === min ? 'exactly' : 'at most'} ${max} allowed.` })
  }
  const solid = new Set(C.rules?.noOverlap ?? [])
  if (solid.size) {
    const rs = level.items.filter((it) => solid.has(it.kind) && !isMarker(it))
    for (let i = 0; i < rs.length; i++) for (let j = i + 1; j < rs.length; j++) {
      const a = rs[i], b = rs[j], ox = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0), oy = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0)
      const hy = a.h0 == null || Math.min(a.h1, b.h1) - Math.max(a.h0, b.h0) > 1e-6
      if (ox > 1e-6 && oy > 1e-6 && hy) out.push({ msg: `${kindOf(a).label} and ${kindOf(b).label} overlap.`, at: [(Math.max(a.x0, b.x0) + Math.min(a.x1, b.x1)) / 2, (Math.max(a.y0, b.y0) + Math.min(a.y1, b.y1)) / 2] })
    }
  }
  out.push(...(SHAPE.checks?.() ?? []))
  if (MIR) { const have = new Set(level.items.map(fp)), off = level.items.filter((it) => !have.has(fp({ ...it, ...mirrorGeom(it) }))).length; if (off) out.push({ msg: `${off} piece${off > 1 ? 's have' : ' has'} no copy on the other side.` }) }
  const changed = JSON.stringify(out.map((w) => w.msg)) !== JSON.stringify(WARN.map((w) => w.msg))
  WARN = out
  $('checkcard').hidden = !out.length
  $('checks').innerHTML = out.map((w) => `<li>${esc(w.msg)}</li>`).join('')
  if (changed && out.some((w) => w.at)) queueMicrotask(render) // draw the new rings
}

// ---- changes from the original ----
function changeList() {
  const out = [], seen = new Set()
  const both = (it) => { const t = twinOf(it); if (t && fp(t) === fp({ ...it, ...mirrorGeom(it) })) { seen.add(t.id); return ' (both sides)' } return '' }
  const ORIGBY = new Map(ORIG.items.map((o) => [o.id, o]))
  const centre = (it) => (isMarker(it) ? it.x + it.y * 1e-3 : (it.x0 + it.x1) / 2 + ((it.y0 + it.y1) / 2) * 1e-3)
  for (const it of [...level.items].sort((a, b) => centre(a) - centre(b))) {
    if (seen.has(it.id)) continue
    const o = ORIGBY.get(it.id)
    if (!o) { out.push(`Added: ${describe(it)}${both(it)}`); continue }
    if (fp(o) === fp(it)) continue
    const sameSize = isMarker(it) || (r3(it.x1 - it.x0) === r3(o.x1 - o.x0) && r3(it.y1 - it.y0) === r3(o.y1 - o.y0) && it.h0 === o.h0 && it.h1 === o.h1)
    out.push(`${sameSize && it.kind === o.kind && it.rise === o.rise ? 'Moved' : 'Changed'}: ${describe(o)} → ${describe(it)}${both(it)}`)
  }
  const ids = new Set(level.items.map((it) => it.id))
  for (const o of ORIG.items) {
    if (ids.has(o.id) || seen.has(o.id)) continue
    const t = o.twin && o.twin !== o.id && !ids.has(o.twin); if (t) seen.add(o.twin)
    out.push(`Removed: ${describe(o)}${t ? ' (both sides)' : ''}`)
  }
  out.push(...(SHAPE.changes?.() ?? []))
  for (const n of level.notes) out.push(`Note at ${AX[0]} ${fmt(n.x)}, ${AX[1]} ${fmt(n.y)}: “${n.text || '(empty)'}”`)
  return out
}
function changes() {
  const list = changeList()
  $('changes').innerHTML = list.map((s) => `<li>${esc(s)}</li>`).join('')
  $('nochange').hidden = list.length > 0
}
const levelOut = () => { const lv = clone(level); for (const it of lv.items) delete it.twin; return lv }
const payload = () => ({ savedAt: new Date().toISOString(), title: C.title, base: BASE, changes: changeList(), warnings: WARN.map((w) => w.msg), level: levelOut() })

// ---- keys ----
document.addEventListener('keydown', (e) => {
  if (e.code === 'Space' && !e.target.closest('input,textarea,select,button')) { panKey = true; e.preventDefault() }
  if (e.target.closest('input,textarea,select')) return
  const mod = e.ctrlKey || e.metaKey
  if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); (e.shiftKey ? redo : undo)(); return }
  if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); return }
  if (e.key === 'Escape') { S.sel = null; S.tool = 'select'; S.brush = null; markPalette(); render(); return }
  if (!S.sel) return
  if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); remove(); return }
  if (e.key === 'r' || e.key === 'R') { rotate(); return }
  const arrows = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]
  if (!arrows) return
  e.preventDefault()
  const it = findItem(S.sel); if (!it) return
  const [a0, b0] = W(0, 0), [a1, b1] = W(arrows[0] * step(), arrows[1] * step())
  let dx = r3(a1 - a0), dy = r3(b1 - b0)
  if (mirrorOn() && it.twin === it.id) MIR === 'x' ? (dx = 0) : (dy = 0)
  checkpoint()
  if (isMarker(it)) { it.x = r3(it.x + dx); it.y = r3(it.y + dy) }
  else { it.x0 = r3(it.x0 + dx); it.x1 = r3(it.x1 + dx); it.y0 = r3(it.y0 + dy); it.y1 = r3(it.y1 + dy) }
  fix(it, 'move'); commit()
})
document.addEventListener('keyup', (e) => { if (e.code === 'Space') panKey = false })

// ---- saving: a host store if the page has one, else Copy JSON ----
const status = (t) => { $('status').textContent = t }
const KEY = 'level-editor:' + (C.id ?? C.title)
function saveLocal() { try { localStorage.setItem(KEY, JSON.stringify({ at: Date.now(), base: BASE, level, nextId })) } catch {} }
function load(o) { if (o?.base !== BASE || !Array.isArray(o?.level?.items)) return false; level = o.level; ensureIds(level); pairTwins(level); nextId = Math.max(nextId, o.nextId ?? 0); return true }
$('copy').onclick = async () => {
  const text = JSON.stringify(payload(), null, 1)
  try { await navigator.clipboard.writeText(text); status('Copied. Paste it into the chat.') }
  catch { const t = $('jsonout'); t.hidden = false; t.value = text; t.select(); status('Copy the text in the box and paste it into the chat.') }
}
let store = null
$('save').onclick = async () => {
  if (!store) { $('copy').click(); return }
  status('Saving…')
  const p = payload()
  try { await store.set({ ...p, level: JSON.stringify(p.level), state: JSON.stringify({ base: BASE, level, nextId }) }); status(C.savedText ?? 'Saved. Say so in the chat and it will be read from here.') }
  catch (err) { status(`Couldn't save (${err?.code ?? 'error'}). Use Copy JSON instead.`) }
}

// ---- start ----
$('title').textContent = C.title
$('intro').textContent = C.intro ?? 'Drag pieces to move them, drag the handles to resize them, and add new ones from the right. Leave a note where words are easier. Press Save when it shows what you want.'
$('views').innerHTML = VIEWS.length > 1 ? VIEWS.map((v) => `<button data-v="${esc(v.id)}">${esc(v.label)}</button>`).join('') : ''
$('views').onclick = (e) => { const b = e.target.closest('button'); if (b) { S.view = b.dataset.v; render() } }
$('mirrorwrap').hidden = !MIR
$('snap').innerHTML = (C.snap ?? [GRID, GRID / 2, GRID / 4]).map((v) => `<option value="${v}">${v} ${esc(UNIT)}</option>`).join('')
$('snap').onchange = () => render()
$('mirror').onchange = () => render()
$('undo').onclick = undo; $('redo').onclick = redo
$('reset').onclick = () => { checkpoint(); level = clone(ORIG); pairTwins(level); S.sel = null; commit(); status('Back to the original. Undo brings your edits back.') }
SHAPE.init?.()
buildPalette()
$('tip').textContent = TIP
try { const o = JSON.parse(localStorage.getItem(KEY) || 'null'); if (o && load(o)) status('Picked up your last edits in this browser.') } catch {}
render()
// A page host with a document store (one is wired up below) lets Save keep the layout where the
// agent can read it. Without one, Save falls back to Copy JSON.
if (typeof window.claude?.use === 'function') window.claude.use('db').then(async (db) => {
  if (!db) return
  store = db.doc(C.storePath ?? 'layouts/current')
  try {
    const s = await store.get(); if (!s.exists) return
    const o = JSON.parse(s.data().state || 'null'), local = JSON.parse(localStorage.getItem(KEY) || 'null')
    if (o && !(local && local.at > Date.parse(s.data().savedAt)) && load(o)) { status('Loaded the layout you last saved.'); render() }
  } catch {}
}).catch(() => {})
}
