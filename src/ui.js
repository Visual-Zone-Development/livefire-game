// pushplay runtime v47 — replaced by `update-runtime`; don't edit, extend from game.js.
//
// The screens of a game: the title, the pause panel and the results. A template lays them out
// and the game's theme dresses them: its colours, its fonts, its logo, its key art on the title,
// its stats on the pause panel and the results. The structure is the same in every game that
// picks a template; the look is the game's own.
//
//   const theme = createTheme({ accent: '#5cc8ff' })                // optional: the game's colours
//   const ui = createUI({ fit, input, settings, theme, template: 'console', name: 'My Game', tagline: 'One line about it' })
//   const titleMenu = createMenu(items, { style: 'console' })       // rows: { id, label, description?, chips?, verb? }
//   // each frame, by screen:
//   ui.title(ctx, { menu: titleMenu, art: (ctx, r) => drawKeyArt(ctx, r), status: { text: 'Ready' } })
//   ui.pause(ctx, { menu: pauseMenu, title: 'Level 3', stats: [{ label: 'Score', value: 340 }] })
//   ui.results(ctx, { menu: overMenu, label: 'Results', score: 412, badge: 'New best', line: '72 more than your best.', stats })
//
// Templates (ui-templates.js has all but the first; the design is in the kit's docs):
//   'console'    the default, PushPlay's own look: a list down the left, key art on the right
//   'marquee'    a big centred name, a short centred menu, chunky buttons, scanlines (arcade)
//   'storybook'  a full illustration with the menu on a framed card (adventure, cozy, story)
//   'party'      big tiles in a grid and the players along the bottom (party, local versus)
//   'cinematic'  the scene full screen, text-only menu low on the left (horror, staged 3D)
//   'zen'        a centred title, a small centred menu and lots of space (puzzle, calm)
// Or a template of the game's own: { title(ctx, opts, ui), pause(ctx, opts, ui), results(ctx, opts, ui) }
// (any it leaves out are the console's). Or no template at all: draw the screens yourself from
// menu.items, menu.selected and menu.rect(i).
//
// The theme may also give: logo (an image, or a function (ctx, rect), drawn in place of the name),
// radius (corner radius of panels and buttons), panel ('flat' | 'paper' | 'glass'), texture
// ('grain' | 'paper' | 'scanline' | 'none') and focus, how the focused entry of a list is marked
// ('bar' | 'soft' | 'ring' | 'line'). Left out, each template uses its own. A straight accent bar
// only ever goes on a square shape: with a radius above 0, 'bar' is drawn as 'soft'.
//
// The screens place their menus themselves (menu.place), so a game needn't lay them out. They
// follow the screen's shape: side by side on a wide screen, stacked on a tall one (a phone held
// upright). Text multiplies by the Text size setting, and never goes under `minText` (32 on a phone).

import { FONT_FACES } from './fonts.js'
import { readable, TEMPLATES } from './ui-templates.js'

/** PushPlay's own colours and fonts: what a game gets unless its theme says otherwise. */
export const THEME = {
  ground: '#0d0f14',
  surface: '#161a22',
  raised: '#1f2430',
  line: '#2a3040',
  lineStrong: '#3a4152',
  text: '#eef0f5',
  text2: '#c9cfdb',
  muted: '#9aa3b5',
  faint: '#6f788b',
  accent: '#ffb547',
  onAccent: '#1a1206',
  info: '#5cc8ff',
  ok: '#5cd69a',
  bad: '#ff8f7a',
  display: 'Chakra Petch',
  body: 'IBM Plex Sans',
  mono: 'IBM Plex Mono',
  fallback: 'system-ui, sans-serif',
  /** The game's logo, drawn in place of its name: an image, or a function (ctx, rect). */
  logo: null,
  /** Corner radius of panels and buttons; null for the template's own. */
  radius: null,
  /** 'flat' | 'paper' | 'glass'; null for the template's own. */
  panel: null,
  /** 'grain' | 'paper' | 'scanline' | 'none'; null for the template's own. */
  texture: null,
  /** How a list marks its focused entry: 'bar' | 'soft' | 'ring' | 'line'; null for the template's own. */
  focus: null
}

/** The kit's theme with the game's own colours or fonts over it. */
export function createTheme(overrides = {}) {
  return { ...THEME, ...overrides }
}

let fontsLoading = null
/** Load the embedded fonts once. Screens draw with the fallback until they are in. */
export function loadFonts() {
  if (fontsLoading || typeof FontFace === 'undefined' || !globalThis.document?.fonts) return fontsLoading ?? Promise.resolve()
  fontsLoading = Promise.all(
    FONT_FACES.map((f) => {
      const face = new FontFace(f.family, `url(${f.src})`, { weight: String(f.weight) })
      document.fonts.add(face)
      return face.load().catch(() => null)
    })
  )
  return fontsLoading
}

/** Whether the launcher has been told the game draws its own pause button (ui.pauseButton). */
let ownPauseSaid = false

const PATTERN_SIZE = 160
const patterns = {}
/**
 * A tile of texture laid over a screen so flat colour doesn't look like a placeholder: 'grain'
 * (faint noise), 'paper' (soft blotches and fibres) or 'scanline' (dark lines every 4px).
 */
function texturePattern(ctx, kind) {
  if (kind in patterns || typeof document === 'undefined') return patterns[kind] ?? null
  const size = kind === 'scanline' ? 4 : PATTERN_SIZE
  const c = document.createElement('canvas')
  c.width = c.height = size
  const g = c.getContext('2d')
  const img = g.createImageData(size, size)
  const d = img.data
  // Paper: a coarse grid of random values, smoothed between its points, so the blotches are soft.
  const cells = size / 20
  const blotch = kind === 'paper' ? Array.from({ length: cells * cells }, () => Math.random()) : null
  const soft = (x, y) => {
    const gx = x / 20
    const gy = y / 20
    const x0 = Math.floor(gx)
    const y0 = Math.floor(gy)
    const at = (cx, cy) => blotch[(cy % cells) * cells + (cx % cells)]
    const fx = gx - x0
    const fy = gy - y0
    const top = at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx
    const bottom = at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx
    return top * (1 - fy) + bottom * fy
  }
  for (let i = 0; i < d.length; i += 4) {
    const p = i / 4
    const x = p % size
    const y = Math.floor(p / size)
    if (kind === 'scanline') {
      d[i + 3] = y >= 2 ? 46 : 0
      continue
    }
    const v = Math.random() * 255
    d[i] = d[i + 1] = d[i + 2] = v
    d[i + 3] = 12
    if (blotch) {
      // Soft blotches of light and shade, a little grain, and now and then a fleck of fibre.
      const b = soft(x, y)
      const fleck = Math.random() < 0.003
      d[i] = d[i + 1] = d[i + 2] = fleck ? 0 : Math.round(b * 255 + (Math.random() - 0.5) * 40)
      d[i + 3] = fleck ? 26 : 10
    }
  }
  g.putImageData(img, 0, 0)
  patterns[kind] = ctx.createPattern(c, 'repeat')
  return patterns[kind]
}

const GENERIC_FONTS = new Set(['serif', 'sans-serif', 'monospace', 'cursive', 'system-ui'])

export function createUI({ fit, input, settings, theme = createTheme(), template = 'console', name = '', tagline = '', minText = 0 } = {}) {
  loadFonts()
  const t = theme
  const tpl = typeof template === 'string' ? (template === 'console' ? CONSOLE : TEMPLATES[template]) : template
  if (!tpl) throw new Error(`No menu template "${template}": use console, ${Object.keys(TEMPLATES).join(', ')} or a template object`)
  const scale = () => settings?.data?.textScale ?? 1
  const W = () => fit?.w ?? 1280
  const H = () => fit?.h ?? 800
  const safe = () => fit?.safe ?? { top: 0, right: 0, bottom: 0, left: 0 }
  /** Tall screens (a phone held upright) stack what wide ones put side by side. */
  const tall = () => H() > W() * 0.9
  const px = (size) => Math.max(minText, Math.round(size * scale()))
  /** A font family for canvas: the theme's, or the template's own when the theme kept the kit's. */
  const family = (kind) => {
    const own = t[kind] ?? t.body
    const f = tpl.fonts?.[kind] && own === THEME[kind] ? tpl.fonts[kind] : own
    return f.includes(',') || GENERIC_FONTS.has(f) ? f : `"${f}"`
  }

  const ui = {
    theme: t,
    /** The template's name ('console', 'marquee' …, or 'custom' for a game's own). */
    template: typeof template === 'string' ? template : template.name ?? 'custom',
    /** The drawing space's current size (fit.w × fit.h). */
    get w() {
      return W()
    },
    get h() {
      return H()
    },
    get scale() {
      return scale()
    },
    get minText() {
      return minText
    },
    /** The radius, panel, texture and focus mark the screens use: the theme's, or else the template's. */
    get look() {
      const own = tpl.look ?? {}
      const radius = t.radius ?? own.radius ?? 0
      const focus = t.focus ?? own.focus ?? 'bar'
      return { radius, panel: t.panel ?? own.panel ?? 'flat', texture: t.texture ?? own.texture ?? 'grain', focus: focus === 'bar' && radius > 0 ? 'soft' : focus }
    },
    /** The corner radius: the theme's, the template's, or `fallback` when neither says. */
    radius(fallback = 0) {
      return t.radius ?? tpl.look?.radius ?? fallback
    },
    /** Whether the screen is tall (a phone held upright): screens stack what wide ones put side by side. */
    tall,
    /** The safe area's insets: { top, right, bottom, left }. */
    safe,
    /** A canvas font: kind 'display' | 'body' | 'mono', a weight and a size in game px (scaled by Text size). */
    font(kind, weight, size) {
      return `${weight} ${px(size)}px ${family(kind)}, ${t.fallback}`
    },
    /** The font stack for kind 'display' | 'body' | 'mono', with no size: for text drawn at fixed sizes (the lobbies). */
    family(kind) {
      return `${family(kind)}, ${t.fallback}`
    },
    px,
    /** Left margin of the screens, inside the safe area. */
    margin() {
      const s = safe()
      return Math.max(tall() ? 40 : 96, s.left + (tall() ? 32 : 64))
    },
    glow,
    alpha: hexAlpha,
    mix,
    wrapText,
    /** `fg` if it reads on `bg` (4.5:1), else a light or dark ink that does (a theme's dark text on its dark ground). */
    readable,

    /** Lay the theme's texture (or `kind`) over a rect, the whole screen by default. */
    texture(ctx, r = { x: 0, y: 0, w: W(), h: H() }, kind = ui.look.texture) {
      const pattern = kind && kind !== 'none' ? texturePattern(ctx, kind) : null
      if (!pattern) return
      ctx.save()
      ctx.fillStyle = pattern
      ctx.fillRect(r.x, r.y, r.w, r.h)
      ctx.restore()
    },

    /**
     * A panel in the theme's style: 'flat' (the surface colour and a hairline), 'paper' (a card
     * with a soft shadow, paper texture and a frame inside its edge) or 'glass' (the ground, see-through).
     */
    panel(ctx, r, { radius = ui.look.radius, kind = ui.look.panel, shadow = true } = {}) {
      ctx.save()
      const path = () => {
        ctx.beginPath()
        ctx.roundRect(r.x, r.y, r.w, r.h, radius)
      }
      path()
      if (shadow) {
        ctx.shadowColor = 'rgba(0,0,0,0.45)'
        ctx.shadowBlur = kind === 'paper' ? 36 : 50
        ctx.shadowOffsetY = kind === 'paper' ? 12 : 0
      }
      ctx.fillStyle = kind === 'glass' ? hexAlpha(t.ground, 0.72) : t.surface
      ctx.fill()
      ctx.shadowColor = 'transparent'
      ctx.lineWidth = 1
      ctx.strokeStyle = kind === 'glass' ? hexAlpha(t.text, 0.16) : t.line
      ctx.stroke()
      if (kind === 'paper') {
        ctx.save()
        path()
        ctx.clip()
        ui.texture(ctx, r, 'paper')
        ctx.restore()
        const inset = 8
        ctx.beginPath()
        ctx.roundRect(r.x + inset, r.y + inset, r.w - inset * 2, r.h - inset * 2, Math.max(0, radius - inset / 2))
        ctx.strokeStyle = hexAlpha(t.accent, 0.4)
        ctx.stroke()
      }
      ctx.restore()
    },

    /**
     * Mark the focused (or, with strong: false, the chosen but unfocused) entry of a list in the
     * look's focus style: 'bar' a raised fill and a straight accent bar down the left; 'soft' a
     * rounded tint of the accent; 'ring' a raised fill and a ring in the text colour; 'line' a
     * straight accent line along the bottom. The rounded marks sit `inset` inside the rect; `fill`
     * is the colour under a bar or a ring.
     */
    focusMark(ctx, r, { strong = true, kind = ui.look.focus, radius = ui.look.radius, inset = 4, fill = strong ? t.raised : t.surface } = {}) {
      ctx.save()
      const inner = { x: r.x + inset, y: r.y + inset, w: r.w - inset * 2, h: r.h - inset * 2 }
      const round = Math.min(radius || 10, inner.h / 2)
      if (kind === 'soft' || kind === 'ring') {
        ctx.beginPath()
        ctx.roundRect(inner.x, inner.y, inner.w, inner.h, round)
        ctx.fillStyle = kind === 'soft' ? hexAlpha(t.accent, strong ? 0.18 : 0.08) : fill
        ctx.fill()
        if (kind === 'ring') {
          ctx.beginPath()
          ctx.roundRect(inner.x + 1.5, inner.y + 1.5, inner.w - 3, inner.h - 3, Math.max(0, round - 1.5))
          ctx.lineWidth = 3
          ctx.strokeStyle = strong ? t.text : t.lineStrong
          ctx.stroke()
        }
      } else if (kind === 'line') {
        ctx.fillStyle = strong ? t.accent : t.lineStrong
        ctx.fillRect(r.x + 20, r.y + r.h - 10, Math.max(0, r.w - 40), strong ? 3 : 2)
      } else {
        ctx.fillStyle = fill
        ctx.fillRect(r.x, r.y, r.w, r.h)
        ctx.fillStyle = strong ? t.accent : t.muted
        ctx.fillRect(r.x, r.y, strong ? 4 : 3, r.h)
      }
      ctx.restore()
    },

    /** Whether ui.name draws the theme's logo for `text`: only for the game's own name, never a pause title like 'Level 3'. */
    usesLogo(text) {
      return Boolean(t.logo) && text === name
    },

    /**
     * The game's name: its logo when the theme has one (and the text is the game's name), else the name as large as fits in maxW,
     * from `size` down to `min`. `top` is where it starts; returns { bottom, width }.
     */
    name(ctx, { text = name, x, top, maxW, size = 104, min = 48, weight = 700, align = 'left', spacing = -1.5, color = t.text, upper = false, maxH } = {}) {
      const logo = ui.usesLogo(text) ? t.logo : null
      if (logo) {
        const h = maxH ?? px(size) * 1.15
        if (typeof logo === 'function') {
          ctx.save()
          logo(ctx, { x: align === 'center' ? x - maxW / 2 : align === 'right' ? x - maxW : x, y: top, w: maxW, h })
          ctx.restore()
          return { bottom: top + h, width: maxW }
        }
        const iw = logo.naturalWidth || logo.width || 0
        const ih = logo.naturalHeight || logo.height || 0
        if (iw > 0 && ih > 0) {
          const k = Math.min(maxW / iw, h / ih)
          const dw = iw * k
          const dh = ih * k
          ctx.drawImage(logo, align === 'center' ? x - dw / 2 : align === 'right' ? x - dw : x, top, dw, dh)
          return { bottom: top + dh, width: dw }
        }
      }
      const words = upper ? String(text).toUpperCase() : String(text)
      ctx.save()
      if ('letterSpacing' in ctx) ctx.letterSpacing = `${spacing}px`
      let s = size
      ctx.font = ui.font('display', weight, s)
      while (s > min && ctx.measureText(words).width > maxW) {
        s -= 4
        ctx.font = ui.font('display', weight, s)
      }
      const width = ctx.measureText(words).width
      ctx.fillStyle = color
      ctx.textBaseline = 'alphabetic'
      ctx.textAlign = align
      const h = px(s) * 0.92
      ctx.fillText(words, x, top + h)
      ctx.restore()
      return { bottom: top + h, width }
    },

    /** The key art a title gets when the game gives none: a dotted field and soft glows in its colours. */
    defaultArt(ctx, r) {
      ctx.fillStyle = mix(t.ground, t.surface, 0.6)
      ctx.fillRect(r.x, r.y, r.w, r.h)
      ctx.fillStyle = hexAlpha(t.muted, 0.14)
      for (let y = r.y + 12; y < r.y + r.h; y += 24) for (let x = r.x + 12; x < r.x + r.w; x += 24) ctx.fillRect(x, y, 2, 2)
      glow(ctx, r.x + r.w * 0.75, r.y + r.h * 0.25, Math.max(r.w, r.h) * 0.45, t.accent, 0.3)
      glow(ctx, r.x + r.w * 0.45, r.y + r.h * 0.85, Math.max(r.w, r.h) * 0.5, t.info, 0.2)
    },
    /**
     * The button that does the focused thing, beside it: a filled circle for a controller, a keycap
     * for a keyboard, nothing for a mouse or touch (they click). Returns its width (0 when none).
     */
    glyph(ctx, button, x, y, { size = 28, filled = true, bg, fg } = {}) {
      if (!input || (input.mode !== 'gamepad' && input.mode !== 'keyboard')) return 0
      const label = String(input.label(button))
      // Its letter is text too: never under 15px (a TV), or minText (a phone); the chip grows to fit.
      const fs = Math.max(minText, 15, Math.round(px(size) * 0.55))
      const s = Math.max(px(size), Math.round(fs / 0.55))
      ctx.save()
      ctx.font = `600 ${fs}px "${t.mono}", ${t.fallback}`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      const w = input.mode === 'gamepad' && label.length <= 2 ? s : Math.max(s, ctx.measureText(label).width + s * 0.7)
      ctx.fillStyle = bg ?? (filled ? t.accent : t.line)
      ctx.beginPath()
      ctx.roundRect(x, y - s / 2, w, s, input.mode === 'gamepad' ? s / 2 : s * 0.22)
      ctx.fill()
      ctx.fillStyle = fg ?? (filled ? t.onAccent : t.text)
      ctx.fillText(label, x + w / 2, y + 1)
      ctx.restore()
      return w
    },

    /** A status line: a coloured dot, a bright first part and a quieter rest (in `color` and `quiet`, the theme's text and muted by default). */
    status(ctx, x, y, { tone = 'ok', text = '', detail = '' } = {}, { color = t.text, quiet = t.muted } = {}) {
      if (!text && !detail) return
      const dot = tone === 'ok' ? t.ok : tone === 'bad' ? t.bad : tone === 'info' ? t.info : t.muted
      ctx.save()
      ctx.fillStyle = dot
      ctx.globalAlpha = 0.18
      ctx.beginPath()
      ctx.arc(x + 5, y, 9, 0, Math.PI * 2)
      ctx.fill()
      ctx.globalAlpha = 1
      ctx.beginPath()
      ctx.arc(x + 5, y, 5, 0, Math.PI * 2)
      ctx.fill()
      ctx.textBaseline = 'middle'
      ctx.textAlign = 'left'
      ctx.font = ui.font('body', 500, 17)
      ctx.fillStyle = color
      ctx.fillText(text, x + 24, y)
      if (detail) {
        const w = ctx.measureText(text).width
        ctx.font = ui.font('body', 400, 17)
        ctx.fillStyle = quiet
        ctx.fillText(`${text ? ' · ' : ''}${detail}`, x + 24 + w, y)
      }
      ctx.restore()
    },

    /** The small capitals over a heading, with an accent square. */
    label(ctx, text, x, y, { color = t.muted, square = true } = {}) {
      ctx.save()
      ctx.font = ui.font('body', 600, 15)
      if ('letterSpacing' in ctx) ctx.letterSpacing = '3px'
      ctx.textBaseline = 'middle'
      ctx.textAlign = 'left'
      let dx = 0
      if (square) {
        ctx.fillStyle = t.accent
        ctx.fillRect(x, y - 4, 8, 8)
        dx = 18
      }
      ctx.fillStyle = color
      ctx.fillText(text.toUpperCase(), x + dx, y)
      ctx.restore()
    },

    /**
     * The on-screen pause button (two bars), for mouse and touch players. Drawing it tells the
     * launcher the game has its own, so the launcher's ≡ doesn't sit in the same corner.
     */
    pauseButton(ctx, r) {
      if (!ownPauseSaid && typeof globalThis.pushplay?.ownPauseButton === 'function') {
        ownPauseSaid = true
        globalThis.pushplay.ownPauseButton()
      }
      ctx.save()
      ctx.fillStyle = 'rgba(13,15,20,0.55)'
      ctx.beginPath()
      ctx.roundRect(r.x, r.y, r.w, r.h, 12)
      ctx.fill()
      ctx.strokeStyle = t.line
      ctx.lineWidth = 1
      ctx.stroke()
      ctx.fillStyle = t.text
      const bw = r.w * 0.12
      ctx.fillRect(r.x + r.w * 0.33 - bw / 2, r.y + r.h * 0.3, bw, r.h * 0.4)
      ctx.fillRect(r.x + r.w * 0.67 - bw / 2, r.y + r.h * 0.3, bw, r.h * 0.4)
      ctx.restore()
    },

    /** The title screen: `art(ctx, rect)` draws the game's key art, `status` is a line at the bottom. */
    title(ctx, opts = {}) {
      ;(tpl.title ?? CONSOLE.title)(ctx, withDefaults({ title: name, subtitle: tagline }, opts), ui)
    },
    /** The pause screen, over the game the caller has just drawn. `stats`: up to three { label, value, accent? }. */
    pause(ctx, opts = {}) {
      ;(tpl.pause ?? CONSOLE.pause)(ctx, withDefaults({ title: name, label: 'Paused', stats: [] }, opts), ui)
    },
    /** The results: a label, the score, a badge ('New best'), a line about the run, up to three stats and the menu. */
    results(ctx, opts = {}) {
      ;(tpl.results ?? CONSOLE.results)(ctx, withDefaults({ label: 'Results', score: 0, badge: '', line: '', stats: [] }, opts), ui)
    }
  }
  return ui
}

/** `opts` over `base`, where a value left undefined keeps the base's. */
function withDefaults(base, opts) {
  const out = { ...base }
  for (const [k, v] of Object.entries(opts ?? {})) if (v !== undefined) out[k] = v
  return out
}

/** What every screen of a template starts from: the theme and the screen's size, safe area and shape. */
function screen(ui) {
  return { t: ui.theme, w: ui.w, h: ui.h, s: ui.safe(), tall: ui.tall(), px: ui.px }
}

/**
 * The console template, PushPlay's own look: square rows marked by a straight accent bar down the
 * left, the game's key art on the right, a side panel to pause, the score large on the results.
 */
const CONSOLE = {
  name: 'console',
  look: { panel: 'flat', texture: 'grain', focus: 'bar' },
  /**
   * The title screen. `art(ctx, rect)` draws the game's key art into the right side (the top on
   * a tall screen); without it, soft glows in the theme's colours. `status` is a line at the bottom.
   */
  title(ctx, { menu, art, status, title, subtitle }, ui) {
    const { t, w, h, s, tall, px } = screen(ui)
    const m = ui.margin()
    ctx.save()
    ctx.fillStyle = t.ground
    ctx.fillRect(0, 0, w, h)
    const artRect = tall ? { x: 0, y: 0, w, h: h * 0.5 } : { x: w * 0.33, y: 0, w: w * 0.67, h }
    ctx.save()
    ctx.beginPath()
    ctx.rect(artRect.x, artRect.y, artRect.w, artRect.h)
    ctx.clip()
    if (art) art(ctx, artRect)
    else ui.defaultArt(ctx, artRect)
    ctx.restore()
    // Fade the art into the ground behind the words, and along the bottom edge.
    const scrim = tall ? ctx.createLinearGradient(0, h * 0.2, 0, h * 0.55) : ctx.createLinearGradient(w * 0.3, 0, w * 0.75, 0)
    scrim.addColorStop(0, t.ground)
    scrim.addColorStop(0.45, hexAlpha(t.ground, 0.55))
    scrim.addColorStop(1, hexAlpha(t.ground, 0))
    if (tall) {
      ctx.fillStyle = hexAlpha(t.ground, 0.25)
      ctx.fillRect(0, 0, w, h)
      const down = ctx.createLinearGradient(0, h * 0.3, 0, h * 0.55)
      down.addColorStop(0, hexAlpha(t.ground, 0))
      down.addColorStop(1, t.ground)
      ctx.fillStyle = down
      ctx.fillRect(0, h * 0.3, w, h * 0.25 + 1)
    } else {
      ctx.fillStyle = scrim
      ctx.fillRect(0, 0, w, h)
    }
    const floor = ctx.createLinearGradient(0, h * 0.72, 0, h)
    floor.addColorStop(0, hexAlpha(t.ground, 0))
    floor.addColorStop(1, t.ground)
    ctx.fillStyle = floor
    ctx.fillRect(0, h * 0.72, w, h * 0.28)
    ui.texture(ctx)

    // The name, as large as fits, and the tagline under it.
    const top = tall ? Math.max(s.top + 48, h * 0.18) : Math.max(s.top + 72, h * 0.1)
    const maxW = tall ? w - m * 2 : w * 0.5 - m
    let y = ui.name(ctx, { text: title, x: m, top, maxW }).bottom + 18
    if (subtitle) {
      ctx.font = ui.font('body', 400, 22)
      ctx.fillStyle = t.text2
      y = wrapText(ctx, subtitle, m, y + px(22), Math.min(maxW, 470), px(22) * 1.4)
    }
    // The menu sits under the tagline, and rises (never into the tagline) when its rows and the
    // place for the focused row's description would reach the status line or the screen's edge.
    const statusY = h - Math.max(s.bottom + 40, 48)
    const menuFloor = status ? statusY - px(17) - 24 : h - Math.max(s.bottom + 24, 32)
    const menuX = { x: m, width: tall ? w - m * 2 : Math.min(470, w * 0.42) }
    let menuY = Math.max(y + 40, tall ? h * 0.52 : h * 0.46)
    menu?.place({ ...menuX, y: menuY, look: null })
    if (menu?.height && menuY + menu.height > menuFloor) {
      menuY = Math.max(y + 24, menuFloor - menu.height)
      menu.place({ ...menuX, y: menuY })
    }
    menu?.draw(ctx, { ui })
    if (status) ui.status(ctx, m, statusY, status)
    ctx.restore()
  },

  /**
   * The pause panel, over the game the caller has just drawn: a side panel on a wide screen, a
   * sheet from the bottom on a tall one. `stats`: up to three { label, value, accent? }.
   */
  pause(ctx, { menu, title, label, stats, status }, ui) {
    const { t, w, h, s, tall, px } = screen(ui)
    ctx.save()
    ctx.fillStyle = hexAlpha(t.ground, 0.55)
    ctx.fillRect(0, 0, w, h)
    const panel = tall ? { x: 0, y: h * 0.32, w, h: h * 0.68 } : { x: 0, y: 0, w: Math.min(520, Math.max(420, w * 0.4)), h }
    ctx.shadowColor = 'rgba(0,0,0,0.6)'
    ctx.shadowBlur = 60
    ctx.fillStyle = t.surface
    ctx.fillRect(panel.x, panel.y, panel.w, panel.h)
    ctx.shadowBlur = 0
    ctx.fillStyle = t.line
    if (tall) ctx.fillRect(panel.x, panel.y, panel.w, 1)
    else ctx.fillRect(panel.x + panel.w - 1, 0, 1, h)
    const pad = tall ? ui.margin() : Math.max(64, s.left + 48)
    let y = panel.y + (tall ? 48 : Math.max(s.top + 72, 72))
    ui.label(ctx, label, pad, y, { color: t.accent, square: false })
    y += 14
    ctx.font = ui.font('display', 700, 60)
    ctx.fillStyle = t.text
    ctx.textBaseline = 'top'
    ctx.textAlign = 'left'
    ctx.fillText(title, pad, y, panel.w - pad * 2)
    y += px(60) + 24
    if (stats.length) {
      const sw = (panel.w - pad * 2) / stats.length
      const sh = px(28) + px(15) + 34
      ctx.fillStyle = t.line
      ctx.fillRect(pad, y, panel.w - pad * 2, 1)
      ctx.fillRect(pad, y + sh, panel.w - pad * 2, 1)
      stats.slice(0, 3).forEach((st, i) => {
        const x = pad + i * sw + (i ? 20 : 0)
        if (i) {
          ctx.fillStyle = t.line
          ctx.fillRect(pad + i * sw, y, 1, sh)
        }
        ctx.font = ui.font('body', 600, 15)
        if ('letterSpacing' in ctx) ctx.letterSpacing = '1px'
        ctx.fillStyle = t.muted
        ctx.fillText(String(st.label).toUpperCase(), x, y + 14)
        if ('letterSpacing' in ctx) ctx.letterSpacing = '0px'
        ctx.font = ui.font('mono', 600, 28)
        ctx.fillStyle = st.accent ? t.accent : t.text
        ctx.fillText(String(st.value), x, y + 18 + px(15))
      })
      y += sh
    }
    menu?.place({ x: panel.x, y: y + 28, width: panel.w, padX: pad, look: null })
    menu?.draw(ctx, { ui })
    if (status) ui.status(ctx, pad, panel.y + panel.h - Math.max(s.bottom + 40, 48), status)
    ctx.restore()
  },

  /**
   * The results: a label, the score as large as it goes, a badge ('New best'), one line about
   * the run, up to three stat tiles and the menu as a row of buttons. `aside(ctx, rect)` draws
   * something of the game's own on the right (a chart, the level map) on a wide screen.
   */
  results(ctx, { menu, label, score, badge, line, stats, aside }, ui) {
    const { t, w, h, s, tall, px } = screen(ui)
    const m = ui.margin()
    ctx.save()
    ctx.fillStyle = t.ground
    ctx.fillRect(0, 0, w, h)
    glow(ctx, w * 0.2, h * 0.3, Math.max(w, h) * 0.55, t.accent, 0.1)
    glow(ctx, w * 0.95, h, Math.max(w, h) * 0.5, t.info, 0.07)
    let y = Math.max(s.top + 72, tall ? 96 : 84)
    ui.label(ctx, label, m, y)
    y += 16
    ctx.textBaseline = 'top'
    ctx.textAlign = 'left'
    ctx.font = ui.font('display', 700, tall ? 120 : 150)
    ctx.fillStyle = t.text
    if ('letterSpacing' in ctx) ctx.letterSpacing = '-3px'
    const scoreText = String(score)
    ctx.fillText(scoreText, m, y)
    const sw = ctx.measureText(scoreText).width
    if ('letterSpacing' in ctx) ctx.letterSpacing = '0px'
    const scoreH = px(tall ? 120 : 150) * 0.9
    if (badge) {
      ctx.font = ui.font('body', 700, 16)
      if ('letterSpacing' in ctx) ctx.letterSpacing = '2px'
      const bw = ctx.measureText(badge.toUpperCase()).width + 28
      const bh = px(16) + 16
      const bx = tall && m + sw + 24 + bw > w - m ? m : m + sw + 24
      const by = bx === m ? y + scoreH + 12 : y + scoreH - bh - 6
      ctx.fillStyle = t.accent
      ctx.fillRect(bx, by, bw, bh)
      ctx.fillStyle = t.onAccent
      ctx.textBaseline = 'middle'
      ctx.fillText(badge.toUpperCase(), bx + 14, by + bh / 2 + 1)
      if ('letterSpacing' in ctx) ctx.letterSpacing = '0px'
      if (bx === m) y += bh + 12
    }
    y += scoreH + 22
    if (line) {
      ctx.font = ui.font('body', 400, 21)
      ctx.fillStyle = t.text2
      ctx.textBaseline = 'alphabetic'
      y = wrapText(ctx, line, m, y + px(21), Math.min(620, w - m * 2), px(21) * 1.4) - px(21) * 0.4
    }
    y += 36
    const tiles = stats.slice(0, 3)
    if (tiles.length) {
      const gap = 12
      const tw = (Math.min(620, w - m * 2) - gap * (tiles.length - 1)) / tiles.length
      const th = px(15) + px(38) + 46
      tiles.forEach((st, i) => {
        const x = m + i * (tw + gap)
        ctx.fillStyle = t.surface
        ctx.fillRect(x, y, tw, th)
        ctx.strokeStyle = t.line
        ctx.lineWidth = 1
        ctx.strokeRect(x + 0.5, y + 0.5, tw - 1, th - 1)
        ctx.textBaseline = 'top'
        ctx.font = ui.font('body', 600, 15)
        if ('letterSpacing' in ctx) ctx.letterSpacing = '1px'
        ctx.fillStyle = t.muted
        ctx.fillText(String(st.label).toUpperCase(), x + 22, y + 18, tw - 30)
        if ('letterSpacing' in ctx) ctx.letterSpacing = '0px'
        ctx.font = ui.font('mono', 600, 38)
        ctx.fillStyle = st.accent ? t.accent : t.text
        ctx.fillText(String(st.value), x + 22, y + 26 + px(15), tw - 30)
      })
      y += th + 40
    }
    menu?.place({ x: m, y, width: Math.min(620, w - m * 2), look: null })
    menu?.draw(ctx, { ui })
    if (aside && !tall) {
      const r = { x: w - Math.max(s.right + 64, 96) - 360, y: Math.max(s.top + 168, 168), w: 360, h: 340 }
      if (r.x > m + 640) {
        ctx.fillStyle = t.surface
        ctx.fillRect(r.x, r.y, r.w, r.h)
        ctx.strokeStyle = t.line
        ctx.strokeRect(r.x + 0.5, r.y + 0.5, r.w - 1, r.h - 1)
        ctx.save()
        aside(ctx, r)
        ctx.restore()
      }
    }
    ui.texture(ctx)
    ctx.restore()
  }
}

/** A soft round glow of `color` at `alpha`, fading to nothing at radius r. */
export function glow(ctx, x, y, r, color, alpha) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r)
  g.addColorStop(0, hexAlpha(color, alpha))
  g.addColorStop(1, hexAlpha(color, 0))
  ctx.fillStyle = g
  ctx.fillRect(x - r, y - r, r * 2, r * 2)
}

/** '#rrggbb' at an alpha, as rgba(). Other colour strings come back as they are. */
export function hexAlpha(hex, a) {
  const m = /^#([0-9a-f]{6})$/i.exec(hex)
  if (!m) return hex
  const n = parseInt(m[1], 16)
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`
}

function mix(a, b, k) {
  const pa = /^#([0-9a-f]{6})$/i.exec(a)
  const pb = /^#([0-9a-f]{6})$/i.exec(b)
  if (!pa || !pb) return a
  const na = parseInt(pa[1], 16)
  const nb = parseInt(pb[1], 16)
  const c = (s) => Math.round(((na >> s) & 255) * (1 - k) + ((nb >> s) & 255) * k)
  return `rgb(${c(16)},${c(8)},${c(0)})`
}

/** Fill `text` from (x, y) on, wrapping at maxW. Returns the baseline of the last line. */
export function wrapText(ctx, text, x, y, maxW, lineH) {
  const words = String(text).split(/\s+/)
  let lineText = ''
  for (const word of words) {
    const next = lineText ? `${lineText} ${word}` : word
    if (lineText && ctx.measureText(next).width > maxW) {
      ctx.fillText(lineText, x, y)
      lineText = word
      y += lineH
    } else lineText = next
  }
  if (lineText) ctx.fillText(lineText, x, y)
  return y
}
