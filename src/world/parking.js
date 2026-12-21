import * as T from 'three'
import { batches } from './batches.js'

// The six depots share the paving overlay and one small type atlas.
// Local +Z is the entrance. The vehicle stays in the central 8 m aisle.
const shared = new WeakMap()
const white = '#e0e3de',
  metal = '#727d81',
  trim = '#313e45',
  lime = '#7bb938',
  amber = '#f1b537'
const left = -Math.PI / 2

export function texture(w, h, paint) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  paint(c.getContext('2d'), w, h)
  const map = new T.CanvasTexture(c)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 8
  const mat = new T.MeshBasicMaterial({ map })
  mat.addEventListener('dispose', () => map.dispose())
  return mat
}

function paintFloor(g, w, h) {
  g.scale(w / 27, h / 46)
  g.translate(13, 23)
  const ink = '#e1e2d9d4',
    gold = '#ecb332e8'
  function rect(x, z, a, b, c = ink) {
    g.fillStyle = c
    g.fillRect(x - a / 2, z - b / 2, a, b)
  }
  function shade(x, z, a, b, alpha) {
    g.save()
    g.translate(x, z)
    g.scale(a, b)
    const grad = g.createRadialGradient(0, 0, 0, 0, 0, 1)
    grad.addColorStop(0, 'rgba(14,20,23,' + alpha + ')')
    grad.addColorStop(1, '#0e141700')
    rect(0, 0, 2, 2, grad)
    g.restore()
  }
  // Standing bays with a common rear line, tyre shadows and worn approaches.
  rect(-10.2, 0, 0.115, 28.93)
  for (let i = 0; i < 10; i++) {
    const z = -14.4 + i * 3.2
    rect(-7.45, z, 5.6, 0.12)
    rect(-4.65, z, 0.12, i === 0 || i === 9 ? 0.14 : 0.6)
    if (i === 9) break
    for (const j of [-1, 1]) shade(-6.56, z + 1.6 + j * 0.85, 3.8, 0.46, 0.15)
    rect(-9.45, z + 1.63, 0.37, 1.98, '#181f2396')
    shade(-9.46, z + 1.6, 0.72, 1.46, 0.48)
  }
  const gutter = g.createLinearGradient(-10.68, 0, -9.86, 0)
  gutter.addColorStop(0, '#1d2027a4')
  gutter.addColorStop(1, '#181c2400')
  rect(-10.27, 0, 0.82, 32, gutter)
  for (const s of [-1, 1]) {
    // Four corners mark the through bay without a transverse stop line.
    for (const t of [-1, 1]) {
      rect(2.06 * s, 4.52 * t, 0.12, 1.42)
      rect(1.69 * s, 5.17 * t, 0.62, 0.12)
    }
    for (let i = 0; i < 3; i++) rect(3.53 * s, 9.1 + i * 3.15, 0.12, 1.5)
    for (let i = 0; i < 3; i++) rect(3.53 * s, -(9.1 + i * 3.15), 0.12, 1.5)
    for (let z = 8; z <= 22; z += 2.2) {
      shade(s * 0.88, z, 0.43, 2.1, 0.1)
      shade(s * 0.88, -z, 0.43, 2.1, 0.1)
    }
    const p = s * 18.7
    g.fillStyle = ink
    g.beginPath()
    for (const [x, z] of [
      [-0.17, 1.9],
      [0.17, 1.9],
      [0.17, -0.28],
      [0.77, -0.28],
      [0, -2.16],
      [-0.77, -0.28],
      [-0.17, -0.28],
    ])
      g.lineTo(x, z + p)
    g.closePath()
    g.fill()
    // Short, hatched no-parking area beyond each service apron.
    rect(9.53, s * 14.15, 8.52, 0.11, gold)
    rect(5.34, s * 14.71, 0.12, 1.1, gold)
    for (let i = 0; i < 8; i++) {
      g.save()
      g.translate(6.14 + i, s * 14.77)
      g.rotate(s * 0.57)
      rect(0, 0, 0.16, 1.29, gold)
      g.restore()
    }
    rect(-8.98, 15.28 * s, 7.56, 0.18, '#181b2288')
    rect(9.76, 15.28 * s, 8.45, 0.18, '#181b2288')
    for (const x of [-10.5, 10.6]) shade(x, s * 18, 5, 4, 0.37)
  }
  // Leave the garage forecourt clear for manoeuvring.
  for (let i = -6; i <= 6; i++) rect(5.34, i * 2.08, 0.12, 1.23, gold)
  shade(14, 0, 5.2, 23, 0.42)
  for (let i = 0; i < 4; i++) shade(-11.45, -13.1 + i * 8.6, 4.3, 4, 0.28)
}

function paintSigns(g) {
  function label(text, x, y, w, font, size, color) {
    g.fillStyle = color
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.font = font + ' ' + size + 'px Arial'
    g.fillText(text, x, y, w)
  }
  g.fillStyle = '#21333c'
  g.fillRect(0, 0, 1024, 512)
  label('ЦОДД', 137, 66, 235, '900', 83, '#aced5d')
  g.fillStyle = '#7cb643'
  g.fillRect(279, 22, 4, 82)
  label('Дорожный патруль', 644, 64, 672, 'bold', 76, 'white')
  for (let i = 0; i < 6; i++) label('0' + (i + 1), 64 + 128 * i, 198, 103, 'bold', 91, 'white')
  label('ВХОД', 895, 198, 199, 'bold', 63, '#d3ee9e')
  for (const i of [0, 1]) {
    g.save()
    g.translate(i * 512, 272)
    g.fillStyle = i ? '#155293' : '#196243'
    g.fillRect(0, 0, 512, 180)
    g.lineWidth = 5
    g.strokeStyle = 'white'
    g.beginPath()
    g.roundRect(11, 11, 490, 158, 13)
    g.stroke()
    label(i ? 'СЕРВИС' : 'МКАД', 195, 92, 327, 'bold', 91, 'white')
    g.translate(425, 90)
    if (i) g.rotate(Math.PI / 2)
    g.lineWidth = 14
    g.beginPath()
    g.moveTo(0, 53)
    g.lineTo(0, -50)
    g.moveTo(-39, -9)
    g.lineTo(0, -50)
    g.lineTo(39, -9)
    g.stroke()
    g.restore()
  }
  label('ЦОДД', 144, 482, 236, '900', 58, '#b1eb69')
  label('ДИСПЕТЧЕРСКАЯ', 639, 482, 608, 'bold', 47, 'white')
}

// Pack only the printed faces. Steel, concrete and glazing use the road's instances.
export function labels(parent, material, name = 'Depot_Signs') {
  const positions = [],
    indices = [],
    uv = []
  function panel(x, y, z, w, h, angle, u, v, a, b) {
    const base = positions.length / 3,
      dx = (Math.cos(angle) * w) / 2,
      dz = (-Math.sin(angle) * w) / 2
    for (const [i, j] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ]) {
      positions.push(x + i * dx, y + (j * h) / 2, z + i * dz)
      uv.push((u + (i > 0 ? a - 1 : 1)) / 1024, 1 - (v + (j > 0 ? 1 : b - 1)) / 512)
    }
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3)
  }
  function finish() {
    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
    geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
    geo.setIndex(indices)
    const mesh = new T.Mesh(geo, material)
    mesh.name = name
    parent.add(mesh)
  }
  return { panel, finish }
}

export function inspectionLights({ box, flood }) {
  // Встречные пары на существующих опорах и над воротами. Локальная
  // ось +X корпуса указывает в центр его пятна на асфальте.
  function projector(wall, s) {
    const mount = wall ? 14.52 : -11
    const x = wall ? 13 : -10.15
    const y = wall ? 5.93 : 5.6
    const z = s * 8.34
    // Рисующий свет со стороны фасада спереди, более холодный
    // контровой по диагонали. Две оставшиеся панели заполняют тени.
    const power = wall ? (s < 0 ? 2.25 : 1.36) : s > 0 ? 1.58 : 0.88
    const beam = { x: 0, z: s * 2.85, power }
    const angle = Math.atan2(z - beam.z, beam.x - x)
    const tilt = Math.atan2(-y, Math.hypot(beam.x - x, beam.z - z))
    const dx = Math.cos(tilt) * Math.cos(angle)
    const dy = Math.sin(tilt)
    const dz = -Math.cos(tilt) * Math.sin(angle)
    box((mount + x) / 2, y, z, Math.abs(mount - x), 0.095, 0.13, metal)
    box(x, y, z, 0.23, 0.45, 1.26, trim, angle, tilt)
    flood(x + 0.12 * dx, y + 0.12 * dy, z + 0.12 * dz, angle, tilt, beam)
    for (const sign of [-1, 1]) {
      const gap = 0.2 * sign
      box(
        x + 0.14 * dx + gap * Math.sin(angle),
        y + 0.14 * dy,
        z + 0.14 * dz + gap * Math.cos(angle),
        0.02,
        0.36,
        0.034,
        metal,
        angle,
        tilt,
      )
    }
  }
  for (const s of [-1, 1]) {
    projector(false, s)
    projector(true, s)
  }
}

export function parkingLot(parent, m, k) {
  if (!shared.has(m)) {
    const lines = texture(1024, 1792, paintFloor)
    lines.transparent = true
    lines.depthWrite = false
    const signs = texture(1024, 512, paintSigns)
    signs.onBeforeCompile = m.park.onBeforeCompile
    shared.set(m, { lines, signs, plane: new T.PlaneGeometry(27, 46) })
  }
  const { lines, signs, plane } = shared.get(m)
  const paint = new T.Mesh(plane, lines)
  m.lines = lines
  paint.name = 'Depot_Markings'
  paint.rotation.x = left
  paint.position.set(0.5, -0.004, 0)
  paint.renderOrder = -1
  parent.add(paint)
  const parts = batches(parent, m)
  const { box, roof, face, pole, end, lit, lamp: bulb } = parts
  inspectionLights(parts)
  const { panel, finish } = labels(parent, signs)
  const dir = k % 2 ? -1 : 1
  const skin = ['#b6beba', '#9baab3', '#c8c4ba'][k % 3]
  const door = ['#7b8b94', '#677984', '#96a1a1'][k % 3]
  const officeLight = [
    [3.1, 3.04, 2.86],
    [8.6, 5.16, 1.83],
    [1.35, 2.0, 3.05],
    [0.098, 0.15, 0.22],
  ]
  const glass = ['#3c505d', '#425b6a', '#354b59', '#66818d']
  const unit = (x, y, z, a, w) => panel(x, y, z, w, w, a, k * 128, 134, 128, 128)

  function tree(x, z, h, i) {
    const material = m.trees[(k + i) % m.trees.length]
    for (const a of [0.16, 1.24, 2.28])
      face(material, x, 0.15 + h / 2, z, h * 0.82, h, a + i * 0.21)
  }
  function lamp(x, z, d) {
    box(x, 0.24, z, 0.54, 0.48, 0.54, '#a8a59d')
    pole(x, 3.48, z, 0.105, 6.12, 0.105, metal)
    pole(x, 0.88, z, 0.146, 1, 0.146, trim)
    pole(x + d * 0.58, 6.67, z, 0.048, 1.33, 0.048, metal, -d * 1.32)
    box(x + d * 1.36, 6.84, z, 0.95, 0.13, 0.42, trim)
    bulb(x + d * 1.36, 6.765, z, 0.82, 0.035, 0.37, white)
  }

  // Concrete walk and wheel stops. Split the kerb into standard precast lengths.
  box(-11.87, 0.05, 0, 2.26, 0.14, 30.68, '#aaa89f')
  for (let i = 0; i < 30; i++)
    box(-10.66, 0.08, i - 14.5, 0.18, 0.18, 0.988, i % 2 ? '#bbb8af' : '#aba89f')
  for (let i = 0; i < 9; i++) {
    const z = (i - 4) * 3.2
    box(-9.45, 0.059, z, 0.31, 0.13, 1.94, trim)
    for (const d of [-1, 0, 1]) box(-9.45, 0.127, z + d * 0.68, 0.308, 0.011, 0.39, amber)
  }
  for (const z of [-12.7, -4.25, 4.25, 12.7]) {
    box(-11.94, 0.13, z, 1.75, 0.12, 1.87, '#575940')
    tree(-11.94, z, 5.64 + 0.1 * (k % 3), 0)
  }
  for (const s of [-1, 1]) {
    lamp(-11, s * 8.34, 1)
    // Raised beds frame both ends of the lot. No poles in the camera aisle.
    for (const side of [-1, 1]) {
      const x = side < 0 ? -9.04 : 9.66,
        w = side < 0 ? 7.92 : 8.68,
        z = s * 19.15
      box(x, 0.071, z, w, 0.16, 7.68, '#b5b3aa')
      box(x, 0.135, z, w - 0.41, 0.12, 7.26, '#6b784f')
      box(x, 0.202, z, w - 0.72, 0.025, 7.04, '#586841')
      tree(side * 9.68, z, 7.08 + 0.14 * (k % 3), 1)
      for (let i = 0; i < 5; i++) {
        const a = x - 2.65 + i * 1.31
        face(m.trees[k % m.trees.length], a, 0.48, z - s * 2.48, 2.26, 1.95, 0.36 + i * 0.12)
        face(m.trees[k % m.trees.length], a, 0.48, z - s * 2.48, 1.95, 1.72, 1.94 + i * 0.1)
      }
    }
    lamp(6.75, s * 20.8, -1)
    pole(-5.69, 1.41, s * 15.94, 0.058, 2.56, 0.058, metal)
    box(-5.69, 2.61, s * 15.94, 0.93, 0.93, 0.072, metal)
    for (const t of [-1, 1])
      face(m.park, -5.69, 2.61, s * 15.94 + t * 0.043, 0.92, 0.92, t < 0 ? Math.PI : 0)

    // Entrance and exit are read by a driver travelling towards -Z.
    const z = s * 15.82
    for (const x of [6.15, 8.41]) pole(x, 1.51, z, 0.068, 2.86, 0.068, metal)
    box(7.28, 2.71, z, 3.66, 1.31, 0.135, metal)
    panel(7.28, 2.71, z + 0.075, 3.61, 1.27, 0, s > 0 ? 512 : 0, 272, 512, 180)
    box(7.28, 2.71, z - 0.11, 3.48, 0.06, 0.1, trim)
  }
  // Freestanding service marker faces the access road as well as the yard.
  box(-8.06, 2.43, 17.92, 2.1, 4.88, 0.59, trim)
  box(-8.06, 0.35, 17.92, 2.34, 0.68, 0.85, metal)
  box(-8.06, 4.91, 17.92, 2.13, 0.14, 0.61, lime)
  for (const s of [-1, 1]) {
    const a = s === 1 ? 0 : Math.PI,
      z = 17.92 + s * 0.305
    unit(-8.06, 3.23, z, a, 1.99)
    panel(-8.06, 4.47, z, 1.94, 0.4, a, 0, 452, 288, 60)
    for (let j = 0; j < 3; j++) box(-8.06, 1.3 + 0.32 * j, z, 2.08, 0.077, 0.045, lime)
  }

  // Three service bays. Flip their order and the office wing together.
  const bayZ = -5.4 * dir
  box(19.68, 3.13, bayZ, 9.96, 6.6, 17.4, skin)
  roof(19.62, 6.52, bayZ, 10.36, 0.22, 17.72, trim)
  box(14.55, 5.63, bayZ, 0.34, 0.97, 17.42, trim)
  lit(14.34, 6.14, bayZ, 0.25, 0.16, 17.45, lime, [0.76, 3.8, 0.22])
  box(14.41, 0.016, bayZ, 0.82, 0.055, 17.4, '#8e928e')
  for (let i = 0; i < 4; i++) {
    const z = dir * (-14.04 + i * 5.76)
    box(14.49, 2.59, z, 0.43, 5.16, 0.19, metal)
    box(14.39, 0.38, z, 0.43, 0.76, 0.76, trim)
    const x = 13.59
    pole(x, 0.55, z, 0.11, 1.1, 0.11, amber)
    for (const y of [0.44, 0.83]) pole(x, y, z, 0.117, 0.17, 0.117, trim)
  }
  for (let i = 0; i < 3; i++) {
    const z = (-11.16 + i * 5.76) * dir
    box(14.56, 2.42, z, 0.39, 4.84, 4.99, trim)
    box(14.36, 2.36, z, 0.085, 4.55, 4.55, door)
    for (let j = 1; j < 11; j++) box(14.305, j * 0.416 + 0.076, z, 0.03, 0.021, 4.54, metal)
    box(14.28, 2.79, z, 0.077, 0.63, 4.54, trim)
    for (let j = -2; j < 3; j++)
      lit(14.23, 2.79, z + j * 0.875, 0.046, 0.45, 0.78, glass[(j + 3) % 3], [4.9, 3.33, 1.81])
    box(14.31, 4.96, z, 0.45, 0.085, 1.22, trim)
    bulb(14.25, 4.904, z, 0.32, 0.052, 1.09, white)
    panel(14.363, 5.63, z, 0.86, 0.86, left, i * 128, 134, 128, 128)
  }
  // Metal panel seams on the street-facing gable and a packaged rooftop unit.
  const endZ = -14.12 * dir
  for (let i = 0; i < 10; i++) box(15.1 + i, 3.06, endZ, 0.055, 6.29, 0.11, metal)
  box(19.68, 5.68, endZ - 0.07 * dir, 10.02, 0.76, 0.1, trim)
  box(19.68, 6.14, endZ - 0.07 * dir, 10.03, 0.15, 0.11, lime)
  box(19.68, 7.05, bayZ, 3.9, 0.87, 2.61, '#989e9f')
  for (let i = 0; i < 5; i++) box(17.69, 6.77 + i * 0.127, bayZ, 0.1, 0.045, 2.28, trim)
  for (const z of [-11.2, 0.37]) pole(20.31, 7.09, z * dir, 0.31, 1.14, 0.31, metal)

  // Two-storey dispatch office with recessed ribbon windows, side returns,
  // a glazed entrance under its own awning and a raised pedestrian walk.
  const office = 8.71 * dir
  box(19.23, 3.68, office, 10.24, 7.7, 10.8, skin)
  roof(19.21, 7.58, office, 10.53, 0.24, 11.02, trim)
  box(14.1, 0.36, office, 0.31, 0.72, 10.8, metal)
  box(13.13, 0.052, office, 2.1, 0.149, 10.7, '#b3b0a7')
  box(12.12, 0.08, office, 0.17, 0.174, 10.73, '#cdcac1')
  box(14.021, 6.81, office, 0.32, 1.26, 10.77, trim)
  lit(13.84, 6.16, office, 0.32, 0.18, 10.78, lime, [0.76, 3.8, 0.22])
  panel(13.84, 6.82, office, 9.98, 1.22, left, 0, 0, 1024, 128)
  for (let i = 0; i < 2; i++) {
    const y = 1.84 + i * 2.99
    const n = i ? 8 : 5
    const middle = (i ? 8.71 : 10.42) * dir
    box(14.036, y, middle, 0.207, 1.92, n * 1.16 + 0.14, trim)
    box(13.968, y - 0.975, middle, 0.318, 0.083, n * 1.16 + 0.26, white)
    for (let j = 0; j < n; j++) {
      const z = middle + dir * (j - (n - 1) / 2) * 1.16
      lit(13.924, y, z, 0.042, 1.71, 1.084, glass[(k + i + j) % 4], officeLight[(k + i + j) % 4])
      box(13.876, y + 0.456, z, 0.09, 0.062, 1.11, trim)
      if ((j + 2 * i + k) % 3 === 1) box(13.892, y + 0.715, z, 0.03, 0.34, 1.05, '#879599')
    }
    const edgeZ = 14.136 * dir
    box(19.3, y, edgeZ, 7.58, 1.91, 0.132, trim)
    for (let j = 0; j < 6; j++)
      lit(
        16.2 + j * 1.24,
        y,
        edgeZ + 0.076 * dir,
        1.16,
        1.7,
        0.053,
        glass[(k + j + i) % 4],
        officeLight[(k + j + i) % 4],
      )
    box(19.3, y - 0.974, edgeZ, 7.65, 0.083, 0.32, white)
  }
  const doorZ = 5.56 * dir
  box(13.877, 1.47, doorZ, 0.28, 2.77, 2.56, trim)
  for (const s of [-1, 1]) {
    lit(13.715, 1.456, doorZ + s * 0.592, 0.061, 2.44, 1.1, '#344c57', [2.2, 1.65, 1.02])
    box(13.642, 1.26, doorZ + s * 0.144, 0.11, 0.68, 0.054, white)
    box(13.666, 1.71, doorZ + s * 0.592, 0.052, 0.09, 1.1, lime)
  }
  roof(13.03, 3.08, doorZ, 2.29, 0.35, 3.94, trim)
  lit(13.04, 3.3, doorZ, 2.31, 0.11, 3.96, lime, [0.76, 3.8, 0.22])
  panel(11.873, 3.08, doorZ, 3.43, 0.3, left, 288, 452, 736, 60)
  pole(21.3, 9.12, office, 0.048, 2.86, 0.048, metal)
  box(21.3, 10.07, office, 0.14, 0.67, 0.34, white)
  box(14.04, 3.438, office, 0.34, 0.13, 10.77, metal)
  end()
  finish()
}
