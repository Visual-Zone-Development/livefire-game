// The kit uses these rectangles for pointer input as well as drawing.
// Reserve space for headings without introducing selectable separator rows.
export const setupLook = {
  rect(i, { x, y, width, items }) {
    const step = items.length > 8 ? 45 : 51
    const top = i === 0 ? 0 : 102 + (i - 1) * step + (i >= 5 ? 38 : 0)
    return { x: x - width / 2, y: y + top, w: width, h: i === 0 ? 62 : step - 2 }
  }
}
export const settingsLook = {
  rect(i, { x, y, width, items }) {
    const step = items?.length > 8 ? 48 : 54 // nine rows still end above the footer
    return { x: x - width / 2, y: y + i * step + (i >= 3 ? 44 : 0) + (i >= 6 ? 12 : 0), w: width, h: step - 2 }
  }
}

export function sliderRect(r) {
  return { x: r.x + r.w - 322, y: r.y + r.h / 2, w: 222 }
}

// Capture the original track until release, even if the pointer crosses another row.
const dragging = new WeakMap()
export function updateOptions(menu, input, dt) {
  const p = input.pointer
  if (!p?.active || p.pressed || (!p.down && !p.released)) dragging.delete(menu)
  if (p?.active && p.pressed) {
    for (const [i, item] of menu.items.entries()) {
      if (item.type !== 'range' || item.disabled) continue
      const bar = sliderRect(menu.rect(i))
      if (Math.abs(p.y - bar.y) > 19 || p.x < bar.x - 6 || p.x > bar.x + bar.w + 6) continue
      menu.select(item.id)
      dragging.set(menu, { item, bar })
      break
    }
  }
  const drag = dragging.get(menu)
  if (!drag) return menu.update(input, dt)
  const { item, bar } = drag
  const t = Math.max(0, Math.min(1, (p.x - bar.x) / bar.w))
  const value = +(item.min + item.step * Math.round((t * (item.max - item.min)) / item.step)).toFixed(6)
  if (item.value !== value) {
    item.value = value
    item.onChange?.(value)
  }
  if (p.released) dragging.delete(menu)
  return null
}
