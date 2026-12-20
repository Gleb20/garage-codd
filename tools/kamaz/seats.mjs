import { BufferGeometry, Float32BufferAttribute } from 'three'
import { box } from '../moskvich/parts.mjs'

// Контур мягких боковин в каждом сечении. Центральная вставка заменяет
// соответствующие грани обивки и стыкуется с ними без второго слоя.
function cushion(w, node, x, z, s, back, sections) {
  const xyz = [],
    indices = [],
    fabric = [],
    uv = [],
    patch = []
  const half = [
    [-1, 0.32],
    [-0.98, 0.75],
    [-0.84, 1],
    [-0.69, 0.99],
    [-0.574, 0.78],
    [-0.55, 0.8],
  ]
  const profile = half.concat(
    half
      .slice()
      .reverse()
      .map(([u, v]) => [-u, v]),
    [
      [0.94, 0.04],
      [0.7, 0],
      [-0.7, 0],
      [-0.94, 0.04],
    ],
  )
  const N = profile.length
  for (const [j, [t, base, width, thickness, relief]] of sections.entries()) {
    for (const [k, [u, v]] of profile.entries()) {
      const depth = base + thickness * v + relief * Math.max(0, (v - 0.8) / 0.2)
      const p = [x + u * width, back ? t : depth, z + s * (back ? -depth : t)]
      xyz.push(...p)
      if (k === 5 || k === 6) {
        fabric.push(...p)
        uv.push(k - 5, j / (sections.length - 1))
      }
      const a = j * N + k,
        b = j * N + ((k + 1) % N)
      if (j && k !== 5) indices.push(a - N, b - N, a, a, b - N, b)
    }
    const i = j * 2
    if (j) patch.push(i - 2, i - 1, i, i, i - 1, i + 1)
  }
  // Замыкание торцов веером от внутренней точки.
  for (const row of [0, sections.length - 1]) {
    const [t, base, , thickness] = sections[row]
    const depth = base + 0.4 * thickness
    const c = xyz.length / 3
    xyz.push(x, back ? t : depth, z + s * (back ? -depth : t))
    for (let i = 0; i < N; i++) {
      const a = row * N + i,
        b = row * N + ((i + 1) % N)
      indices.push(c, row ? a : b, row ? b : a)
    }
  }
  const shell = new BufferGeometry()
  shell.setAttribute('position', new Float32BufferAttribute(xyz, 3))
  shell.setIndex(indices)
  shell.computeVertexNormals()
  w.paint(node, w.trim, 0x353639, shell)
  w.details.insert(node, fabric, uv, patch)
}

export function seats(w, node) {
  for (const s of [-1, 1])
    for (const x of [-0.912, -0.406]) {
      const z = -0.257 + s * 0.672
      cushion(w, node, x, z, s, false, [
        [-0.245, 1.609, 0.196, 0.059, 0],
        [-0.221, 1.575, 0.221, 0.127, 0.005],
        [-0.163, 1.57, 0.23, 0.144, 0.012],
        [0.035, 1.57, 0.228, 0.12, 0.02],
        [0.134, 1.586, 0.204, 0.082, 0.003],
      ])
      cushion(w, node, x, z, s, true, [
        [1.617, -0.173, 0.193, 0.083, 0],
        [1.68, -0.192, 0.214, 0.132, 0.007],
        [1.764, -0.214, 0.224, 0.141, 0.032],
        [1.915, -0.236, 0.237, 0.152, 0.036],
        [2.068, -0.257, 0.232, 0.142, 0.031],
        [2.149, -0.271, 0.199, 0.139, 0.008],
        [2.262, -0.284, 0.186, 0.126, 0.001],
        [2.299, -0.28, 0.157, 0.082, 0],
      ])
      const paint = (color, p, d, a = 0, m = w.trim) => w.paint(node, m, color, box(p, d, a))
      paint(0x262b30, [x, 1.424, z], [0.324, 0.295, 0.342])
      // Лента, верхний анкер, язычок и замок с красной кнопкой.
      paint(0x17181a, [x + 0.182, 1.93, z + s * 0.037], [0.041, 0.51, 0.011], s * 0.185)
      paint(0x27282b, [x + 0.182, 2.173, z + s * 0.128], [0.055, 0.046, 0.107])
      paint(0x969da0, [x + 0.182, 2.052, z + s * 0.05], [0.049, 0.029, 0.009], s * 0.185, w.metal)
      paint(0x191b1d, [x - 0.211, 1.687, z - 0.03 * s], [0.041, 0.105, 0.052], s * 0.16)
      paint(0xb02f20, [x - 0.211, 1.741, z - 0.022 * s], [0.03, 0.008, 0.035], s * 0.16)
    }
}
