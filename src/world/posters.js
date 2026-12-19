import { CanvasTexture, SRGBColorSpace } from 'three'
import { projects } from '../simulation/prism.ts'

// Отдельный макет 2:1 на каждый адрес. Внутренние поля защищают край при фильтрации.
export const cell = 1024
export const inset = 12

export function posterAtlas() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = cell * 2
  const g = canvas.getContext('2d')
  projects.forEach((project, i) => {
    g.save()
    g.translate((i % 2) * cell, (Math.floor(i / 2) * cell) / 2)
    g.beginPath()
    g.rect(0, 0, cell, cell / 2)
    g.clip()
    g.translate(inset, inset / 2)
    paint[i](g, project.title)
    g.restore()
  })
  const map = new CanvasTexture(canvas)
  map.colorSpace = SRGBColorSpace
  map.anisotropy = 4
  return map
}

function layer(g, top, bottom = top) {
  const sky = g.createLinearGradient(0, 0, 0, 500)
  sky.addColorStop(0, top)
  sky.addColorStop(1, bottom)
  g.fillStyle = sky
  g.fillRect(-12, -6, 1024, 512)
}
function shape(g, color, d) {
  g.fillStyle = color
  g.fill(new Path2D(d))
}
function disk(g, color, x, y, r) {
  g.fillStyle = color
  g.beginPath()
  g.arc(x, y, r, 0, 2 * Math.PI)
  g.fill()
}
function label(g, text, x, y, size, color = '#fff', maxWidth = 900) {
  g.fillStyle = color
  g.font = 'bold ' + size + 'px Arial, sans-serif'
  const scale = Math.min(1, maxWidth / g.measureText(text).width)
  if (scale < 1) g.font = 'bold ' + Math.floor(size * scale) + 'px Arial, sans-serif'
  g.fillText(text, x, y)
}

const paint = [
  (g, title) => {
    layer(g, '#03429c', '#21cfeb')
    disk(g, '#ffde84', 792, 356, 158)
    shape(g, '#0084c1', 'M-16 331 Q200 290 460 338 T1040 314 V530 H-16')
    shape(g, '#0c57ac', 'M-16 377 Q380 450 1030 340 V530 H-16')
    shape(g, '#07368b', 'M-16 508 Q410 410 1030 419 V520 H-16')
    for (let i = 0; i < 4; i++)
      shape(g, '#79eff3', 'M-12 ' + (306 + i * 24) + 'l380 ' + (58 - i * 14) + 'h-130Z')
    shape(
      g,
      '#fff',
      'M121 339 L155 300 Q165 289 210 289 H247 L271 256 H603 L683 274 L732 313 L863 294 Q855 341 795 366 H159Z',
    )
    shape(g, '#052356', 'M151 325 L181 299 H628 Q678 299 704 317 L646 343 H198Z')
    shape(g, '#0e458a', 'M247 306 H601 L554 338 H287Z')
    for (let i = 0; i < 9; i++) shape(g, '#061e53', 'M' + (264 + i * 40) + ' 300l14 40h-4l-14 -40Z')
    shape(g, '#ffd748', 'M595 357L853 312L836 334Z')
    shape(g, '#98faff', 'M-30 372 Q440 366 833 351 Q770 390 413 391Z')
    shape(g, 'white', 'M882 381 Q750 392 296 399 Q790 401 882 381')
    label(g, title, 48, 160, 140)
  },
  (g, title) => {
    layer(g, '#ffdc48')
    const ink = '#102877'
    for (const [x, y, r, c] of [
      [884, 395, 179, '#fd6241'],
      [797, 144, 129, '#259eea'],
      [648, 388, 96, '#3bc48a'],
    ]) {
      disk(g, c, x, y, r)
      for (const dx of [-0.24, 0.24]) disk(g, ink, x + dx * r, y - 0.18 * r, 0.084 * r)
      g.beginPath()
      g.arc(x, y, 0.37 * r, 0.25, Math.PI - 0.25)
      g.strokeStyle = ink
      g.lineWidth = r * 0.07
      g.stroke()
    }
    const [city, transport, kids] = title.split(' ')
    label(g, city, 41, 155, 100, ink, 603)
    label(g, transport, 41, 257, 112, ink, 588)
    label(g, kids, 41, 385, 141, ink)
  },
  (g, title) => {
    layer(g, '#171a38')
    for (let i = 0; i < 18; i++) {
      g.strokeStyle = i % 4 === 0 ? '#9cfbe6' : '#6566fa'
      g.lineWidth = 9
      g.stroke(
        new Path2D(
          'M' +
            (520 + i * 32) +
            ' 540 C' +
            (510 + i * 29) +
            ' 224 ' +
            (920 + i * 12) +
            ' 222 ' +
            (704 + i * 22) +
            ' -30',
        ),
      )
    }
    title
      .split(' ')
      .forEach((t, i) => label(g, t, 44, 154 + 119 * i, 124, i === 2 ? '#9cfbe6' : '#fff', 585))
  },
  (g, title) => {
    layer(g, '#00342c', '#087450')
    for (let i = 0; i < 3; i++)
      shape(g, '#adf677', 'M' + (52 + i * 105) + ' 200 l98 -133 h74 l-98 133Z')
    for (let i = 0; i < 3; i++)
      shape(g, '#29a76a', 'M' + (590 + i * 146) + ' 515 l410 -550 h104 l-410 550Z')
    label(g, title, 42, 405, 159)
  },
  (g, title) => {
    layer(g, '#361473', '#7035d3')
    for (let i = 0; i < 57; i++) {
      const h = 12 + Math.abs(Math.cos(i * 0.69)) * (122 + 90 * Math.sin(i * 0.27))
      g.fillStyle = i % 7 < 3 ? '#ffc985' : '#f7869f'
      g.beginPath()
      g.roundRect(24 + i * 17, 322 - h / 2, 10, h, 6)
      g.fill()
    }
    label(g, title, 48, 159, 130)
  },
  (g, title) => {
    layer(g, '#063956')
    for (let i = 0; i < 3; i++) {
      g.beginPath()
      g.arc(705, 240, 240 + i * 78, 0, Math.PI * 2)
      g.strokeStyle = i === 0 ? '#70ede7' : '#136178'
      g.lineWidth = i === 0 ? 36 : 4
      g.stroke()
    }
    for (let i = 0; i < 10; i++) {
      const a = (i * Math.PI) / 6
      if (Math.abs(Math.cos(a)) > 0.79) continue
      disk(g, 'white', 705 + 240 * Math.cos(a), 240 + 240 * Math.sin(a), 24)
    }
    shape(g, '#063956', 'M0 139H945V348H0')
    label(g, title, 45, 300, 150)
  },
  (g, title) => {
    layer(g, '#ddf8a6')
    for (let i = 0; i < 16; i++) {
      g.save()
      g.translate(784, 245)
      g.rotate((i * Math.PI) / 8)
      shape(g, i % 2 ? '#198747' : '#39bc60', 'M100 0 Q148 -80 261 0 Q246 89 100 0')
      g.restore()
    }
    title.split(' ').forEach((t, i) => label(g, t, 42, 227 + 124 * i, 132, '#043b32', 459))
  },
  (g, title) => {
    layer(g, '#ee454a', '#9d164f')
    for (const [x, y, r] of [
      [778, 260, 259],
      [575, 95, 67],
      [518, 371, 106],
      [965, 49, 56],
    ]) {
      g.save()
      g.translate(x, y)
      g.rotate(0.25)
      g.scale(r, r)
      shape(g, '#ffdb73', 'M0 -1 Q.1 -.1 1 0 Q.1 .1 0 1 Q-.1 .1 -1 0 Q-.1 -.1 0 -1')
      g.restore()
    }
    label(g, title.split(' ')[0], 40, 225, 122, '#fff', 451)
    label(g, title.slice(title.indexOf(' ') + 1), 40, 346, 107, '#fff', 382)
  },
]
