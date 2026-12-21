import * as T from 'three'
import { batches } from './batches.js'
import { cyclePoint, cycleStation, cycleLength } from './cycle.ts'
import { random } from './surfaces.js'
import { bikeSymbol, cycleSurface } from './cycleSurface.js'
import { labels, texture } from './parking.js'

const trim = '#243c42',
  green = '#8bc846',
  steel = '#7b8786',
  wood = '#b27a4d'
const quarter = Math.PI / 2
function signs(g) {
  function text(label, x, y, w, size, color = 'white') {
    g.font = 'bold ' + size + 'px Arial'
    g.fillStyle = color
    g.fillText(label, x, y, w)
  }
  g.fillStyle = trim
  g.fillRect(0, 0, 1024, 512)
  bikeSymbol(g, 89, 80, 130, 81, '#b4ed64')
  text('ЦОДД', 184, 109, 270, 91, '#b4ed64')
  g.fillStyle = '#87c559'
  g.fillRect(483, 26, 4, 103)
  text('Велопатруль', 525, 104, 475, 76)
  for (const [i, name] of ['Велокольцо', 'ЦОДД', 'Станция', 'ЦОДД'].entries()) {
    const x = (i % 2) * 512,
      y = 160 + Math.floor(i / 2) * 176
    g.save()
    g.translate(x, y)
    g.fillStyle = i === 2 ? '#135994' : '#155546'
    g.fillRect(0, 0, 512, 176)
    g.lineWidth = 4
    g.strokeStyle = 'white'
    g.beginPath()
    g.roundRect(10, 10, 492, 156, 15)
    g.stroke()
    text(name, 29, 79, 340, 65)
    const detail = ['400 м', '200 м', '50 м', '100 м'][i]
    text(detail, 31, 141, 200, 50, '#c7ee9b')
    bikeSymbol(g, 294, 125, 85, 47, 'white')
    g.fillStyle = 'white'
    g.fill(new Path2D('M430 39 L474 89 H441 V137 H419 V89 H386 Z'))
    g.restore()
  }
}
function depot(b, windows, panel) {
  const { box, roof, lit, lamp, pole } = b
  // Тыльная сторона существующих боксов и диспетчерской.
  for (const d of [-1, 1]) {
    const z = d * 7
    box(70.68, 0.24, z, 0.24, 0.48, 14, steel)
    box(70.69, 5.87, z, 0.26, 0.72, 14, trim)
    lit(70.85, 5.5, z, 0.12, 0.1, 14, green, [0.48, 2.4, 0.15])
    for (let i = 0; i < 14; i++) box(70.68, 2.96, d * (i + 0.48), 0.17, 4.96, 0.046, steel)
    for (const level of d === 1 ? [1.65, 4.1] : [4.1]) {
      const mid = d * 9.38
      box(70.74, level, mid, 0.33, 1.81, 8.28, trim)
      box(70.91, level - 0.92, mid, 0.37, 0.09, 8.36, '#dddcd5')
      for (let j = 0; j < 7; j++) {
        const at = mid + (j - 3) * 1.16
        windows.lit(
          70.93,
          level,
          at,
          0.075,
          1.64,
          1.09,
          j % 2 ? '#415660' : '#394d59',
          j % 3 ? [1.82, 1.28, 0.75] : [0.16, 0.19, 0.25],
        )
        box(70.98, level + 0.42, at, 0.1, 0.049, 1.14, trim)
      }
    }
    for (let i = 0; i < 4; i++) {
      const dz = d * (3.46 + 0.33 * i)
      box(70.83, 1.64, dz, 0.37, 3.18, 0.19, wood)
    }
    // Деревянные скамьи и стойки для парковки.
    for (const z of [-11, 9.8]) {
      box(71.78, 0.23, z + d * 0.88, 0.54, 0.46, 0.085, trim)
      for (let i = 0; i < 2; i++) {
        box(71.8 + d * (0.065 + i * 0.13), 0.49, z, 0.119, 0.076, 2.26, wood)
      }
    }
    for (const z of [-7, -8, -9]) {
      pole(71.98 + d * 0.43, 0.42, z, 0.042, 0.84, 0.042, steel)
      if (d === 1) box(71.98, 0.84, z, 0.92, 0.07, 0.07, steel)
    }
    box(71.72, 0.28, d * 13.23, 1.4, 0.56, 1.66, trim)
    box(71.72, 0.59, d * 13.23, 1.31, 0.1, 1.57, green)
  }
  box(70.81, 1.63, 0, 0.33, 3.24, 6.6, trim)
  for (let i = 0; i < 6; i++) {
    const z = (i - 2.5) * 1.08
    windows.lit(
      71,
      1.59,
      z,
      0.06,
      2.93,
      1.02,
      i === 2 || i === 3 ? '#3f5964' : '#58707b',
      i % 3 ? [0.83, 1.21, 1.32] : [1.24, 0.92, 0.61],
    )
    box(71.045, 1.12, z, 0.035, 0.077, 1.01, green)
    box(71.046, 2.64, z, 0.086, 0.07, 1.04, trim)
  }
  for (let j = 0; j < 14; j++) {
    box(70.48, 6.81, 3.8 + j * 0.745, 0.35, 1.08, 0.18, steel)
  }
  for (const d of [-1, 1]) box(71.11, 1.27, d * 0.15, 0.1, 0.63, 0.055, steel)
  roof(71.72, 3.26, 0, 2.28, 0.21, 9.95, trim)
  lit(72.87, 3.27, 0, 0.07, 0.125, 9.96, green, [0.57, 2.6, 0.24])
  for (const z of [-3.6, 0, 3.6]) lamp(72.36, 3.14, z, 0.32, 0.052, 1.08, '#fff6d8')
  box(70.84, 4.38, 0, 0.41, 1.68, 9.96, trim)
  panel(71.06, 4.38, 0, 9.82, 1.53, quarter, 0, 0, 1024, 160)
}

function site(distance, offset = 0) {
  const p = cyclePoint(distance)
  return {
    x: p.x - p.dz * offset,
    z: cycleStation.s - p.s + p.dx * offset,
    yaw: Math.atan2(-p.dx, -p.dz),
  }
}
function fixtures(b, panel) {
  const { box, pole, lamp } = b
  for (const [d, type] of [
    [13, 0],
    [cycleLength - 200, 1],
    [cycleLength - 100, 3],
    [cycleLength - 50, 2],
  ]) {
    const { x, z, yaw } = site(d, 3.35)
    pole(x, 1.26, z, 0.062, 2.52, 0.062, steel)
    box(x, 2.31, z, 1.96, 0.705, 0.092, trim, yaw)
    panel(
      x + 0.053 * Math.sin(yaw),
      2.31,
      z + 0.053 * Math.cos(yaw),
      1.92,
      0.66,
      yaw,
      (type % 2) * 512,
      160 + Math.floor(type / 2) * 176,
      512,
      176,
    )
  }
  // Вертикальные опоры с коротким консольным светильником.
  for (let i = 0; i < 24; i++) {
    const d = ((i + 0.5) * cycleLength) / 24
    const { x, z, yaw } = site(d, 2.85)
    pole(x, 2.31, z, 0.088, 4.62, 0.088, trim)
    pole(x, 0.42, z, 0.127, 0.84, 0.127, steel)
    pole(x, 0.88, z, 0.095, 0.075, 0.095, green)
    const head = site(d, 2.06)
    box(head.x, 4.6, head.z, 1.77, 0.122, 0.24, trim, yaw)
    const bulb = site(d, 1.6)
    lamp(bulb.x, 4.523, bulb.z, 0.73, 0.041, 0.201, '#fff9e2', yaw)
  }
  for (const side of [-1, 1]) {
    for (let i = 0; i <= 26; i++) {
      const z = side * (15 + 2 * i)
      box(70, 0.61, z, 0.113, 1.22, 0.113, trim)
      if (!i) continue
      for (const y of [0.23, 0.96, 1.13]) box(70, y, z - side, 0.065, 0.066, 1.97, trim)
      for (let j = 0; j < 7; j++)
        box(70, 0.59, z - side * (0.25 + j * 0.25), 0.042, 0.7, 0.038, steel)
    }
  }
}

// Два места отдыха с деревянными рейками, подсвеченным карнизом и лавками.
const rest = [
  [119, -87.5],
  [131, 65],
]
function shelters({ box, roof, lamp, lit }) {
  for (const [x, z] of rest) {
    const side = Math.sign(z)
    box(x, 0.03, z, 10.5, 0.1, 4.85, '#aca99f')
    for (const dir of [-1, 1]) {
      const mid = x + dir * 2.08
      for (const depth of [-1.52, 1.52]) box(x + dir * 4.22, 1.65, z + depth, 0.17, 3.2, 0.17, trim)
      for (const dx of [-1.06, 1.06]) box(mid + dx, 0.28, z, 0.12, 0.43, 0.63, trim)
      for (let j = 0; j < 5; j++)
        box(mid, 0.52, z + side * (j - 2) * 0.14, 3.22, 0.085, 0.124, wood)
      for (let j = 0; j < 3; j++)
        box(mid, 0.71 + j * 0.14, z + side * 0.36, 3.22, 0.124, 0.08, wood)
      lamp(mid, 3.06, z - side * 1.6, 1.5, 0.06, 0.22, '#fff5cf')
    }
    for (let j = -13; j <= 13; j++) {
      box(x + j * 0.31, 1.64, z + side * 1.52, 0.15, 3.2, 0.1, wood)
      box(x + j * 0.31, 3.34, z, 0.15, 0.13, 4.21, wood)
    }
    roof(x, 3.18, z, 9.3, 0.19, 4.16, trim)
    lit(x, 3.16, z - side * 2.094, 9.3, 0.094, 0.05, green, [0.7, 2.4, 0.1])
  }
}

function planting(b, m, meadow) {
  const r = random(31922)
  const rows = Array.from({ length: 410 }, (_, i) => site((cycleLength * i) / 410))
  const clearance = (x, z) => {
    let min = Infinity
    for (const p of rows) min = Math.min(min, (x - p.x) ** 2 + (z - p.z) ** 2)
    return Math.sqrt(min)
  }
  function tree(x, z, h, w, color, raise = 0) {
    if (rest.some(([a, c]) => Math.abs(x - a) < 5.5 + w * 0.45 && Math.abs(z - c) < 2.7 + w * 0.45))
      return
    const mat = m.trees[Math.floor(r() * 3)]
    const spin = r() * quarter
    for (const yaw of [spin, spin + quarter])
      b.face(mat, x, h * (h < 4 ? 0.35 : 0.49) - 0.05 + raise, z, w, h, yaw, color)
  }
  for (let i = 0; i < 560; i++) {
    const x = 73 + 135 * r(),
      z = -100 + 190 * r()
    const gap = clearance(x, z)
    const h = 7 + r() * 11,
      w = h * (0.66 + 0.23 * r())
    if (gap < w * 0.5 + 3 || (x < 88 && Math.abs(z) < 21)) continue
    if (gap > 16 && x < 156 && z > -66 && z < 48 && r() < 0.73) continue
    tree(x, z, h, w, r() < 0.33 ? '#d9dfaa' : '#b8cec1')
  }
  for (let i = 0; i < 150; i++) {
    const distance = r() * cycleLength
    if (Math.min(distance, cycleLength - distance) < 17) continue
    const side = r() < 0.5 ? 1 : -1
    const length = 3 + Math.floor(6 * r())
    for (let j = 0; j < length; j++) {
      const h = 0.68 + r() * 2.9
      const { x, z } = site(distance + j * 0.9, side * (3.8 + r() * 4 + h * 0.38))
      if (x < 71 || clearance(x, z) < h * 0.6 + 2.7) continue
      tree(x, z, h, 1.12 * h, r() < 0.36 ? '#feeaa2' : '#c3d6af')
    }
  }
  // Невысокие полосы многолетников чередуются с открытыми газонами.
  const scatter = random(152)
  for (const [start, count, side] of [
    [17, 32, 1],
    [50, 19, -1],
    [78, 43, 1],
    [130, 16, -1],
    [161, 43, -1],
    [208, 38, 1],
    [262, 24, -1],
    [289, 31, 1],
    [327, 18, -1],
    [369, 16, 1],
  ]) {
    const tint = r() < 0.5 ? '#fff1cc' : '#f7defb'
    for (let j = 0; j < count * 2; j++) {
      const d = start + j * 0.5
      const { x, z, yaw } = site(d, side * (3.25 + r() * 1.34))
      const h = (0.34 + r() * 0.4) * (0.85 + 0.15 * Math.cos(0.69 * j))
      // Смещённые куртины разной ширины. Не ставим их на общую ось.
      for (const sign of [-1, 1]) {
        const height = h * (0.77 + 0.34 * scatter())
        const angle = yaw + quarter + sign * (0.22 + 0.83 * scatter())
        const dx = 0.38 * scatter() - 0.19,
          dz = 0.38 * scatter() - 0.19
        b.face(meadow, x + dx, height * 0.42, z + dz, 0.63 + scatter() * 0.36, height, angle, tint)
      }
    }
  }
  for (const d of [-1, 1]) tree(71.72, d * 13.23, 3.8, 2.7, '#eff3c1', 0.58)
}

function grasses(g, w, h) {
  const r = random(73)
  // В текстуре оставляем просветы вплоть до корней. У разных пучков
  // своя высота, наклон, глубина посадки и число цветков.
  for (let i = 0; i < 21; i++) {
    const x = (0.09 + 0.82 * r()) * w
    const base = h * (0.88 + 0.12 * r())
    const size = h * (0.32 + r() * 0.54) * Math.sin((Math.PI * x) / w)
    for (let j = 0; j < 10; j++) {
      const flower = j < 2 && r() < 0.78
      const root = x + 9 * (r() - 0.5)
      const tip = root + (r() - 0.5) * (flower ? 24 : 57)
      const top = base - size * (flower ? 0.84 + 0.16 * r() : 0.31 + 0.46 * r())
      const bend = root + (tip - root) * 0.2
      g.fillStyle = ['#556b37', '#86974a', '#6d8039', '#455e2b', '#a1b559'][Math.floor(r() * 5)]
      g.beginPath()
      g.moveTo(root - 1.1, base)
      g.quadraticCurveTo(bend - 2.6, top * 0.62 + base * 0.38, tip, top)
      g.quadraticCurveTo(bend + 2.6, top * 0.62 + base * 0.38, root + 1.1, base)
      g.fill()
      if (!flower) continue
      g.fillStyle = ['#fff7e2', '#f6be43', '#fffaff', '#e9af64'][Math.floor(r() * 4)]
      for (let k = 0; k < 5; k++) {
        const a = k * Math.PI * 0.4
        g.beginPath()
        g.ellipse(tip + 3 * Math.cos(a), top + 2 * Math.sin(a), 3, 2, a, 0, Math.PI * 2)
        g.fill()
      }
      g.fillStyle = '#be7925'
      g.fillRect(tip - 1, top - 1, 3, 3)
    }
  }
  // Разреженные основания переходят в цвет газона ещё до пересечения
  // с землёй. Это часть атласа, без дополнительного прохода в кадре.
  g.globalCompositeOperation = 'source-atop'
  const fade = g.createLinearGradient(0, 0.57 * h, 0, 0.94 * h)
  fade.addColorStop(0, '#8eaa7900')
  fade.addColorStop(1, '#93a87bea')
  g.fillStyle = fade
  g.fillRect(0, 0, w, h)
  g.globalCompositeOperation = 'destination-out'
  for (let i = 0; i < 2200; i++) {
    const y = h * (0.73 + r() * 0.27)
    g.fillStyle = 'rgba(0,0,0,' + (y / h - 0.73) * 3.65 + ')'
    g.fillRect(r() * w, y, 1 + r() * 3, 1 + r() * 5)
  }
}
export function cyclePark(service, m, maps, light, baked, owned) {
  const group = new T.Group()
  group.name = 'Велопарк ЦОДД'
  const atlas = texture(1024, 512, signs)
  const b = batches(group, m)
  const { panel, finish } = labels(group, atlas, 'Велонавигация')
  // Стекло использует тот же куб окружения, без отдельной съёмки.
  const glass = new T.MeshStandardMaterial({ roughness: 0.18, metalness: 0.39 })
  const windows = batches(group, { ...m, solid: glass })
  depot(b, windows, panel)
  windows.end()
  fixtures(b, panel)
  shelters(b)
  const meadow = texture(384, 192, grasses)
  meadow.side = T.DoubleSide
  meadow.alphaTest = 0.32
  planting(b, m, meadow)
  b.end()
  finish()
  const shade = cycleSurface(group, m, maps, light, baked, owned)
  const white = new T.Color()
  service.add(group)
  return {
    group,
    meadow,
    shade,
    illuminate(dusk) {
      meadow.color.set('#546586').lerp(white, 1 - dusk)
      atlas.color.set('#d5e7ee').lerp(white, 1 - dusk)
    },
  }
}
