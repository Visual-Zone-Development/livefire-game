// pushplay runtime v47 — replaced by `update-runtime`; don't edit, extend from game.js.
//
// The menu templates beyond the console (ui.js has that one): each lays out the title, the pause
// screen and the results, wide and tall, and gives the menus on them their look. Pick one with
// createUI({ template: 'zen' }); the game's theme dresses it. A template is an object
//   { name, look: { radius, panel, texture, focus }, fonts?: { display }, title(ctx, opts, ui), pause(ctx, opts, ui), results(ctx, opts, ui) }
// and a game can write its own the same way (`eject-menus` copies one of these into the game to
// start from). Everything a template draws with comes from `ui`: the theme, the screen's size and
// safe area, fonts, texture, panels, the name or logo, glyphs and the status line.
//
// The menus keep all their input (menu.js): a template only says where items sit and how they
// look, through menu.place({ ..., look }). Focus never moves or resizes an item, and an accent
// edge is only ever a straight line on a square shape: rounded things show focus with a ring or a fill.
//
// Extra options some templates read: `strip` (marquee: a line along the top, high scores), `prompt`
// (marquee: a blinking 'Press start' when there is no menu yet), `players`, `slots` and `join`
// (party: the players along the bottom, [{ name, color? }], how many places, and how to join).

const VALUE_TYPES = new Set(['toggle', 'range', 'choice'])
const SERIF = 'Georgia, "Iowan Old Style", "Times New Roman", serif'

/** The theme and the screen's size, safe area and shape. */
function screen(ui) {
  return { t: ui.theme, w: ui.w, h: ui.h, s: ui.safe(), tall: ui.tall(), px: ui.px }
}

/** Left and right margins inside the safe area, the centre between them and the width between. */
function margins(ui) {
  const s = ui.safe()
  const tall = ui.tall()
  const l = ui.margin()
  const r = Math.max(tall ? 40 : 96, s.right + (tall ? 32 : 64))
  return { l, r, cx: (l + ui.w - r) / 2, maxW: ui.w - l - r }
}

function spacing(ctx, v) {
  if ('letterSpacing' in ctx) ctx.letterSpacing = `${v}px`
}

/** An item's words, with its value when it has one: 'Music  ‹ On ›'. */
function labelOf(d, it, upper = false) {
  const text = VALUE_TYPES.has(it.type) ? `${it.label}  ‹ ${d.display(it)} ›` : String(it.label)
  return upper ? text.toUpperCase() : text
}

/**
 * Place a menu at `at`; if it would reach past `floor`, lift it (never above `highest`).
 * Returns the y it ended at.
 */
function placeMenu(menu, at, floor, highest) {
  if (!menu) return at.y
  menu.place(at)
  if (menu.height && at.y + menu.height > floor) {
    const y = Math.max(highest, floor - menu.height)
    menu.place({ ...at, y })
    return y
  }
  return at.y
}

/** A menu's height before it is placed anywhere it will stay. */
function menuHeight(menu, at) {
  if (!menu) return 0
  menu.place(at)
  return menu.height
}

/**
 * The buttons that do things, 'Ⓐ Select  Ⓑ Back', for a controller or a keyboard (nothing for a
 * mouse or touch, which click). With draw false only measures. Returns the width.
 */
function hints(ctx, ui, x, y, { list = [['a', 'Select']], draw = true, color } = {}) {
  const t = ui.theme
  ctx.save()
  ctx.font = ui.font('body', 500, 18)
  let width = 0
  const parts = list.map(([button, verb]) => {
    const gw = ui.glyph(ctx, button, -9999, -9999, { filled: false })
    const vw = gw ? ctx.measureText(verb).width : 0
    return { button, verb, gw, vw }
  })
  for (const p of parts) if (p.gw) width += (width ? 28 : 0) + p.gw + 10 + p.vw
  if (draw && width) {
    let cx = x
    ctx.textAlign = 'left'
    ctx.textBaseline = 'middle'
    for (const p of parts) {
      if (!p.gw) continue
      ui.glyph(ctx, p.button, cx, y, { filled: false })
      ctx.font = ui.font('body', 500, 18)
      ctx.fillStyle = color ?? t.text2
      ctx.fillText(p.verb, cx + p.gw + 10, y + 1)
      cx += p.gw + 10 + p.vw + 28
    }
  }
  ctx.restore()
  return width
}

/** How wide ui.status draws a status line. */
function statusWidth(ctx, ui, status) {
  if (!status || (!status.text && !status.detail)) return 0
  ctx.save()
  ctx.font = ui.font('body', 500, 17)
  let w = ctx.measureText(status.text ?? '').width
  if (status.detail) {
    ctx.font = ui.font('body', 400, 17)
    w += ctx.measureText(`${status.text ? ' · ' : ''}${status.detail}`).width
  }
  ctx.restore()
  return 24 + w
}

/** The relative luminance of '#rrggbb', or null for any other colour string. */
function luminance(hex) {
  const m = /^#([0-9a-f]{6})$/i.exec(hex)
  if (!m) return null
  const n = parseInt(m[1], 16)
  const c = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
  return 0.2126 * c((n >> 16) & 255) + 0.7152 * c((n >> 8) & 255) + 0.0722 * c(n & 255)
}

/**
 * `fg` if it reads on `bg` (4.5:1), else a light or dark ink that does: a theme made for light
 * cards on a dark scene (Storybook) still needs words on the scene to show.
 */
export function readable(fg, bg) {
  const a = luminance(fg)
  const b = luminance(bg)
  if (a === null || b === null) return fg
  const ratio = (x, y) => (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
  if (ratio(a, b) >= 4.5) return fg
  return ratio(luminance('#f6f1e7'), b) >= ratio(luminance('#17141a'), b) ? '#f6f1e7' : '#17141a'
}

/** The line along the bottom: the status, then the button hints, from x aligned left, centre or right. */
function footer(ctx, ui, { status, list, x, y, align = 'left', color }) {
  const sw = statusWidth(ctx, ui, status)
  const hw = hints(ctx, ui, 0, 0, { list, draw: false })
  const gap = sw && hw ? 40 : 0
  const total = sw + gap + hw
  const left = align === 'center' ? x - total / 2 : align === 'right' ? x - total : x
  const t = ui.theme
  if (sw) ui.status(ctx, left, y, status, { color: readable(t.text, t.ground), quiet: readable(t.muted, t.ground) })
  if (hw) hints(ctx, ui, left + sw + gap, y, { list, color: color ?? readable(t.text2, t.ground) })
}

/** Fill `text` centred on x, wrapping at maxW. Returns the baseline of the last line. */
function wrapCentred(ctx, ui, text, x, y, maxW, lineH) {
  ctx.save()
  ctx.textAlign = 'center'
  const last = ui.wrapText(ctx, text, x, y, maxW, lineH)
  ctx.restore()
  return last
}

/** The game's art clipped to a rect, or the kit's soft glows when it has none. */
function drawArt(ctx, ui, art, r) {
  ctx.save()
  ctx.beginPath()
  ctx.rect(r.x, r.y, r.w, r.h)
  ctx.clip()
  if (art) art(ctx, r)
  else ui.defaultArt(ctx, r)
  ctx.restore()
}

/** A badge ('New best'): accent fill with the ground's ink, square or a pill when the look is round. */
function badge(ctx, ui, text, x, y, align = 'left') {
  if (!text) return 0
  const t = ui.theme
  ctx.save()
  ctx.font = ui.font('body', 700, 16)
  spacing(ctx, 2)
  const words = String(text).toUpperCase()
  const bw = ctx.measureText(words).width + 28
  const bh = ui.px(16) + 16
  const bx = align === 'center' ? x - bw / 2 : x
  ctx.fillStyle = t.accent
  ctx.beginPath()
  ctx.roundRect(bx, y, bw, bh, Math.min(ui.look.radius, bh / 2))
  ctx.fill()
  ctx.fillStyle = t.onAccent
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  ctx.fillText(words, bx + 14, y + bh / 2 + 1)
  ctx.restore()
  return bh
}

/** Stats in columns centred on x: the label small over the value. Returns the height. */
function statColumns(ctx, ui, stats, x, y, { width = 160, align = 'center', valueSize = 30 } = {}) {
  const list = stats.slice(0, 3)
  if (!list.length) return 0
  const t = ui.theme
  const total = width * list.length
  const left = align === 'center' ? x - total / 2 : x
  ctx.save()
  ctx.textBaseline = 'top'
  ctx.textAlign = align === 'center' ? 'center' : 'left'
  list.forEach((st, i) => {
    const cx = align === 'center' ? left + width * (i + 0.5) : left + width * i
    ctx.font = ui.font('body', 600, 15)
    spacing(ctx, 1)
    ctx.fillStyle = t.muted
    ctx.fillText(String(st.label).toUpperCase(), cx, y, width - 16)
    spacing(ctx, 0)
    ctx.font = ui.font('mono', 600, valueSize)
    ctx.fillStyle = st.accent ? t.accent : t.text
    ctx.fillText(String(st.value), cx, y + ui.px(15) + 8, width - 16)
  })
  ctx.restore()
  return ui.px(15) + 8 + ui.px(valueSize)
}

/** Up to three stats on one line: 'Score 340 · Time 1:02'. */
function statLine(stats) {
  return stats
    .slice(0, 3)
    .map((st) => `${st.label} ${st.value}`)
    .join('  ·  ')
}

/** The game's own `aside(ctx, rect)` on the right of a wide screen, in a panel, if it has room right of `leftEdge`. */
function drawAside(ctx, ui, aside, leftEdge, top) {
  if (!aside || ui.tall()) return
  const m = margins(ui)
  const r = { x: ui.w - m.r - 360, y: top, w: 360, h: 340 }
  if (r.x < leftEdge + 48) return
  ui.panel(ctx, r, { shadow: false })
  ctx.save()
  aside(ctx, r)
  ctx.restore()
}

// ---------------------------------------------------------------------------------------------
// Menu looks. Each says where items sit (from the box the template placed the menu in) and draws
// them. rect(i) never depends on the focus.

/**
 * Items down a column. height(it, box) gives each row's height; `rule` adds a gap before the first
 * secondary item (Settings, Quit to library) where drawRule draws a divider.
 */
function list({ height, gap = 0, rule = 0, detail = false, drawItem, drawRule }) {
  const rects = (b) => {
    let y = b.y
    return b.items.map((it, i) => {
      if (rule && it.secondary && i > 0 && !b.items[i - 1].secondary) y += rule
      const r = { x: b.x, y, w: b.width, h: height(it, b) }
      y += r.h + gap
      return r
    })
  }
  return {
    nav: 'list',
    detail,
    rect: (i, b) => rects(b)[i],
    height(b) {
      const rs = rects(b)
      const last = rs[rs.length - 1]
      return last ? last.y + last.h - b.y : 0
    },
    draw(ctx, d) {
      const rs = rects(d.box)
      const items = d.box.items
      ctx.save()
      ctx.textBaseline = 'middle'
      items.forEach((it, i) => {
        if (drawRule && rule && it.secondary && i > 0 && !items[i - 1].secondary) drawRule(ctx, d, rs[i].y - rule / 2 - gap / 2, rs[i])
        ctx.globalAlpha = it.disabled ? 0.4 : 1
        drawItem(ctx, d, it, rs[i], it === d.menu.selected, i === d.hovered)
      })
      ctx.globalAlpha = 1
      ctx.restore()
      if (detail) d.detail()
    }
  }
}

/**
 * Items side by side, centred in the box (or from its left), each as wide as its words plus pad;
 * they stack one per line when they don't fit. font is [kind, weight, size, letterSpacing?, upper?],
 * the focused item's, so a row is the same width whichever is focused.
 */
function row({ height, gap = 20, pad = 28, font, align = 'center', drawItem }) {
  const widths = new WeakMap()
  const [kind, weight, size, track = 0, upper = false] = font
  const widthOf = (b, i) => widths.get(b.items)?.[i] ?? Math.round(b.sz(size) * 0.62 * String(b.items[i].label).length) + pad * 2
  const rects = (b) => {
    const h = height(b)
    const ws = b.items.map((_, i) => widthOf(b, i))
    const total = ws.reduce((sum, w) => sum + w, 0) + gap * (ws.length - 1)
    if (total > b.width) return b.items.map((_, i) => ({ x: b.x, y: b.y + i * (h + 12), w: b.width, h }))
    let x = align === 'center' ? b.x + (b.width - total) / 2 : b.x
    return ws.map((w) => {
      const r = { x, y: b.y, w, h }
      x += w + gap
      return r
    })
  }
  return {
    nav: 'row',
    rect: (i, b) => rects(b)[i],
    height(b) {
      const rs = rects(b)
      const last = rs[rs.length - 1]
      return last ? last.y + last.h - b.y : 0
    },
    draw(ctx, d) {
      const { ui, box: b } = d
      ctx.save()
      ctx.font = ui.font(kind, weight, size)
      spacing(ctx, track)
      widths.set(
        b.items,
        b.items.map((it) => Math.ceil(ctx.measureText(labelOf(d, it, upper)).width) + pad * 2)
      )
      const rs = rects(b)
      ctx.textBaseline = 'middle'
      b.items.forEach((it, i) => {
        ctx.globalAlpha = it.disabled ? 0.4 : 1
        drawItem(ctx, d, it, rs[i], it === d.menu.selected, i === d.hovered, labelOf(d, it, upper))
      })
      ctx.globalAlpha = 1
      spacing(ctx, 0)
      ctx.restore()
    }
  }
}

/**
 * Big tiles in a grid of `cols` (the main items), then the secondary items as a row of smaller
 * pills under them. Every direction moves to the nearest item.
 */
function tiles({ cols = 2, tileHeight, pillHeight, gap = 20, drawTile, drawPill }) {
  const rects = (b) => {
    const main = []
    const sub = []
    b.items.forEach((it, i) => (it.secondary ? sub : main).push(i))
    const c = Math.max(1, Math.min(cols, main.length))
    const tw = (b.width - gap * (c - 1)) / c
    const th = tileHeight(b)
    const out = []
    main.forEach((idx, k) => {
      out[idx] = { x: b.x + (k % c) * (tw + gap), y: b.y + Math.floor(k / c) * (th + gap), w: tw, h: th }
    })
    const y = b.y + Math.ceil(main.length / c) * (th + gap)
    if (sub.length) {
      const ph = pillHeight(b)
      const pw = (b.width - gap * (sub.length - 1)) / sub.length
      sub.forEach((idx, k) => {
        out[idx] = pw < b.sz(22) * 7 ? { x: b.x, y: y + k * (ph + 12), w: b.width, h: ph } : { x: b.x + k * (pw + gap), y, w: pw, h: ph }
      })
    }
    return out
  }
  return {
    nav: 'grid',
    rect: (i, b) => rects(b)[i],
    height(b) {
      return rects(b).reduce((bottom, r) => Math.max(bottom, r.y + r.h), b.y) - b.y
    },
    draw(ctx, d) {
      const rs = rects(d.box)
      let k = 0
      ctx.save()
      ctx.textBaseline = 'middle'
      d.box.items.forEach((it, i) => {
        ctx.globalAlpha = it.disabled ? 0.4 : 1
        if (it.secondary) drawPill(ctx, d, it, rs[i], it === d.menu.selected, i === d.hovered)
        else drawTile(ctx, d, it, rs[i], it === d.menu.selected, i === d.hovered, k++)
      })
      ctx.globalAlpha = 1
      ctx.restore()
    }
  }
}

/** A focus ring: a line of `color` outside a rounded shape, a gap of `gap` away. */
function ring(ctx, r, radius, color, gap = 6, width = 4) {
  ctx.save()
  ctx.strokeStyle = color
  ctx.lineWidth = width
  ctx.beginPath()
  ctx.roundRect(r.x - gap, r.y - gap, r.w + gap * 2, r.h + gap * 2, radius + gap)
  ctx.stroke()
  ctx.restore()
}

// ---------------------------------------------------------------------------------------------
// Zen: a centred typographic title, a small centred menu and a lot of empty space. Flat, no
// texture; the focused item is brighter, with a short accent line under it.

const ZEN_LIST = list({
  height: (it, b) => (it.secondary ? Math.max(48, b.sz(24) * 2) : Math.max(56, b.sz(28) * 2)),
  gap: 4,
  rule: 16,
  drawItem(ctx, d, it, r, on, hover) {
    const t = d.ui.theme
    const size = it.secondary ? 24 : 28
    ctx.font = d.ui.font('body', on ? 600 : 400, size)
    ctx.textAlign = 'center'
    ctx.fillStyle = on ? t.text : hover ? t.text2 : t.muted
    const cy = r.y + r.h / 2 - 3
    ctx.fillText(labelOf(d, it), r.x + r.w / 2, cy)
    if (on) {
      ctx.fillStyle = t.accent
      ctx.fillRect(r.x + r.w / 2 - 20, Math.min(r.y + r.h - 3, cy + d.sz(size) * 0.6 + 4), 40, 2)
    }
  }
})

const ZEN_ROW = row({
  height: (b) => Math.max(52, b.sz(24) * 2.2),
  gap: 16,
  pad: 20,
  font: ['body', 600, 24],
  drawItem(ctx, d, it, r, on, hover, text) {
    const t = d.ui.theme
    ctx.font = d.ui.font('body', on ? 600 : 400, 24)
    ctx.textAlign = 'center'
    ctx.fillStyle = on ? t.text : hover ? t.text2 : t.muted
    const cy = r.y + r.h / 2 - 3
    ctx.fillText(text, r.x + r.w / 2, cy)
    if (on) {
      ctx.fillStyle = t.accent
      ctx.fillRect(r.x + r.w / 2 - 20, Math.min(r.y + r.h - 3, cy + d.sz(24) * 0.6 + 4), 40, 2)
    }
  }
})

const ZEN = {
  name: 'zen',
  look: { radius: 0, panel: 'flat', texture: 'none', focus: 'line' },
  fonts: { display: SERIF },

  /** A small mark (the game's `art`, drawn 96 × 72) over the name, the tagline, the menu, a quiet footer. */
  title(ctx, { menu, art, status, title, subtitle }, ui) {
    const { t, w, h, s, tall, px } = screen(ui)
    const m = margins(ui)
    ctx.save()
    ctx.fillStyle = t.ground
    ctx.fillRect(0, 0, w, h)
    ui.texture(ctx)
    let y = Math.max(s.top + 64, h * (tall ? 0.12 : 0.1))
    if (art) {
      drawArt(ctx, ui, art, { x: m.cx - 48, y, w: 96, h: 72 })
      y += 72 + 24
    }
    y = ui.name(ctx, { text: title, x: m.cx, top: y, maxW: m.maxW, size: tall ? 104 : 128, min: 48, weight: 600, align: 'center', spacing: -1 }).bottom
    if (subtitle) {
      ctx.font = ui.font('body', 400, 24)
      ctx.fillStyle = t.muted
      y = wrapCentred(ctx, ui, subtitle, m.cx, y + 16 + px(24), Math.min(640, m.maxW), px(24) * 1.4)
    }
    const footY = h - Math.max(s.bottom + 40, 48)
    const width = Math.min(520, m.maxW)
    placeMenu(menu, { x: m.cx - width / 2, y: Math.max(y + 56, h * (tall ? 0.4 : 0.52)), width, padX: 0, look: ZEN_LIST }, footY - px(22) - 24, y + 32)
    menu?.draw(ctx, { ui })
    footer(ctx, ui, { status, x: m.cx, y: footY, align: 'center' })
    ctx.restore()
  },

  /** The game dimmed almost to the ground, and in the middle: Paused, the title, the stats, the menu. */
  pause(ctx, { menu, title, label, stats, status }, ui) {
    const { t, w, h, s, tall, px } = screen(ui)
    const m = margins(ui)
    ctx.save()
    ctx.fillStyle = ui.alpha(t.ground, 0.88)
    ctx.fillRect(0, 0, w, h)
    let y = Math.max(s.top + 64, h * (tall ? 0.14 : 0.16))
    ctx.textAlign = 'center'
    ctx.textBaseline = 'alphabetic'
    ctx.font = ui.font('body', 500, 22)
    spacing(ctx, 2)
    ctx.fillStyle = t.muted
    ctx.fillText(label, m.cx, y + px(22))
    spacing(ctx, 0)
    y = ui.name(ctx, { text: title, x: m.cx, top: y + px(22) + 14, maxW: m.maxW, size: 80, min: 40, weight: 600, align: 'center', spacing: -0.5 }).bottom
    if (stats.length) {
      ctx.font = ui.font('body', 400, 22)
      ctx.fillStyle = t.muted
      ctx.textAlign = 'center'
      y = wrapCentred(ctx, ui, statLine(stats), m.cx, y + 14 + px(22), m.maxW, px(22) * 1.4)
    }
    const footY = h - Math.max(s.bottom + 40, 48)
    const width = Math.min(480, m.maxW)
    placeMenu(menu, { x: m.cx - width / 2, y: y + 48, width, padX: 0, look: ZEN_LIST }, footY - px(22) - 24, y + 24)
    menu?.draw(ctx, { ui })
    footer(ctx, ui, { status, list: [['a', 'Select'], ['b', 'Resume']], x: m.cx, y: footY, align: 'center' })
    ctx.restore()
  },

  /** Centred: the label, the score, a badge in accent words, the line, stats in columns, the buttons. */
  results(ctx, { menu, label, score, badge: badgeText, line, stats, status }, ui) {
    const { t, w, h, s, tall, px } = screen(ui)
    const m = margins(ui)
    ctx.save()
    ctx.fillStyle = t.ground
    ctx.fillRect(0, 0, w, h)
    ui.texture(ctx)
    let y = Math.max(s.top + 64, h * 0.1)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'alphabetic'
    ctx.font = ui.font('body', 500, 22)
    spacing(ctx, 2)
    ctx.fillStyle = t.muted
    ctx.fillText(label, m.cx, y + px(22))
    spacing(ctx, 0)
    y += px(22) + 12
    const size = tall ? 110 : 140
    ctx.font = ui.font('display', 600, size)
    ctx.fillStyle = t.text
    ctx.fillText(String(score), m.cx, y + px(size) * 0.9, m.maxW)
    y += px(size) * 0.9
    if (badgeText) {
      ctx.font = ui.font('body', 700, 16)
      spacing(ctx, 3)
      ctx.fillStyle = t.accent
      ctx.fillText(String(badgeText).toUpperCase(), m.cx, y + 14 + px(16))
      spacing(ctx, 0)
      y += 14 + px(16)
    }
    if (line) {
      ctx.font = ui.font('body', 400, 22)
      ctx.fillStyle = t.text2
      y = wrapCentred(ctx, ui, line, m.cx, y + 20 + px(22), Math.min(620, m.maxW), px(22) * 1.4)
    }
    if (stats.length) y += 32 + statColumns(ctx, ui, stats, m.cx, y + 32, { width: Math.min(180, m.maxW / Math.min(3, stats.length)) })
    const footY = h - Math.max(s.bottom + 40, 48)
    const width = menu?.row ? m.maxW : Math.min(480, m.maxW)
    placeMenu(menu, { x: m.cx - width / 2, y: y + 40, width, padX: 0, look: menu?.row ? ZEN_ROW : ZEN_LIST }, footY - px(22) - 24, y + 24)
    menu?.draw(ctx, { ui })
    footer(ctx, ui, { status, x: m.cx, y: footY, align: 'center' })
    ctx.restore()
  }
}

// ---------------------------------------------------------------------------------------------
// Marquee: an arcade cabinet's attract screen. A big centred name with a hard shadow, a short
// centred menu of chunky buttons (the focused one lit in accent, with a bevel under it), scanlines.

const darker = (ui, color, k = 0.35) => ui.mix(color, '#000000', k)

/** A chunky button: its face, and a darker strip under it for depth. */
function bevelled(ctx, ui, r, face, bevel = 6) {
  const radius = Math.min(ui.look.radius, r.h / 2)
  ctx.fillStyle = darker(ui, face)
  ctx.beginPath()
  ctx.roundRect(r.x, r.y + bevel, r.w, r.h - bevel, radius)
  ctx.fill()
  ctx.fillStyle = face
  ctx.beginPath()
  ctx.roundRect(r.x, r.y, r.w, r.h - bevel, radius)
  ctx.fill()
}

const MARQUEE_LIST = list({
  height: (it, b) => (it.secondary ? Math.max(50, b.sz(22) * 2.3) : Math.max(64, b.sz(28) * 2.3)),
  gap: 8,
  drawItem(ctx, d, it, r, on, hover) {
    const { ui } = d
    const t = ui.theme
    const bevel = 6
    if (on) bevelled(ctx, ui, r, t.accent, bevel)
    else if (hover) {
      ctx.strokeStyle = t.lineStrong
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.roundRect(r.x + 1, r.y + 1, r.w - 2, r.h - bevel - 2, Math.min(ui.look.radius, r.h / 2))
      ctx.stroke()
    }
    ctx.font = it.secondary ? ui.font('display', 600, 22) : ui.font('display', 700, 28)
    spacing(ctx, 2)
    ctx.textAlign = 'center'
    ctx.fillStyle = on ? t.onAccent : it.secondary ? t.muted : t.text2
    ctx.fillText(labelOf(d, it, true), r.x + r.w / 2, r.y + (r.h - bevel) / 2 + 1)
    spacing(ctx, 0)
  }
})

const MARQUEE_ROW = row({
  height: (b) => Math.max(64, b.sz(24) * 2.6),
  gap: 20,
  pad: 32,
  font: ['display', 700, 24, 2, true],
  drawItem(ctx, d, it, r, on, hover, text) {
    const { ui } = d
    const t = ui.theme
    bevelled(ctx, ui, r, on ? t.accent : t.raised)
    if (hover && !on) {
      ctx.strokeStyle = t.lineStrong
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.roundRect(r.x + 1, r.y + 1, r.w - 2, r.h - 8, Math.min(ui.look.radius, r.h / 2))
      ctx.stroke()
    }
    ctx.font = ui.font('display', 700, 24)
    spacing(ctx, 2)
    ctx.textAlign = 'center'
    ctx.fillStyle = on ? t.onAccent : t.text
    ctx.fillText(text, r.x + r.w / 2, r.y + (r.h - 6) / 2 + 1)
  }
})

/** The name with a hard accent shadow (a logo is drawn as it is). Returns its bottom. */
function marqueeName(ctx, ui, text, x, top, maxW, size) {
  const opts = { text, x, top, maxW, size, min: 44, weight: 700, align: 'center', spacing: 2, upper: true }
  if (!ui.usesLogo(text)) ui.name(ctx, { ...opts, x: x + 6, top: top + 6, color: ui.theme.accent })
  return ui.name(ctx, opts).bottom + 6
}

const MARQUEE = {
  name: 'marquee',
  look: { radius: 0, panel: 'flat', texture: 'scanline', focus: 'bar' },

  /** The art full screen and dimmed, a high-score `strip` along the top, the name, the tagline, the menu or a blinking `prompt`. */
  title(ctx, { menu, art, status, title, subtitle, strip, prompt }, ui) {
    const { t, w, h, s, tall, px } = screen(ui)
    const m = margins(ui)
    ctx.save()
    ctx.fillStyle = t.ground
    ctx.fillRect(0, 0, w, h)
    drawArt(ctx, ui, art, { x: 0, y: 0, w, h })
    ctx.fillStyle = ui.alpha(t.ground, 0.55)
    ctx.fillRect(0, 0, w, h)
    ui.glow(ctx, m.cx, h * 0.35, Math.max(w, h) * 0.5, t.accent, 0.16)
    let y = Math.max(s.top + 32, 32)
    if (strip) {
      ctx.font = ui.font('mono', 600, 22)
      ctx.textAlign = 'center'
      ctx.textBaseline = 'top'
      ctx.fillStyle = t.accent
      ctx.fillText(String(strip), m.cx, y, m.maxW)
      y += px(22)
    }
    y = Math.max(y + 32, h * (tall ? 0.14 : 0.12))
    y = marqueeName(ctx, ui, title, m.cx, y, m.maxW, tall ? 96 : 132)
    if (subtitle) {
      ctx.font = ui.font('body', 600, 22)
      spacing(ctx, 3)
      ctx.fillStyle = t.text2
      y = wrapCentred(ctx, ui, String(subtitle).toUpperCase(), m.cx, y + 20 + px(22), Math.min(720, m.maxW), px(22) * 1.4)
      spacing(ctx, 0)
    }
    const footY = h - Math.max(s.bottom + 40, 48)
    if (menu) {
      const width = Math.min(440, m.maxW)
      placeMenu(menu, { x: m.cx - width / 2, y: Math.max(y + 48, h * (tall ? 0.46 : 0.5)), width, padX: 0, look: MARQUEE_LIST }, footY - px(22) - 24, y + 28)
      menu.draw(ctx, { ui })
    } else if (prompt && Math.floor((globalThis.performance?.now() ?? 0) / 530) % 2 === 0) {
      ctx.font = ui.font('display', 700, 30)
      spacing(ctx, 4)
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillStyle = t.text
      ctx.fillText(String(prompt).toUpperCase(), m.cx, Math.max(y + 80, h * 0.62), m.maxW)
      spacing(ctx, 0)
    }
    ui.texture(ctx)
    footer(ctx, ui, { status, x: m.cx, y: footY, align: 'center' })
    ctx.restore()
  },

  /** A boxed panel in the middle, an accent band along its top, the menu inside. */
  pause(ctx, { menu, title, label, stats, status }, ui) {
    const { t, w, h, s, px } = screen(ui)
    const m = margins(ui)
    ctx.save()
    ctx.fillStyle = ui.alpha(t.ground, 0.7)
    ctx.fillRect(0, 0, w, h)
    ui.texture(ctx)
    const pw = Math.min(560, m.maxW)
    const pad = 36
    const inner = { x: m.cx - pw / 2 + pad, width: pw - pad * 2, padX: 0, look: MARQUEE_LIST }
    const head = px(22) + 14 + px(56) * 0.92 + (stats.length ? 16 + px(22) : 0) + 32
    const menuH = menuHeight(menu, { ...inner, y: 0 })
    const footRoom = Math.max(s.bottom + 40, 48) + px(22) + 24
    const ph = Math.min(pad + head + menuH + pad, h - s.top - footRoom - 24)
    const panel = { x: m.cx - pw / 2, y: Math.max(s.top + 24, (h - footRoom - ph) / 2), w: pw, h: ph }
    ui.panel(ctx, panel)
    if (ui.look.radius === 0) {
      ctx.fillStyle = t.accent
      ctx.fillRect(panel.x, panel.y, panel.w, 8)
    } else ring(ctx, panel, ui.look.radius, t.accent, 0, 3)
    let y = panel.y + pad
    ctx.textAlign = 'center'
    ctx.textBaseline = 'alphabetic'
    ctx.font = ui.font('display', 700, 22)
    spacing(ctx, 4)
    ctx.fillStyle = t.accent
    ctx.fillText(String(label).toUpperCase(), m.cx, y + px(22))
    spacing(ctx, 0)
    y = ui.name(ctx, { text: title, x: m.cx, top: y + px(22) + 14, maxW: pw - pad * 2, size: 56, min: 32, weight: 700, align: 'center', spacing: 1, upper: true }).bottom
    if (stats.length) {
      ctx.font = ui.font('mono', 600, 22)
      ctx.fillStyle = t.text2
      ctx.textAlign = 'center'
      ctx.fillText(statLine(stats).toUpperCase(), m.cx, y + 16 + px(22), pw - pad * 2)
      y += 16 + px(22)
    }
    placeMenu(menu, { ...inner, y: y + 32 }, panel.y + panel.h - pad, y + 16)
    menu?.draw(ctx, { ui })
    footer(ctx, ui, { status, list: [['a', 'Select'], ['b', 'Resume']], x: m.cx, y: h - Math.max(s.bottom + 40, 48), align: 'center' })
    ctx.restore()
  },

  /** Centred: GAME OVER-style label, the score with a hard shadow, a badge, tiles, chunky buttons. */
  results(ctx, { menu, label, score, badge: badgeText, line, stats, status }, ui) {
    const { t, w, h, s, tall, px } = screen(ui)
    const m = margins(ui)
    ctx.save()
    ctx.fillStyle = t.ground
    ctx.fillRect(0, 0, w, h)
    ui.glow(ctx, m.cx, h * 0.2, Math.max(w, h) * 0.5, t.accent, 0.14)
    ui.glow(ctx, m.cx, h, Math.max(w, h) * 0.45, t.info, 0.08)
    let y = Math.max(s.top + 56, h * 0.08)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'alphabetic'
    ctx.font = ui.font('display', 700, 26)
    spacing(ctx, 4)
    ctx.fillStyle = t.accent
    ctx.fillText(String(label).toUpperCase(), m.cx, y + px(26))
    spacing(ctx, 0)
    y += px(26) + 12
    const size = tall ? 120 : 150
    ctx.font = ui.font('display', 700, size)
    const sy = y + px(size) * 0.9
    ctx.fillStyle = t.accent
    ctx.fillText(String(score), m.cx + 6, sy + 6, m.maxW)
    ctx.fillStyle = t.text
    ctx.fillText(String(score), m.cx, sy, m.maxW)
    y = sy + 16
    if (badgeText) y += badge(ctx, ui, badgeText, m.cx, y, 'center') + 8
    if (line) {
      ctx.font = ui.font('body', 500, 22)
      ctx.fillStyle = t.text2
      ctx.textAlign = 'center'
      y = wrapCentred(ctx, ui, line, m.cx, y + 12 + px(22), Math.min(640, m.maxW), px(22) * 1.4)
    }
    const list = stats.slice(0, 3)
    if (list.length) {
      const gap = 12
      const tw = Math.min(200, (m.maxW - gap * (list.length - 1)) / list.length)
      const th = px(15) + px(34) + 40
      const left = m.cx - (tw * list.length + gap * (list.length - 1)) / 2
      y += 28
      list.forEach((st, i) => {
        const r = { x: left + i * (tw + gap), y, w: tw, h: th }
        ui.panel(ctx, r, { shadow: false })
        ctx.textAlign = 'center'
        ctx.textBaseline = 'top'
        ctx.font = ui.font('body', 600, 15)
        spacing(ctx, 1)
        ctx.fillStyle = t.muted
        ctx.fillText(String(st.label).toUpperCase(), r.x + tw / 2, r.y + 14, tw - 20)
        spacing(ctx, 0)
        ctx.font = ui.font('mono', 600, 34)
        ctx.fillStyle = st.accent ? t.accent : t.text
        ctx.fillText(String(st.value), r.x + tw / 2, r.y + 22 + px(15), tw - 20)
      })
      y += th
    }
    const footY = h - Math.max(s.bottom + 40, 48)
    const width = menu?.row ? m.maxW : Math.min(440, m.maxW)
    placeMenu(menu, { x: m.cx - width / 2, y: y + 36, width, padX: 0, look: menu?.row ? MARQUEE_ROW : MARQUEE_LIST }, footY - px(22) - 24, y + 20)
    menu?.draw(ctx, { ui })
    ui.texture(ctx)
    footer(ctx, ui, { status, x: m.cx, y: footY, align: 'center' })
    ctx.restore()
  }
}

// ---------------------------------------------------------------------------------------------
// Storybook: the game's illustration full screen, a serif title, and the menu on a framed paper
// card. The focused row is a soft rounded fill with a dot in accent.

const STORY_LIST = list({
  height: (it, b) => (it.secondary ? Math.max(46, b.sz(22) * 2) : Math.max(54, b.sz(26) * 2)),
  gap: 4,
  rule: 14,
  detail: true,
  drawRule(ctx, d, y, r) {
    ctx.fillStyle = d.ui.alpha(d.ui.theme.text, 0.12)
    ctx.fillRect(r.x + 16, y, r.w - 32, 1)
  },
  drawItem(ctx, d, it, r, on, hover) {
    const { ui } = d
    const t = ui.theme
    const radius = Math.min(ui.look.radius, r.h / 2)
    if (on || hover) {
      ctx.fillStyle = on ? ui.alpha(t.accent, 0.2) : ui.alpha(t.text, 0.06)
      ctx.beginPath()
      ctx.roundRect(r.x, r.y, r.w, r.h, radius)
      ctx.fill()
    }
    if (on) {
      ctx.fillStyle = t.accent
      ctx.beginPath()
      ctx.arc(r.x + 20, r.y + r.h / 2, 5, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.font = it.secondary ? ui.font('body', 500, 22) : ui.font('display', on ? 700 : 600, 26)
    ctx.textAlign = 'left'
    ctx.fillStyle = on ? t.text : it.secondary ? t.muted : t.text2
    ctx.fillText(labelOf(d, it), r.x + 40, r.y + r.h / 2 + 1, r.w - 56)
  }
})

const STORY_ROW = row({
  height: (b) => Math.max(56, b.sz(22) * 2.5),
  gap: 16,
  pad: 30,
  font: ['display', 700, 22],
  drawItem(ctx, d, it, r, on, hover, text) {
    const { ui } = d
    const t = ui.theme
    const radius = Math.min(ui.look.radius, r.h / 2)
    ctx.fillStyle = on ? t.accent : ui.alpha(t.text, 0.08)
    ctx.beginPath()
    ctx.roundRect(r.x, r.y, r.w, r.h, radius)
    ctx.fill()
    if (hover && !on) {
      ctx.strokeStyle = t.lineStrong
      ctx.lineWidth = 2
      ctx.stroke()
    }
    ctx.font = ui.font('display', on ? 700 : 600, 22)
    ctx.textAlign = 'center'
    ctx.fillStyle = on ? t.onAccent : t.text
    ctx.fillText(text, r.x + r.w / 2, r.y + r.h / 2 + 1)
  }
})

/** The centred heading of a storybook card: a small label, the title, the stats. Returns the bottom. */
function storyHeading(ctx, ui, { label, title, stats, cx, y, maxW, draw }) {
  const { t, px } = screen(ui)
  ctx.save()
  ctx.textAlign = 'center'
  ctx.textBaseline = 'alphabetic'
  ctx.font = ui.font('body', 600, 16)
  spacing(ctx, 3)
  ctx.fillStyle = t.accent
  if (draw) ctx.fillText(String(label).toUpperCase(), cx, y + px(16))
  spacing(ctx, 0)
  y += px(16) + 12
  if (draw) y = ui.name(ctx, { text: title, x: cx, top: y, maxW, size: 56, min: 32, weight: 600, align: 'center', spacing: -0.5 }).bottom
  else y += px(56) * 0.92
  if (stats.length) {
    ctx.font = ui.font('body', 400, 20)
    ctx.fillStyle = t.text2
    if (draw) ctx.fillText(statLine(stats), cx, y + 14 + px(20), maxW)
    y += 14 + px(20)
  }
  ctx.restore()
  return y
}

const STORYBOOK = {
  name: 'storybook',
  look: { radius: 18, panel: 'paper', texture: 'paper', focus: 'soft' },
  fonts: { display: SERIF },

  /** The art full screen (the top on a tall screen), the name over it, the menu on a paper card. */
  title(ctx, { menu, art, status, title, subtitle }, ui) {
    const { t, w, h, s, tall, px } = screen(ui)
    const m = margins(ui)
    ctx.save()
    ctx.fillStyle = t.ground
    ctx.fillRect(0, 0, w, h)
    const artRect = tall ? { x: 0, y: 0, w, h: h * 0.55 } : { x: 0, y: 0, w, h }
    drawArt(ctx, ui, art, artRect)
    // A soft wash behind the words: from the left on a wide screen, down into the ground on a tall one.
    const wash = tall ? ctx.createLinearGradient(0, h * 0.3, 0, h * 0.55) : ctx.createLinearGradient(0, 0, w * 0.6, 0)
    wash.addColorStop(0, ui.alpha(t.ground, tall ? 0 : 0.8))
    wash.addColorStop(1, ui.alpha(t.ground, tall ? 1 : 0))
    ctx.fillStyle = wash
    if (tall) {
      ctx.fillRect(0, h * 0.3, w, h * 0.25 + 1)
      ctx.fillStyle = ui.alpha(t.ground, 0.35)
      ctx.fillRect(0, 0, w, h * 0.3)
    } else ctx.fillRect(0, 0, w, h)
    ui.texture(ctx)
    let y = Math.max(s.top + 56, h * 0.08)
    const maxW = tall ? m.maxW : Math.min(w * 0.45, m.maxW)
    // The name and tagline sit on the scene, not the card: in the theme's text if it reads there.
    y = ui.name(ctx, { text: title, x: m.l, top: y, maxW, size: tall ? 80 : 96, min: 44, weight: 700, spacing: -1, color: readable(t.text, t.ground) }).bottom
    if (subtitle) {
      ctx.font = ui.font('body', 400, 22)
      ctx.fillStyle = readable(t.text2, t.ground)
      ctx.textAlign = 'left'
      y = ui.wrapText(ctx, subtitle, m.l, y + 14 + px(22), Math.min(maxW, 520), px(22) * 1.4)
    }
    const footY = h - Math.max(s.bottom + 40, 48)
    const cardW = tall ? m.maxW : Math.min(460, w * 0.4)
    const pad = 16
    const inner = { x: m.l + pad, width: cardW - pad * 2, padX: 40, look: STORY_LIST }
    const top = Math.max(y + 36, h * (tall ? 0.5 : 0.4))
    const height = menuHeight(menu, { ...inner, y: top + 20 })
    const cardY = Math.max(y + 20, Math.min(top, footY - px(17) - 24 - height - 40))
    if (menu) {
      ui.panel(ctx, { x: m.l, y: cardY, w: cardW, h: height + 40 })
      menu.place({ ...inner, y: cardY + 20 })
      menu.draw(ctx, { ui })
    }
    footer(ctx, ui, { status, x: m.l, y: footY })
    ctx.restore()
  },

  /** A paper card in the middle of the dimmed game: label, title, stats, the menu. */
  pause(ctx, { menu, title, label, stats, status }, ui) {
    const { t, w, h, s, px } = screen(ui)
    const m = margins(ui)
    ctx.save()
    ctx.fillStyle = ui.alpha(t.ground, 0.6)
    ctx.fillRect(0, 0, w, h)
    const cw = Math.min(560, m.maxW)
    const pad = 32
    const inner = { x: m.cx - cw / 2 + 16, width: cw - 32, padX: 40, look: STORY_LIST }
    const headH = storyHeading(ctx, ui, { label, title, stats, cx: m.cx, y: 0, maxW: cw - pad * 2, draw: false })
    const menuH = menuHeight(menu, { ...inner, y: 0 })
    const footRoom = Math.max(s.bottom + 40, 48) + px(22) + 24
    const ch = Math.min(pad + headH + 28 + menuH + pad, h - s.top - footRoom - 24)
    const card = { x: m.cx - cw / 2, y: Math.max(s.top + 24, (h - footRoom - ch) / 2), w: cw, h: ch }
    ui.panel(ctx, card)
    const y = storyHeading(ctx, ui, { label, title, stats, cx: m.cx, y: card.y + pad, maxW: cw - pad * 2, draw: true })
    placeMenu(menu, { ...inner, y: y + 28 }, card.y + card.h - pad, y + 12)
    menu?.draw(ctx, { ui })
    footer(ctx, ui, { status, list: [['a', 'Select'], ['b', 'Resume']], x: m.cx, y: h - Math.max(s.bottom + 40, 48), align: 'center' })
    ctx.restore()
  },

  /** A paper card: the label, the score, a pill badge, the line, stats in columns, the buttons. `aside` beside it. */
  results(ctx, { menu, label, score, badge: badgeText, line, stats, aside, status }, ui) {
    const { t, w, h, s, tall, px } = screen(ui)
    const m = margins(ui)
    ctx.save()
    ctx.fillStyle = t.ground
    ctx.fillRect(0, 0, w, h)
    ui.glow(ctx, w * 0.25, h * 0.3, Math.max(w, h) * 0.5, t.accent, 0.1)
    ui.glow(ctx, w * 0.9, h, Math.max(w, h) * 0.5, t.info, 0.07)
    ui.texture(ctx)
    const cw = Math.min(640, m.maxW)
    const withAside = aside && !tall && m.maxW >= cw + 48 + 360
    const cx = withAside ? m.l + cw / 2 : m.cx
    const pad = 36
    const size = tall ? 100 : 120
    const body = (y, draw) => {
      ctx.save()
      ctx.textAlign = 'center'
      ctx.textBaseline = 'alphabetic'
      ctx.font = ui.font('body', 600, 16)
      spacing(ctx, 3)
      ctx.fillStyle = t.accent
      if (draw) ctx.fillText(String(label).toUpperCase(), cx, y + px(16))
      spacing(ctx, 0)
      y += px(16) + 10
      ctx.font = ui.font('display', 700, size)
      ctx.fillStyle = t.text
      if (draw) ctx.fillText(String(score), cx, y + px(size) * 0.9, cw - pad * 2)
      y += px(size) * 0.9 + 14
      if (badgeText) y += (draw ? badge(ctx, ui, badgeText, cx, y, 'center') : px(16) + 16) + 6
      if (line) {
        ctx.font = ui.font('body', 400, 21)
        ctx.fillStyle = t.text2
        y = draw ? wrapCentred(ctx, ui, line, cx, y + 10 + px(21), cw - pad * 2, px(21) * 1.4) : y + 10 + px(21) * (1 + 1.4 * Math.max(0, Math.ceil((ctx.measureText(line).width || 0) / (cw - pad * 2)) - 1))
      }
      if (stats.length) {
        const sh = draw ? statColumns(ctx, ui, stats, cx, y + 24, { width: Math.min(170, (cw - pad * 2) / Math.min(3, stats.length)) }) : px(15) + 8 + px(30)
        y += 24 + sh
      }
      ctx.restore()
      return y
    }
    const at = { x: cx - cw / 2 + pad, width: cw - pad * 2, padX: 0, look: menu?.row ? STORY_ROW : STORY_LIST }
    const menuH = menuHeight(menu, { ...at, y: 0 })
    const footRoom = Math.max(s.bottom + 40, 48) + px(22) + 24
    const ch = Math.min(pad + body(0, false) + 28 + menuH + pad, h - s.top - footRoom - 24)
    const card = { x: cx - cw / 2, y: Math.max(s.top + 24, (h - footRoom - ch) / 2), w: cw, h: ch }
    ui.panel(ctx, card)
    const y = body(card.y + pad, true)
    placeMenu(menu, { ...at, y: y + 28 }, card.y + card.h - pad, y + 12)
    menu?.draw(ctx, { ui })
    if (withAside) drawAside(ctx, ui, aside, card.x + card.w, card.y)
    footer(ctx, ui, { status, x: m.cx, y: h - Math.max(s.bottom + 40, 48), align: 'center' })
    ctx.restore()
  }
}

// ---------------------------------------------------------------------------------------------
// Party: everyone on one screen. The name, big coloured tiles in a grid (every direction moves),
// the smaller items as pills, and the players along the bottom. Round shapes; the focused tile
// gets a ring.

/** A tile's colour: the item's own, or the theme's accent, info, ok and bad in turn. */
const tileColor = (t, it, k) => it.color ?? [t.accent, t.info, t.ok, t.bad][k % 4]

function drawPartyTile(ctx, d, it, r, on, hover, k) {
  const { ui } = d
  const t = ui.theme
  const radius = Math.min(ui.look.radius, r.h / 2)
  if (on) ring(ctx, r, radius, t.text, 7, 4)
  ctx.fillStyle = tileColor(t, it, k)
  ctx.beginPath()
  ctx.roundRect(r.x, r.y, r.w, r.h, radius)
  ctx.fill()
  if (hover && !on) {
    ctx.fillStyle = 'rgba(255,255,255,0.12)'
    ctx.fill()
  }
  const ink = it.ink ?? t.onAccent
  const padX = Math.min(28, r.w * 0.1)
  if (it.description && r.h >= d.sz(18) * 2 + d.sz(32) + 40) {
    ctx.font = ui.font('body', 500, 18)
    ctx.textAlign = 'left'
    ctx.fillStyle = ui.alpha(ink, 0.8)
    ctx.fillText(String(it.description), r.x + padX, r.y + 22 + d.sz(18) / 2, r.w - padX * 2)
  }
  ctx.font = ui.font('display', 700, 32)
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  ctx.fillStyle = ink
  ctx.fillText(labelOf(d, it), r.x + padX, r.y + r.h - 24, r.w - padX * 2)
  ctx.textBaseline = 'middle'
}

function drawPartyPill(ctx, d, it, r, on, hover) {
  const { ui } = d
  const t = ui.theme
  const radius = Math.min(ui.look.radius, r.h / 2)
  if (on) ring(ctx, r, radius, t.text, 5, 3)
  ctx.fillStyle = on ? t.raised : ui.alpha(t.text, 0.06)
  ctx.beginPath()
  ctx.roundRect(r.x, r.y, r.w, r.h, radius)
  ctx.fill()
  if (hover && !on) {
    ctx.strokeStyle = t.lineStrong
    ctx.lineWidth = 2
    ctx.stroke()
  }
  ctx.font = ui.font('body', 600, 22)
  ctx.textAlign = 'center'
  ctx.fillStyle = on ? t.text : t.text2
  ctx.fillText(labelOf(d, it), r.x + r.w / 2, r.y + r.h / 2 + 1, r.w - 24)
}

const PARTY_TILES = tiles({
  tileHeight: (b) => Math.max(140, b.sz(32) * 2 + b.sz(18) + 64),
  pillHeight: (b) => Math.max(56, b.sz(22) * 2.4),
  drawTile: drawPartyTile,
  drawPill: drawPartyPill
})

const PARTY_PAUSE_TILES = tiles({
  tileHeight: (b) => Math.max(104, b.sz(32) * 2 + 40),
  pillHeight: (b) => Math.max(56, b.sz(22) * 2.4),
  drawTile: drawPartyTile,
  drawPill: drawPartyPill
})

const PARTY_ROW = row({
  height: (b) => Math.max(60, b.sz(22) * 2.6),
  gap: 24,
  pad: 32,
  font: ['body', 700, 22],
  drawItem(ctx, d, it, r, on, hover, text) {
    const { ui } = d
    const t = ui.theme
    const radius = Math.min(ui.look.radius, r.h / 2)
    if (on) ring(ctx, r, radius, t.text, 6, 3)
    ctx.fillStyle = on ? t.accent : t.raised
    ctx.beginPath()
    ctx.roundRect(r.x, r.y, r.w, r.h, radius)
    ctx.fill()
    if (hover && !on) {
      ctx.strokeStyle = t.lineStrong
      ctx.lineWidth = 2
      ctx.stroke()
    }
    ctx.font = ui.font('body', 700, 22)
    ctx.textAlign = 'center'
    ctx.fillStyle = on ? t.onAccent : t.text
    ctx.fillText(text, r.x + r.w / 2, r.y + r.h / 2 + 1)
  }
})

/** The players along the bottom: a place each, filled by who has joined, empty ones saying how to join. Returns its height. */
function playerStrip(ctx, ui, { players = [], slots, join = 'Join', x, bottom, width, draw = true }) {
  const n = Math.max(players.length, slots ?? 0)
  if (!n) return 0
  const t = ui.theme
  const px = ui.px
  const sh = Math.max(76, px(20) * 2 + 36)
  if (!draw) return sh
  const gap = 16
  const sw = Math.min(240, (width - gap * (n - 1)) / n)
  const left = x + (width - (sw * n + gap * (n - 1))) / 2
  const y = bottom - sh
  const radius = Math.min(ui.look.radius, sh / 2)
  ctx.save()
  ctx.textBaseline = 'middle'
  for (let i = 0; i < n; i++) {
    const p = players[i]
    const r = { x: left + i * (sw + gap), y, w: sw, h: sh }
    ctx.beginPath()
    ctx.roundRect(r.x, r.y, r.w, r.h, radius)
    if (p) {
      ctx.fillStyle = t.raised
      ctx.fill()
      const c = p.color ?? tileColor(t, {}, i)
      const ar = Math.min(sh * 0.3, 24)
      ctx.fillStyle = c
      ctx.beginPath()
      ctx.arc(r.x + 18 + ar, r.y + sh / 2, ar, 0, Math.PI * 2)
      ctx.fill()
      ctx.font = ui.font('display', 700, 20)
      ctx.textAlign = 'center'
      ctx.fillStyle = t.onAccent
      ctx.fillText(String(p.name ?? '?').slice(0, 1).toUpperCase(), r.x + 18 + ar, r.y + sh / 2 + 1)
      ctx.font = ui.font('body', 600, 20)
      ctx.textAlign = 'left'
      ctx.fillStyle = t.text
      ctx.fillText(String(p.name ?? `Player ${i + 1}`), r.x + 30 + ar * 2, r.y + sh / 2 + 1, r.w - 42 - ar * 2)
    } else {
      ctx.setLineDash?.([6, 6])
      ctx.strokeStyle = t.lineStrong
      ctx.lineWidth = 2
      ctx.stroke()
      ctx.setLineDash?.([])
      ctx.font = ui.font('body', 500, 20)
      ctx.textAlign = 'center'
      ctx.fillStyle = t.muted
      ctx.fillText(join, r.x + r.w / 2, r.y + sh / 2 + 1, r.w - 24)
    }
  }
  ctx.restore()
  return sh
}

const PARTY = {
  name: 'party',
  look: { radius: 24, panel: 'flat', texture: 'none', focus: 'ring' },

  /** The name top left, big tiles under it, the players (`players`, `slots`, `join`) along the bottom. */
  title(ctx, { menu, art, status, title, subtitle, players, slots, join }, ui) {
    const { t, w, h, s, tall, px } = screen(ui)
    const m = margins(ui)
    ctx.save()
    ctx.fillStyle = t.ground
    ctx.fillRect(0, 0, w, h)
    if (art) {
      drawArt(ctx, ui, art, { x: 0, y: 0, w, h })
      ctx.fillStyle = ui.alpha(t.ground, 0.65)
      ctx.fillRect(0, 0, w, h)
    } else {
      ui.glow(ctx, w * 0.15, h * 0.2, Math.max(w, h) * 0.45, t.accent, 0.14)
      ui.glow(ctx, w * 0.9, h * 0.3, Math.max(w, h) * 0.4, t.info, 0.12)
      ui.glow(ctx, w * 0.6, h, Math.max(w, h) * 0.45, t.ok, 0.08)
    }
    ui.texture(ctx)
    const gw = Math.min(m.maxW, tall ? m.maxW : 1040)
    const gx = m.cx - gw / 2
    let y = Math.max(s.top + 48, h * 0.06)
    y = ui.name(ctx, { text: title, x: gx, top: y, maxW: gw, size: tall ? 80 : 88, min: 44, weight: 700, spacing: -1 }).bottom
    if (subtitle) {
      ctx.font = ui.font('body', 500, 22)
      ctx.fillStyle = t.text2
      ctx.textAlign = 'left'
      y = ui.wrapText(ctx, subtitle, gx, y + 12 + px(22), gw, px(22) * 1.4)
    }
    const footY = h - Math.max(s.bottom + 32, 40)
    const bottom = h - Math.max(s.bottom + 24, 24)
    const sh = playerStrip(ctx, ui, { players, slots, join, x: gx, bottom, width: gw, draw: false })
    const floor = sh ? bottom - sh - 24 : footY - px(22) - 24
    placeMenu(menu, { x: gx, y: y + 32, width: gw, padX: 0, look: PARTY_TILES }, floor, y + 20)
    menu?.draw(ctx, { ui })
    if (sh) playerStrip(ctx, ui, { players, slots, join, x: gx, bottom, width: gw })
    else footer(ctx, ui, { status, x: gx, y: footY })
    ctx.restore()
  },

  /** The title and stats centred over the dimmed game, the pause items as tiles. */
  pause(ctx, { menu, title, label, stats, status }, ui) {
    const { t, w, h, s, px } = screen(ui)
    const m = margins(ui)
    ctx.save()
    ctx.fillStyle = ui.alpha(t.ground, 0.78)
    ctx.fillRect(0, 0, w, h)
    let y = Math.max(s.top + 48, h * 0.08)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'alphabetic'
    ctx.font = ui.font('body', 700, 18)
    spacing(ctx, 3)
    ctx.fillStyle = t.accent
    ctx.fillText(String(label).toUpperCase(), m.cx, y + px(18))
    spacing(ctx, 0)
    y = ui.name(ctx, { text: title, x: m.cx, top: y + px(18) + 12, maxW: m.maxW, size: 64, min: 36, weight: 700, align: 'center', spacing: -0.5 }).bottom
    if (stats.length) {
      ctx.font = ui.font('body', 500, 22)
      ctx.fillStyle = t.text2
      y = wrapCentred(ctx, ui, statLine(stats), m.cx, y + 14 + px(22), m.maxW, px(22) * 1.4)
    }
    const footY = h - Math.max(s.bottom + 32, 40)
    const gw = Math.min(760, m.maxW)
    placeMenu(menu, { x: m.cx - gw / 2, y: y + 40, width: gw, padX: 0, look: PARTY_PAUSE_TILES }, footY - px(22) - 24, y + 24)
    menu?.draw(ctx, { ui })
    footer(ctx, ui, { status, list: [['a', 'Select'], ['b', 'Resume']], x: m.cx, y: footY, align: 'center' })
    ctx.restore()
  },

  /** Centred and loud: the score, a pill badge, coloured stat tiles, round buttons, the players along the bottom. */
  results(ctx, { menu, label, score, badge: badgeText, line, stats, status, players, slots, join }, ui) {
    const { t, w, h, s, tall, px } = screen(ui)
    const m = margins(ui)
    ctx.save()
    ctx.fillStyle = t.ground
    ctx.fillRect(0, 0, w, h)
    ui.glow(ctx, w * 0.2, h * 0.2, Math.max(w, h) * 0.45, t.accent, 0.16)
    ui.glow(ctx, w * 0.85, h * 0.4, Math.max(w, h) * 0.4, t.info, 0.12)
    ui.texture(ctx)
    let y = Math.max(s.top + 48, h * 0.07)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'alphabetic'
    ctx.font = ui.font('body', 700, 18)
    spacing(ctx, 3)
    ctx.fillStyle = t.accent
    ctx.fillText(String(label).toUpperCase(), m.cx, y + px(18))
    spacing(ctx, 0)
    y += px(18) + 8
    const size = tall ? 110 : 140
    ctx.font = ui.font('display', 700, size)
    ctx.fillStyle = t.text
    ctx.fillText(String(score), m.cx, y + px(size) * 0.9, m.maxW)
    y += px(size) * 0.9 + 14
    if (badgeText) y += badge(ctx, ui, badgeText, m.cx, y, 'center') + 6
    if (line) {
      ctx.font = ui.font('body', 500, 22)
      ctx.fillStyle = t.text2
      y = wrapCentred(ctx, ui, line, m.cx, y + 10 + px(22), Math.min(640, m.maxW), px(22) * 1.4)
    }
    const list = stats.slice(0, 3)
    if (list.length) {
      const gap = 16
      const tw = Math.min(200, (m.maxW - gap * (list.length - 1)) / list.length)
      const th = px(15) + px(34) + 40
      const left = m.cx - (tw * list.length + gap * (list.length - 1)) / 2
      y += 24
      list.forEach((st, i) => {
        const r = { x: left + i * (tw + gap), y, w: tw, h: th }
        ctx.fillStyle = tileColor(t, st, i)
        ctx.beginPath()
        ctx.roundRect(r.x, r.y, r.w, r.h, Math.min(ui.look.radius, th / 2))
        ctx.fill()
        ctx.textAlign = 'center'
        ctx.textBaseline = 'top'
        ctx.fillStyle = t.onAccent
        ctx.font = ui.font('body', 700, 15)
        spacing(ctx, 1)
        ctx.fillText(String(st.label).toUpperCase(), r.x + tw / 2, r.y + 14, tw - 20)
        spacing(ctx, 0)
        ctx.font = ui.font('display', 700, 34)
        ctx.fillText(String(st.value), r.x + tw / 2, r.y + 22 + px(15), tw - 20)
      })
      y += th
    }
    const bottom = h - Math.max(s.bottom + 24, 24)
    const gw = Math.min(m.maxW, 1040)
    const sh = playerStrip(ctx, ui, { players, slots, join, x: m.cx - gw / 2, bottom, width: gw, draw: false })
    const footY = h - Math.max(s.bottom + 32, 40)
    const floor = sh ? bottom - sh - 24 : footY - px(22) - 24
    const width = menu?.row ? m.maxW : Math.min(760, m.maxW)
    placeMenu(menu, { x: m.cx - width / 2, y: y + 36, width, padX: 0, look: menu?.row ? PARTY_ROW : PARTY_PAUSE_TILES }, floor, y + 20)
    menu?.draw(ctx, { ui })
    if (sh) playerStrip(ctx, ui, { players, slots, join, x: m.cx - gw / 2, bottom, width: gw })
    else footer(ctx, ui, { status, x: m.cx, y: footY, align: 'center' })
    ctx.restore()
  }
}

// ---------------------------------------------------------------------------------------------
// Cinematic: the scene is the screen. A dark wash low and to the left, the name in spaced
// capitals, a text-only menu low on the left (the focused item has a short accent line before
// it), no panels. Pause is a band along the bottom with the items side by side.

const CINE_LIST = list({
  height: (it, b) => (it.secondary ? Math.max(44, b.sz(24) * 1.8) : Math.max(52, b.sz(30) * 1.75)),
  gap: 4,
  drawItem(ctx, d, it, r, on, hover) {
    const { ui } = d
    const t = ui.theme
    if (on) {
      ctx.fillStyle = t.accent
      ctx.fillRect(r.x, r.y + r.h / 2 - 1.5, 32, 3)
    }
    ctx.font = it.secondary ? ui.font('display', 600, 24) : ui.font('display', on ? 700 : 600, 30)
    spacing(ctx, it.secondary ? 2 : 4)
    ctx.textAlign = 'left'
    ctx.fillStyle = on ? t.text : hover ? t.text2 : it.secondary ? t.muted : t.text2
    ctx.fillText(labelOf(d, it, true), r.x + 48, r.y + r.h / 2 + 1, r.w - 48)
    spacing(ctx, 0)
  }
})

const CINE_ROW = row({
  height: (b) => Math.max(52, b.sz(28) * 1.9),
  gap: 44,
  pad: 6,
  font: ['display', 700, 28, 4, true],
  align: 'left',
  drawItem(ctx, d, it, r, on, hover, text) {
    const { ui } = d
    const t = ui.theme
    ctx.font = ui.font('display', on ? 700 : 600, 28)
    spacing(ctx, 4)
    ctx.textAlign = 'left'
    ctx.fillStyle = on ? t.text : hover ? t.text2 : t.muted
    ctx.fillText(text, r.x + 6, r.y + r.h / 2 - 2)
    if (on) {
      ctx.fillStyle = t.accent
      ctx.fillRect(r.x + 6, r.y + r.h - 6, Math.min(r.w - 12, ctx.measureText(text).width), 2)
    }
  }
})

/** The dark wash that lets words sit on the scene: up from the bottom and in from the left. */
function cineWash(ctx, ui, w, h, tall) {
  const t = ui.theme
  const up = ctx.createLinearGradient(0, h, 0, h * 0.28)
  up.addColorStop(0, ui.alpha(t.ground, 0.92))
  up.addColorStop(0.35, ui.alpha(t.ground, 0.75))
  up.addColorStop(1, ui.alpha(t.ground, 0))
  ctx.fillStyle = up
  ctx.fillRect(0, 0, w, h)
  if (!tall) {
    const left = ctx.createLinearGradient(0, 0, w * 0.72, 0)
    left.addColorStop(0, ui.alpha(t.ground, 0.85))
    left.addColorStop(0.4, ui.alpha(t.ground, 0.6))
    left.addColorStop(1, ui.alpha(t.ground, 0))
    ctx.fillStyle = left
    ctx.fillRect(0, 0, w, h)
  }
}

const CINEMATIC = {
  name: 'cinematic',
  look: { radius: 0, panel: 'glass', texture: 'grain', focus: 'bar' },

  /** The art full screen, the name and menu low on the left, the button hints low on the right. */
  title(ctx, { menu, art, status, title, subtitle }, ui) {
    const { t, w, h, s, tall, px } = screen(ui)
    const m = margins(ui)
    ctx.save()
    ctx.fillStyle = t.ground
    ctx.fillRect(0, 0, w, h)
    drawArt(ctx, ui, art, { x: 0, y: 0, w, h })
    cineWash(ctx, ui, w, h, tall)
    ui.texture(ctx)
    const footY = h - Math.max(s.bottom + 40, 48)
    const floor = footY - px(22) - 28
    const width = tall ? m.maxW : Math.min(560, m.maxW)
    const at = { x: m.l, width, padX: 0, look: CINE_LIST }
    const menuH = menuHeight(menu, { ...at, y: 0 })
    const maxW = tall ? m.maxW : Math.min(w * 0.6, m.maxW)
    // Laid out from the bottom up: the menu on the floor, the tagline and the name above it.
    let nameSize = tall ? 80 : 104
    const tagH = subtitle ? px(24) * 1.4 : 0
    const menuY = Math.max(s.top + 48 + px(nameSize) + tagH + 40, floor - menuH)
    let y = menuY - 40 - tagH - (subtitle ? 10 : 0)
    if (subtitle) {
      ctx.font = ui.font('body', 600, 24)
      spacing(ctx, 1)
      ctx.fillStyle = t.text2
      ctx.textAlign = 'left'
      ctx.textBaseline = 'alphabetic'
      ctx.fillText(String(subtitle), m.l, y + 10 + px(24), maxW)
      spacing(ctx, 0)
    }
    // The name sits right on the tagline: measure the size it will take, then draw it there.
    ctx.font = ui.font('display', 700, nameSize)
    spacing(ctx, px(nameSize) * 0.1)
    while (nameSize > 48 && !ui.usesLogo(title) && ctx.measureText(String(title).toUpperCase()).width > maxW) {
      nameSize -= 4
      ctx.font = ui.font('display', 700, nameSize)
      spacing(ctx, px(nameSize) * 0.1)
    }
    spacing(ctx, 0)
    const nameH = ui.usesLogo(title) ? px(nameSize) * 1.15 : px(nameSize) * 0.92
    ui.name(ctx, { text: title, x: m.l, top: y - nameH, maxW, size: nameSize, min: nameSize, weight: 700, spacing: px(nameSize) * 0.1, upper: true })
    menu?.place({ ...at, y: menuY })
    menu?.draw(ctx, { ui })
    if (status) ui.status(ctx, m.l, footY, status)
    hints(ctx, ui, w - m.r - hints(ctx, ui, 0, 0, { list: [['a', 'Select'], ['b', 'Back']], draw: false }), footY, { list: [['a', 'Select'], ['b', 'Back']] })
    ctx.restore()
  },

  /** A dark band along the bottom: PAUSED, the title and stats in a line, the items side by side. */
  pause(ctx, { menu, title, label, stats, status }, ui) {
    const { t, w, h, s, px } = screen(ui)
    const m = margins(ui)
    ctx.save()
    ctx.fillStyle = ui.alpha(t.ground, 0.5)
    ctx.fillRect(0, 0, w, h)
    const at = { x: m.l, width: m.maxW, padX: 0, look: CINE_ROW }
    const menuH = menuHeight(menu, { ...at, y: 0 })
    const pad = 40
    const bandH = Math.min(h - s.top, pad + px(24) + 12 + px(24) + 32 + menuH + pad + Math.max(s.bottom, 0) + (status ? px(17) + 24 : 0))
    const band = { x: 0, y: h - bandH, w, h: bandH }
    ctx.fillStyle = ui.alpha(t.ground, 0.92)
    ctx.fillRect(band.x, band.y, band.w, band.h)
    ctx.fillStyle = t.line
    ctx.fillRect(0, band.y, w, 1)
    let y = band.y + pad
    ctx.textAlign = 'left'
    ctx.textBaseline = 'alphabetic'
    ctx.font = ui.font('display', 700, 24)
    spacing(ctx, 5)
    ctx.fillStyle = t.accent
    ctx.fillText(String(label).toUpperCase(), m.l, y + px(24))
    spacing(ctx, 0)
    y += px(24) + 12
    ctx.font = ui.font('body', 500, 24)
    ctx.fillStyle = t.text2
    ctx.fillText([title, statLine(stats)].filter(Boolean).join('  ·  '), m.l, y + px(24), m.maxW)
    y += px(24) + 32
    menu?.place({ ...at, y })
    menu?.draw(ctx, { ui })
    if (status) ui.status(ctx, m.l, h - Math.max(s.bottom + 32, 36), status)
    ctx.restore()
  },

  /** Low on the left: the label, the score, a line, stats in columns, the items side by side; `aside` on the right. */
  results(ctx, { menu, label, score, badge: badgeText, line, stats, aside, status }, ui) {
    const { t, w, h, s, tall, px } = screen(ui)
    const m = margins(ui)
    ctx.save()
    ctx.fillStyle = t.ground
    ctx.fillRect(0, 0, w, h)
    ui.glow(ctx, w * 0.75, h * 0.3, Math.max(w, h) * 0.55, t.accent, 0.08)
    ui.texture(ctx)
    const size = tall ? 120 : 150
    const maxW = tall ? m.maxW : Math.min(720, m.maxW)
    const at = { x: m.l, width: maxW, padX: 0, look: menu?.row ? CINE_ROW : CINE_LIST }
    const menuH = menuHeight(menu, { ...at, y: 0 })
    const footY = h - Math.max(s.bottom + 40, 48)
    const block = (y, draw) => {
      ctx.save()
      ctx.textAlign = 'left'
      ctx.textBaseline = 'alphabetic'
      ctx.font = ui.font('display', 700, 24)
      spacing(ctx, 5)
      ctx.fillStyle = t.accent
      if (draw) ctx.fillText([label, badgeText].filter(Boolean).join('  ·  ').toUpperCase(), m.l, y + px(24), maxW)
      spacing(ctx, 0)
      y += px(24) + 8
      ctx.font = ui.font('display', 700, size)
      ctx.fillStyle = t.text
      if (draw) ctx.fillText(String(score), m.l, y + px(size) * 0.9, maxW)
      y += px(size) * 0.9
      if (line) {
        ctx.font = ui.font('body', 400, 22)
        ctx.fillStyle = t.text2
        if (draw) ctx.fillText(String(line), m.l, y + 16 + px(22), maxW)
        y += 16 + px(22)
      }
      if (stats.length) y += 28 + (draw ? statColumns(ctx, ui, stats, m.l, y + 28, { width: Math.min(200, maxW / Math.min(3, stats.length)), align: 'left' }) : px(15) + 8 + px(30))
      ctx.restore()
      return y
    }
    const contentH = block(0, false) + 36 + menuH
    const top = Math.max(s.top + 48, footY - px(22) - 28 - contentH)
    const y = block(top, true)
    placeMenu(menu, { ...at, y: y + 36 }, footY - px(22) - 28, y + 20)
    menu?.draw(ctx, { ui })
    drawAside(ctx, ui, aside, m.l + maxW, Math.max(s.top + 96, top))
    if (status) ui.status(ctx, m.l, footY, status)
    ctx.restore()
  }
}

/** The templates by name (the console is in ui.js). */
export const TEMPLATES = { marquee: MARQUEE, storybook: STORYBOOK, party: PARTY, cinematic: CINEMATIC, zen: ZEN }
