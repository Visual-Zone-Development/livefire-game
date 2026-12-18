// Run tools/atrium-atlas.py to paint the static panel sheet in Chromium.
() => {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 2048
  const ctx = canvas.getContext('2d')
  const black = '#0c151f',
    steel = '#334456',
    ice = '#d8faff',
    amber = '#ffae38',
    white = '#e0e8eb'
  const rect = (x, y, w, h, c) => {
    ctx.fillStyle = c
    ctx.fillRect(x, y, w, h)
  }
  const grad = (x, y, w, h, ...colors) => {
    const g = ctx.createLinearGradient(0, y, 0, y + h)
    colors.forEach((v, i) => g.addColorStop(i / (colors.length - 1), v))
    rect(x, y, w, h, g)
  }
  const label = (str, x, y, size, c = white) => {
    ctx.font = '900 ' + size + 'px sans-serif'
    ctx.fillStyle = c
    ctx.fillText(str, x, y)
  }
  function poly(points, c) {
    ctx.beginPath()
    points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)))
    ctx.closePath()
    ctx.fillStyle = c
    ctx.fill()
  }
  function lamp(x, y, w, h, c = ice) {
    ctx.shadowColor = c
    ctx.shadowBlur = 20
    rect(x, y, w, h, c)
    ctx.shadowBlur = 0
  }
  function ticks(x, y, n) {
    for (let i = 0; i < n; i++, x += 19)
      poly(
        [
          [x, y],
          [x + 10, y],
          [x + 2, y + 14],
          [x - 8, y + 14],
        ],
        amber,
      )
  }
  function vent(x, y, n, w) {
    for (let i = 0; i < n; i++, y += 10) {
      rect(x, y, w, 7, black)
      rect(x, y + 7, w, 1, '#768592')
    }
  }
  rect(0, 0, 2048, 2048, black)
  // Fascia cassettes, four metres wide.
  for (let i = 0; i < 2; i++) {
    ctx.save()
    ctx.translate(0, 512 * i)
    grad(0, 0, 1536, 512, '#151c27', '#445667', '#121923')
    rect(0, 12, 1536, 34, black)
    lamp(70, 25, 1396, 6)
    for (let x = 0; x < 1536; x += 384) {
      grad(x + 4, 59, 376, 380, '#7e939f', '#b6c3ca', '#94a4ad', '#5d717e')
      rect(x + 4, 59, 376, 5, white)
      for (const dx of [16, 359]) for (const y of [78, 410]) rect(x + dx, y, 9, 9, '#405161')
      rect(x + 46, 393, 100, 4, '#4c5860')
      rect(x + 46, 401, 69, 4, '#4c5860')
      vent(x + 254, 375, 4, 72)
    }
    poly(
      [
        [0, 118],
        [255, 118],
        [316, 179],
        [1220, 179],
        [1281, 118],
        [1536, 118],
        [1536, 322],
        [0, 322],
      ],
      '#253446',
    )
    rect(0, 307, 1536, 15, amber)
    for (const x of [48, 1328]) vent(x, 156, 12, 160)
    rect(370, 120, 796, 184, black)
    if (i) {
      label('ATRIUM', 431, 261, 147)
      rect(1034, 155, 90, 112, amber)
      label('03', 1040, 235, 63, black)
    } else {
      for (let x = 408; x < 1130; x += 75) vent(x, 148, 13, 50)
    }
    for (let x = 10; x < 1536; x += 192) rect(x, 462, 173, 8, '#71889c')
    ctx.restore()
  }
  // Column cladding with a warm identification stripe.
  grad(1540, 0, 508, 1400, black, '#344b58', '#233442', black)
  grad(1574, 108, 440, 1168, '#364754', '#748999', '#475764', '#25323c')
  rect(1588, 132, 412, 8, '#a4b4b9')
  rect(1590, 162, 408, 124, black)
  vent(1610, 172, 10, 368)
  rect(1540, 340, 508, 230, '#cf7419')
  rect(1540, 340, 508, 165, amber)
  rect(1540, 576, 508, 12, amber)
  for (let i = 0; i < 8; i++) {
    const x = 1542 + (i % 2) * 248,
      y = 1410 + Math.floor(i / 2) * 124
    rect(x, y, 248, 124, amber)
    label('0' + (i + 1), x + 49, y + 104, 110, black)
  }
  rect(1650, 652, 288, 512, '#162532')
  rect(1664, 664, 260, 482, '#304452')
  rect(1754, 694, 80, 362, black)
  lamp(1783, 716, 22, 314)
  ticks(1690, 1100, 11)
  vent(1630, 1200, 6, 328)
  // Balcony behind the arena. Alternate illuminated observation bays and machinery.
  for (let i = 0; i < 2; i++) {
    ctx.save()
    ctx.translate(0, 1024 + i * 448)
    grad(0, 0, 1536, 448, '#101721', '#2c3f50', '#131e2c')
    for (let x = 0; x < 1536; x += 384) {
      rect(x + 8, 8, 368, 408, '#293b4c')
      grad(x + 20, 19, 344, 340, '#465968', '#202e41', '#141f2d')
      rect(x + 40, 72, 304, 200, black)
      if (!i) {
        grad(x + 48, 80, 288, 181, '#08101c', '#284456', '#4c7282', '#203744')
        lamp(x + 68, 94, 246, 6)
        for (let j = 0; j < 6; j++) rect(x + 60 + j * 45, 208 + (j % 3) * 8, 34, 61, '#162633')
        for (const j of [120, 256]) rect(x + j, 76, 9, 185, black)
      } else vent(x + 61, 86, 17, 260)
      rect(x + 39, 297, 306, 9, '#607887')
      ticks(x + 49, 322, 4)
    }
    lamp(4, 410, 1528, 5)
    ctx.restore()
  }
  const palette = [black, steel, ice, amber, '#687e8d', '#b3c3ca', '#537388', '#232e3c']
  palette.forEach((c, i) => rect(i * 256, 1920, 256, 128, c))

  return canvas.toDataURL('image/webp', 0.95)
}
