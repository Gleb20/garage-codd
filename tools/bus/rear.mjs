import { anthracite } from './finish.mjs'
import * as T from 'three'
import { box, panel, rod, sides } from '../moskvich/parts.mjs'

// Сечения съёмного блока по высоте. Прямые боковины переходят
// в скошенные плечи, затем в плоскость задней двери.
function housing(rows) {
  const mesh = new T.PlaneGeometry(1, 1, 16, rows.length - 1)
  const pos = mesh.attributes.position
  rows.forEach(([y, half, z], row) => {
    const contour = [
      [0, z],
      [half - 0.206, z],
      [half - 0.138, z - 0.008],
      [half - 0.04, z - 0.067],
      [half - 0.006, z - 0.112],
      [half, z - 0.152],
      [half, 6.761],
      [half - 0.026, 6.729],
      [0, 6.729],
    ]
    for (const s of sides) {
      contour.forEach(([x, depth], i) => pos.setXYZ(17 * row + 8 + s * i, s * x, y, depth))
    }
  })
  mesh.computeVertexNormals()
  return mesh
}

function lid(mesh, top) {
  const pos = mesh.attributes.position
  const start = top ? 0 : pos.count - 17
  const fan = [new T.Vector3(0, pos.getY(start), 6.918)]
  const triangles = []
  for (let i = 0; i < 17; i++) {
    fan.push(new T.Vector3().fromBufferAttribute(pos, start + i))
    if (i) triangles.push(0, top ? i : i + 1, top ? i + 1 : i)
  }
  const g = new T.BufferGeometry().setFromPoints(fan).setIndex(triangles)
  g.computeVertexNormals()
  return g
}

// Обвод фасонных накладок в плоскости кормы.
function insert(points, z, depth) {
  const shape = new T.Shape(points.map(([x, y]) => new T.Vector2(x, y)))
  return new T.ExtrudeGeometry(shape, { depth, bevelEnabled: false }).translate(0, 0, z - depth)
}

export function rear(w) {
  const b = w.body
  const dark = 0x101215
  const add = (g, c = dark, m = w.frame) => w.paint(b, m, c, g)
  const seam = [1.364, 1.14, 7.144],
    band = [0.53, 1.14, 7.157]
  const top = housing([
    [2.678, 0.96, 7.114],
    [2.654, 1.025, 7.125],
    [2.594, 1.075, 7.13],
    [2.51, 1.096, 7.13],
    seam,
  ])
  const bumper = housing([band, [0.44, 1.134, 7.151], [0.395, 1.111, 7.132], [0.361, 1.054, 7.102]])
  add(lid(top, true), anthracite, w.satin)
  add(lid(bumper, false), dark, w.trim)
  add(top, anthracite, w.satin)
  w.skin(
    b,
    housing([seam, [1.333, 1.14, 7.147], [0.631, 1.14, 7.153], [0.606, 1.14, 7.165], band]),
    0,
    0.91,
  )
  w.skin(b, bumper, 0, 0.803)
  // Контур глянца сужается внизу, повторяя внутренние кромки фонарей.
  const half = [
    [0.784, 0.645],
    [0.833, 0.658],
    [0.844, 1.296],
    [0.866, 1.367],
    [0.947, 1.448],
    [0.922, 2.581],
    [0.9, 2.602],
  ]
  add(insert([...half, ...half.map(([x, y]) => [-x, y]).reverse()], 7.184, 0.086), dark, w.gloss)
  add(panel([0, 2.596, 7.131], [1.827, 0.174, 0.153], 0.078, 0.014), dark, w.gloss)
  add(box([0, 2.516, 7.202], [1.811, 0.018, 0.02]), 0x353639, w.gloss)
  add(box([0, 2.568, 7.208], [0.274, 0.025, 0.013]), 0xbf1928, w.glass)
  // Две штампованные линии по сторонам надписи MAN.
  add(
    insert(
      [
        [-0.85, 2.246],
        [-0.828, 2.218],
        [0.828, 2.218],
        [0.85, 2.246],
        [0.85, 2.456],
        [-0.85, 2.456],
      ],
      7.193,
      0.018,
    ),
    0x191b1d,
    w.gloss,
  )
  add(
    insert(
      [
        [-0.815, 2.006],
        [-0.685, 1.939],
        [-0.648, 1.93],
        [0.648, 1.93],
        [0.685, 1.939],
        [0.815, 2.006],
        [0.66, 1.963],
        [-0.66, 1.963],
      ],
      7.202,
      0.028,
    ),
    0x535659,
    w.metal,
  )
  w.printMan(b, [0, 2.107, 7.191], 0.504, 0)
  w.print(b, [0, 1.396, 7.191], 1.247, 0, [85, 125, 715, 185])
  add(panel([0, 0.949, 7.187], [0.266, 0.138, 0.045], 0.065, 0.01), 0x242627, w.trim)
  add(box([0, 0.952, 7.208], [0.132, 0.024, 0.014]), dark, w.trim)
  add(
    insert(
      [
        [-0.441, 0.65],
        [0.441, 0.65],
        [0.314, 0.838],
        [-0.314, 0.838],
      ],
      7.193,
      0.02,
    ),
    0x191b1d,
    w.gloss,
  )
  add(box([0, 0.741, 7.197], [0.549, 0.142, 0.03]), dark, w.trim)
  w.print(b, [0, 0.741, 7.216], 0.509, 0)
  add(
    insert(
      [
        [-0.934, 0.366],
        [0.934, 0.366],
        [0.836, 0.434],
        [-0.836, 0.434],
      ],
      7.16,
      0.071,
    ),
    dark,
    w.gloss,
  )
  for (const s of sides) {
    const lens = (points, z, d, c, m = w.glass) =>
      add(
        insert(
          points.map(([x, y]) => [s * x, y]),
          z,
          d,
        ),
        c,
        m,
      )
    lens(
      [
        [0.796, 0.647],
        [0.862, 0.671],
        [0.981, 0.759],
        [1.087, 0.913],
        [1.097, 1.329],
        [0.97, 1.481],
        [0.855, 1.374],
        [0.813, 1.286],
      ],
      7.19,
      0.142,
      dark,
      w.gloss,
    )
    lens(
      [
        [0.848, 0.687],
        [0.922, 0.738],
        [1.058, 0.896],
        [1.078, 0.964],
        [1.077, 1.302],
        [0.976, 1.429],
        [0.89, 1.345],
        [0.854, 1.261],
      ],
      7.204,
      0.019,
      0x670c17,
    )
    lens(
      [
        [0.911, 0.739],
        [0.957, 0.784],
        [0.961, 1.234],
        [1.015, 1.339],
        [0.995, 1.377],
        [0.917, 1.264],
      ],
      7.212,
      0.013,
      0x210b12,
    )
    lens(
      [
        [1.012, 0.871],
        [1.057, 0.954],
        [1.057, 1.248],
        [1.019, 1.192],
      ],
      7.214,
      0.016,
      0xb5b3ac,
    )
    add(box([s * 0.982, 1.291, 7.2115], [0.104, 0.063, 0.033]), 0xff9521, w.glass)
    add(box([s * 0.747, 0.404, 7.164], [0.177, 0.027, 0.014]), 0x891623, w.glass)
    for (const y of [0.548, 2.306]) {
      add(rod([s * 0.925, y, 6.513], [s * 0.925, y, 6.82], 0.061), 0x56545a, w.metal)
      add(
        rod([s * 0.989, y - 0.044, 6.647], [s * 0.989, y + 0.044, 6.647], 0.03),
        0xc4c6c7,
        w.metal,
      )
    }
    for (const y of [0.659, 1.69]) {
      add(box([s * 1.14, y, 6.925], [0.027, 0.142, 0.136]), dark, w.trim)
      add(box([s * 1.159, y, 6.925], [0.016, 0.098, 0.064]), 0x35383a, w.metal)
    }
    // Штатные задние фонари кузова остаются видны сбоку за блоком.
    add(box([s * 1.205, 1.025, 6.433], [0.059, 0.622, 0.139]), dark, w.gloss)
    add(box([s * 1.236, 1.021, 6.437], [0.011, 0.516, 0.096]), 0x7d1122, w.glass)
    // Верхние уголки над выносным блоком прилегают к гнутому стеклу.
    add(box([s * 0.949, 3.346, 6.651], [0.058, 0.147, 0.068], 0, s * 0.37), 0x9b1926, w.glass)
    add(
      box([s * 0.929, 3.263, 6.66], [0.056, 0.079, 0.062], 0, s * 0.37, -s * 0.79),
      0xb0222d,
      w.glass,
    )
  }
  add(panel([0, 3.747, 6.211], [1.214, 0.124, 0.345], 0.056, 0.009), 0x393e44, w.glass)
  for (const s of sides) {
    add(box([s * 0.166, 3.752, 6.386], [0.171, 0.051, 0.01]), 0x924329, w.glass)
    add(box([s * 0.491, 3.752, 6.386], [0.158, 0.063, 0.01]), 0x838991, w.glass)
  }
}
