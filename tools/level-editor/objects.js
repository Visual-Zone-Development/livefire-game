// Objects: things placed freely on a plane (props, enemies, physics pieces, wave spawns), as
// rectangles and markers. The core already does everything they need; this shape only orders
// them so smaller pieces stay clickable on top of bigger ones.
window.LE_SHAPES = window.LE_SHAPES || {}
window.LE_SHAPES.objects = () => ({
  order: (a, b) => ((b.x1 - b.x0) * (b.y1 - b.y0) || 0) - ((a.x1 - a.x0) * (a.y1 - a.y0) || 0),
})
