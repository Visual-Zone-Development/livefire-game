// The picture behind the home screens: a still of Atrium's ring, drawn from the game itself
// (tools/art/menu.json). It is one small file, so it's there with the menu, on every graphics
// setting, and no 3D map or model loads until the player goes on to a match (world.setMode).
//
//   const art = new HomeArt()          starts loading it
//   art.draw(ctx, W, H)                fills the window, keeping the ring in view
//   atHome(state)                      the title, and the pages opened from it

const PAGES = ['settings', 'controls', 'reticle', 'controller']
const BACKDROP = '#0a1019' // the picture's own dark, until it has loaded
// What stays in view when the window's shape cuts some of the picture off: the ring, whose
// far side reaches the picture's right edge.
const FOCUS = { x: 1, y: 0.55 }

/** Whether the screen showing is the title, or How to play or Settings opened from it. */
export function atHome({ screen, from, howToFrom }) {
  return screen === 'title' || (screen === 'howto' && howToFrom === 'title') || (PAGES.includes(screen) && from === 'title')
}

/** Where a picture goes to cover a w × h window: scaled up to fill it, the overflow cut around FOCUS. */
export function cover(picture, w, h) {
  const scale = Math.max(w / picture.width, h / picture.height)
  const pw = picture.width * scale, ph = picture.height * scale
  return { x: (w - pw) * FOCUS.x, y: (h - ph) * FOCUS.y, w: pw, h: ph }
}

export class HomeArt {
  constructor() {
    this.image = new Image()
    this.image.src = new URL('../../assets/textures/menu-atrium.webp', import.meta.url).href
  }

  draw(ctx, w, h) {
    ctx.fillStyle = BACKDROP
    ctx.fillRect(0, 0, w, h)
    if (!this.image.naturalWidth) return
    const at = cover(this.image, w, h)
    ctx.drawImage(this.image, at.x, at.y, at.w, at.h)
  }
}
