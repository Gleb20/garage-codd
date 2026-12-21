import { masonry, windows, trim, gold, stone } from './quay.js'

const sand = 0xe6c79c,
  ivory = 0xffe6bc,
  shadow = 0x9b8169,
  roof = 0x626568

// Сжатая перспектива Ростовской. Окна размечены по дуге, включая
// двойной ритм верхней галереи. Торцы выступают перед краями дуги.
function architects({ wall, quad, box }, center = 114) {
  function arc(i) {
    const u = (i - 6) / 6
    return [center + 18 * u, -38.24 + 5.25 * u * u]
  }
  for (let i = 0; i < 12; i++) {
    const [x, z] = arc(i),
      [X, Z] = arc(i + 1)
    const face = (lo, hi, color, kind, cols = 2, rows = 1, dz = 0) =>
      wall(x, z + dz, X, Z + dz, lo, hi, color, kind, cols * i, 0, cols, rows)
    function ledge(y, h, out, color) {
      for (const a of [y, y + h])
        quad([x, a, z], [X, a, Z], [X, a, Z + out], [x, a, z + out], color)
      face(y, y + h, color, trim, 1, 1, out)
    }
    face(-0.15, 3.8, shadow, stone)
    face(3.8, 18.55, sand, windows, 2, 7)
    ledge(18.55, 0.18, 0.18, ivory)
    face(18.73, 20.15, ivory, windows, 4)
    ledge(20.15, 0.22, 0.33, ivory)
    face(20.37, 20.82, shadow)
    face(20.82, 23.24, sand, windows, 4)
    for (let j = 0; j < 4; j++) {
      const x0 = x + j * 0.75,
        z0 = z + ((Z - z) * j) / 4
      box(x0, z0 + 0.074, 0.16, 0.29, 20.74, 23.26, ivory, trim)
    }
    ledge(23.24, 0.25, 0.44, ivory)
    face(23.49, 24.08, sand)
    ledge(24.08, 0.14, 0.21, roof)
    quad([x, 24.22, z], [X, 24.22, Z], [X, 24.22, -38.85], [x, 24.22, -38.85], roof)
    wall(x, -38.85, X, -38.85, -0.16, 24.22, sand, windows, i * 2, 0, 2, 11)
    if (i % 2 === 0) box(x + 0.5, z - 0.41, 0.11, 0.11, 24.22, 24.88, roof)
  }
  for (const s of [-1, 1]) {
    const x = center + 22.4 * s
    box(x, -35.1, 8.81, 7.44, -0.15, 3.8, shadow, stone)
    box(x, -35.1, 8.81, 7.44, 3.8, 24.84, 0xd4b491, windows, 5, 10, 3 * s)
    for (const y of [4, 20.65, 24.86]) box(x, -35.1, 9.1, 7.73, y - 0.11, y + 0.08, ivory, trim)
    box(x, -35.1, 9.16, 7.78, 24.94, 25.09, roof)
    for (const dx of [-4.18, 4.18]) box(x + dx, -31.36, 0.34, 0.32, 3.8, 24.8, sand)
    for (let j = -2; j <= 2; j++) box(x + j * 1.83, -31.6, 0.09, 0.09, 25.09, 25.62, roof)
    for (let j = 0; j < 5; j++) {
      const y = 6 + j * 2.08
      box(x, -31.27, 1.94, 0.5, y, y + 0.16, ivory)
      wall(x - 0.95, -31.015, x + 0.95, -31.015, y + 0.16, y + 0.87, 0x89755e)
    }
  }
}

function wing({ box }, x, z, w, h, color, offset) {
  const d = 6.75
  box(x, z, w, d, -0.15, 1.72, shadow, stone)
  box(
    x,
    z,
    w,
    d,
    1.72,
    h,
    color,
    windows,
    Math.round(w / 1.94),
    Math.round((h - 1.72) / 2.12),
    offset,
  )
  box(x, z, w + 0.14, d + 0.12, h, h + 0.25, ivory, trim)
  box(x, z, w + 0.36, d + 0.4, h + 0.25, h + 0.41, roof)
  box(x + 1, z, w * 0.46, d * 0.52, h + 0.4, h + 1.31, 0xbda891)
  box(x + 1, z, w * 0.48, d * 0.56, h + 1.31, h + 1.43, roof)
  for (const s of [-1, 1]) {
    const X = x + s * w * 0.31
    box(
      X,
      z - Math.sign(z) * 3.49,
      2.38,
      0.66,
      2.4,
      h - 0.52,
      0xc3ac96,
      windows,
      2,
      Math.round(h / 2) - 1,
      offset + 1,
    )
    box(X, z - Math.sign(z) * 3.49, 2.63, 0.88, h - 0.52, h - 0.36, ivory)
  }
}

// Одна высотка вдали. Ярусы, угловые башенки и шпиль образуют
// силуэт и с набережной, и при продольном взгляде из-под пролёта.
function ukraina({ box, quad }) {
  const x = 139,
    z = 54
  function tier(X, Z, w, d, lo, hi, rows) {
    box(X, Z, w, d, lo, hi, 0xdec7ab, windows, Math.round(w / 1.28), rows, 3)
    box(X, Z, w + 0.37, d + 0.37, hi, hi + 0.27, ivory, trim)
  }
  function spire(X, Z, base, h, r) {
    const point = (i, y, a) => [
      X + a * Math.cos((i * Math.PI) / 4),
      y,
      Z + a * Math.sin((i * Math.PI) / 4),
    ]
    for (let i = 0; i < 8; i++)
      quad(
        point(i, base, r),
        point(i + 1, base, r),
        point(i + 1, base + h, 0.036),
        point(i, base + h, 0.036),
        ivory,
        gold,
      )
  }
  tier(x, z, 46, 11.4, -0.14, 13, 8)
  tier(x, z, 26, 15, 13, 18.7, 4)
  tier(x, z, 15.2, 12.7, 18.7, 29.3, 7)
  tier(x, z, 10.2, 9.2, 29.3, 35, 4)
  tier(x, z, 6.6, 6.2, 35, 38, 2)
  tier(x, z, 4.2, 4.2, 38, 41, 2)
  for (const s of [-1, 1]) {
    tier(x + 20 * s, z, 5.5, 12.6, 13, 16, 2)
    for (const t of [-1, 1]) {
      for (const [a, b, y, r, h] of [
        [11.7, 6, 18.95, 1.22, 4],
        [6.58, 5.47, 29.55, 0.87, 3.24],
        [4.36, 3.99, 35.27, 0.62, 2.3],
      ]) {
        const X = x + s * a,
          Z = z + t * b
        box(X, Z, r, r, y, y + h * 0.54, ivory, trim)
        spire(X, Z, y + h * 0.54, h * 0.46, r * 0.65)
      }
      for (const a of [2.4, 5.8]) {
        box(x + s * a, z + t * 6.43, 0.34, 0.26, 19, 29.3, ivory, trim)
        box(x + t * 7.68, z + s * a, 0.26, 0.34, 19, 29.3, ivory, trim)
      }
    }
  }
  box(x, z, 2.4, 2.4, 41, 43, sand, trim)
  spire(x, z, 43, 13.7, 0.76)
  box(x, z, 0.49, 0.49, 56.31, 56.88, ivory, gold)
}

export function skyline(parent, material) {
  const mesh = masonry(parent, material, 'Ростовская и гостиница Украина')
  architects(mesh)
  for (const [x, z, w, h, color, offset] of [
    [83.48, -35, 7.44, 16.9, 0xc0a58e, 2],
    [150.4, -35, 19.1, 17.1, 0xceb295, 5],
    [171, -35, 21, 13.5, 0xd5c4af, 2],
    [-65, -35, 27, 15.6, 0xe4cfad, 1],
    [-88, -35, 18.7, 18.75, 0xc5ac91, 4],
    [-104, -35, 12.5, 14.4, 0xe1c4a0, 3],
    [-94, 35, 30, 12.7, 0xd3c0ac, 3],
    [-65, 35, 26, 11, 0xd6ae92, 5],
    [95, 35, 30, 10.8, 0xd3baa2, 0],
    [124, 35, 27, 13.1, 0xe1cdb3, 4],
    [149, 35, 22, 10.2, 0xd9c2a2, 2],
  ])
    wing(mesh, x, z, w, h, color, offset)
  ukraina(mesh)
  mesh.finish()
}

// Тот же ритм окон и карнизов. Длинные корпуса чередуются с разрывами
// и вторым рядом. Одиночная высотка остаётся ориентиром первой плиты.
export function residential(parent, material, start, length) {
  const mesh = masonry(parent, material, 'Кварталы у воды')
  architects(mesh, start + 180)
  const paint = [0xe4cfad, 0xb7b9b1, 0xc5ac91, 0xdfd5bd, 0xceb295, 0xd3c0ac, 0xe1c4a0]
  for (const d of [-1, 1]) {
    for (let i = 0; i < length / 24; i++) {
      const x = start + 12 + 24 * i
      const n = (i * 3 + 7 + d) % 7
      if (n !== 1 && n !== 5 && !(d < 0 && Math.abs(i - 7) < 2))
        wing(
          mesh,
          x,
          d * (35 + 1.4 * Math.sin(i)),
          18 + 4 * Math.cos(i),
          12 + n * 1.72,
          paint[n],
          i % 6,
        )
      if (n !== 0 && n !== 3)
        wing(
          mesh,
          x,
          d * (48 + 2 * Math.cos(i)),
          22,
          17 + 12 * Math.sin(i * 1.3) ** 2,
          paint[(n + 3) % 7],
          n,
        )
    }
  }
  mesh.finish()
}
