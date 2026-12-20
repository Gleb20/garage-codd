import { CylinderGeometry, LatheGeometry, Vector2, Vector3 } from 'three'
import { box, panel, pipe, rod, sides, tau } from '../moskvich/parts.mjs'
import { png } from '../materials/vinyl.mjs'

const graphite = 0x303337,
  rubber = 0x191c1e,
  strap = 0x55595a,
  steel = 0xb9b8ad
const turned = (profile, segments) =>
  new LatheGeometry(
    profile.map(([height, r]) => new Vector2(r, height)),
    segments,
  )

// Фото справа и сверху. Ось бочки идёт поперёк шасси, рёбра выступают
// над торцом крышки. Патрубок поднимается с внутренней части корпуса.
function intake(w) {
  const filter = w.node('Intake')
  const add = (g, c = graphite, m = w.trim) => w.paint(filter, m, c, g)
  const y = 1.611,
    z = -1.87
  const body = (profile, n, c, m) =>
    add(
      turned(profile, n)
        .rotateZ(-Math.PI / 2)
        .translate(0, y, z),
      c,
      m,
    )
  body(
    [
      [0.447, 0.102],
      [0.447, 0.184],
      [0.466, 0.21],
      [1.046, 0.21],
      [1.056, 0.205],
    ],
    36,
  )
  body(
    [
      [1.045, 0.206],
      [1.05, 0.219],
      [1.071, 0.219],
      [1.084, 0.214],
      [1.096, 0.198],
      [1.102, 0.024],
      [1.102, 0],
    ],
    48,
    0x292c2d,
  )
  body(
    [
      [1.077, 0.213],
      [1.08, 0.218],
      [1.085, 0.218],
      [1.09, 0.209],
    ],
    48,
    0x444648,
  )
  for (const x of [0.488, 0.766, 1.012]) {
    body(
      [
        [x, 0.209],
        [x, 0.214],
        [x + 0.019, 0.214],
        [x + 0.019, 0.209],
      ],
      32,
      strap,
      w.metal,
    )
    add(box([x + 0.01, 1.305, z], [0.052, 0.225, 0.092]), 0x36393a, w.metal)
  }
  for (let i = 0; i < 20; i++) {
    const a = (tau * i) / 20 + 0.07
    add(
      box([1.101, 0.117, 0], [0.012, 0.18, 0.005], 0, 0, 0.035).rotateX(a).translate(0, y, z),
      0x494b4b,
    )
    if (i % 4 === 0)
      add(
        box([1.046, 0.218, 0], [0.068, 0.015, 0.03]).rotateX(a).translate(0, y, z),
        strap,
        w.metal,
      )
  }
  body(
    [
      [1.095, 0.029],
      [1.112, 0.029],
      [1.112, 0.025],
    ],
    24,
    rubber,
  )
  body(
    [
      [1.111, 0.025],
      [1.115, 0.025],
      [1.115, 0],
    ],
    24,
    steel,
    w.metal,
  )
  add(rod([1.114, y, z], [1.12, y, z], 0.009, 6), strap, w.metal)
  // Нижний штуцер, седло и выпуск к двигателю.
  add(box([0.762, 1.226, z], [0.63, 0.052, 0.152]), strap, w.metal)
  add(rod([1.004, 1.437, -1.795], [1.004, 1.305, -1.749], 0.04, 12, 0.033), rubber)
  add(rod([1.004, 1.396, -1.781], [1.004, 1.38, -1.775], 0.042, 14), steel, w.metal)
  add(
    pipe(
      [
        [0.473, y, z],
        [0.306, y, z],
        [0.196, 1.529, -1.898],
        [0.153, 1.291, -1.984],
      ],
      0.106,
      16,
    ),
    rubber,
  )
  add(
    pipe(
      [
        [1.004, 1.321, -1.755],
        [0.982, 1.243, -1.738],
        [0.785, 1.162, -1.772],
        [0.51, 1.135, -1.824],
      ],
      0.032,
      8,
    ),
    rubber,
  )
  add(box([1.028, 1.2, -1.735], [0.119, 0.177, 0.108]), graphite)
  add(box([1.09, 1.201, -1.735], [0.006, 0.087, 0.071]), 0xeabc35)
  for (const height of [1.179, 1.204, 1.229])
    add(box([1.094, height, -1.735], [0.003, 0.005, 0.044]), graphite)
  // Верхний воздухозаборник, его рамка и сливной клапан.
  const x = 0.81
  add(panel([x, 2.733, -2.015], [0.217, 0.569, 0.441], 0.046, 0.009, 0, Math.PI / 2))
  for (const dx of [-0.168, 0.168]) {
    add(panel([x + dx, 2.733, -2.015], [0.226, 0.58, 0.021], 0.046, 0.004, 0, Math.PI / 2), rubber)
    add(box([x + dx, 2.464, -2.153], [0.031, 0.891, 0.027]), strap, w.metal)
    add(box([x + dx, 2.043, -2.185], [0.054, 0.046, 0.084]), strap, w.metal)
    add(box([x + dx * 0.58, 2.735, -2.213], [0.046, 0.04, 0.136]), strap, w.metal)
    for (const h of [2.043, 2.735])
      add(rod([x + dx, h, -2.145], [x + dx, h, -2.126], 0.014, 6), steel, w.metal)
  }
  add(box([x, 2.735, -2.148], [0.37, 0.054, 0.039]), strap, w.metal)
  for (const h of [2.503, 2.644, 2.79, 2.945])
    for (const side of sides) {
      const dz = -2.015 + side * 0.106
      add(rod([1.027, h, dz], [1.035, h, dz], 0.006, 6), steel, w.metal)
    }
  add(rod([0.953, 2.458, -2.016], [0.953, 2.348, -2.016], 0.033, 12, 0.005), rubber)
  add(
    pipe(
      [
        [x, 1.771, -1.945],
        [x, 1.871, -1.995],
        [x, 1.972, -2.025],
        [x, 2.136, -2.016],
      ],
      0.091,
      18,
    ),
  )
  add(rod([x, 1.825, -1.972], [x, 1.845, -1.982], 0.098, 20), steel, w.metal)
  const bellows = [[2.093, 0.09]]
  for (let i = 0; i < 7; i++) {
    const h = 2.103 + i * 0.046
    bellows.push([h, 0.09], [h + 0.014, 0.106], [h + 0.026, 0.106], [h + 0.04, 0.09])
  }
  bellows.push([2.472, 0.091])
  add(turned(bellows, 20).translate(x, 0, -2.016), 0x222629)
}

// На цилиндре повторяется небольшой участок штампованной стали.
// Через отверстия с выдавленной кромкой видна внутренняя труба.
async function perforated(w) {
  const size = 64,
    rgba = Buffer.alloc(size * size * 4),
    normal = Buffer.alloc(size * size * 3)
  for (let i = 0; i < size * size; i++) {
    const row = Math.floor(i / size)
    const u = (((i % size) + (row < 32 ? 8 : 24)) % 32) - 15.5,
      v = (row % 32) - 15.5
    const dist = Math.hypot(u, v)
    const bevel = Math.max(0, 1 - Math.abs(dist - 11) / 2.5)
    const shade = Math.round(199 - 54 * bevel)
    rgba.set([shade + 5, shade + 3, shade - 5, dist < 10 ? 0 : 255], 4 * i)
    const n = new Vector3(-u * bevel, -v * bevel, 9).normalize()
    normal.set(
      n.toArray().map((c) => Math.round(128 + 127 * c)),
      3 * i,
    )
  }
  const map = async (name, data, channels) =>
    w.doc
      .createTexture(name)
      .setMimeType('image/png')
      .setImage(await png(data, size, channels))
  return w
    .surface('Exhaust shield', 0.354, 0.69)
    .setAlphaMode('MASK')
    .setBaseColorTexture(await map('Perforations', rgba, 4))
    .setNormalTexture(await map('Rolled rim', normal, 3))
}
async function exhaust(w) {
  const node = w.mesh('Exhaust')
  const add = (g, c = steel) => w.paint(node, w.metal, c, g)
  const x = 0.565,
    z = -1.52
  const shell = new CylinderGeometry(0.119, 0.119, 1.096, 36, 1, true).translate(x, 1.947, z)
  const uv = shell.attributes.uv
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 18, uv.getY(i) * 26)
  w.emit(node.getMesh(), shell, await perforated(w))
  add(rod([x, 1.308, z], [x, 2.524, z], 0.085, 20), 0x49453f)
  for (const h of [1.387, 2.506]) {
    add(rod([x, h - 0.017, z], [x, h + 0.017, z], 0.12, 32))
    add(box([x, h, -1.381], [0.1, 0.062, 0.126]), strap)
  }
  add(
    pipe(
      [
        [-0.127, 1.038, -1.471],
        [0.36, 1.041, z],
        [x, 1.126, z],
        [x, 1.342, z],
      ],
      0.076,
      14,
    ),
    0x5c5853,
  )
  add(
    pipe(
      [
        [x, 2.504, z],
        [x, 2.921, z],
        [x + 0.008, 3.073, z],
        [x + 0.061, 3.147, z],
        [x + 0.168, 3.184, z],
        [0.84, 3.209, z],
      ],
      0.067,
      22,
    ),
  )
  add(rod([x, 2.773, z], [x, 2.801, z], 0.073, 24), strap)
  add(box([x, 2.787, -1.392], [0.044, 0.026, 0.143]), strap)
  add(rod([x, 2.567, z], [x, 2.593, z], 0.074, 22), 0x8c877f)
  // Загнутая насадка с открытым срезом и внутренней стенкой.
  const tip = (profile, c) =>
    add(
      turned(profile, 28)
        .rotateZ(-Math.PI / 2 + 0.208)
        .translate(0.798, 3.199, z),
      c,
    )
  tip(
    [
      [0, 0.065],
      [0.014, 0.083],
      [0.34, 0.083],
      [0.346, 0.08],
      [0.346, 0.051],
    ],
    0xb1aba1,
  )
  tip(
    [
      [0.346, 0.051],
      [0.345, 0.046],
      [0.109, 0.046],
      [0.109, 0],
    ],
    0x262527,
  )
}
function reservoir(w) {
  const n = w.node('Reservoir')
  const add = (g, c, m = w.trim) => w.paint(n, m, c, g)
  const y = 1.838,
    z = -1.863
  add(
    turned(
      [
        [-0.287, 0],
        [-0.28, 0.079],
        [-0.26, 0.097],
        [0.129, 0.097],
        [0.151, 0.081],
        [0.156, 0],
      ],
      20,
    )
      .rotateZ(-Math.PI / 2)
      .translate(0, y, z),
    0xd6cbb6,
  )
  add(rod([-0.064, 1.926, z], [-0.064, 1.958, z], 0.035, 12), graphite)
  for (const x of [-0.17, 0.043]) {
    add(rod([x - 0.014, y, z], [x + 0.014, y, z], 0.1, 20), strap, w.metal)
    add(box([x, 1.713, z], [0.044, 0.053, 0.281]), 0x393e3f, w.metal)
    add(box([x, 1.451, -1.743], [0.047, 0.52, 0.058]), 0x373c3c, w.metal)
  }
  add(
    pipe(
      [
        [-0.102, 1.834, -1.949],
        [-0.172, 1.808, -2.022],
        [-0.208, 1.692, -2.045],
        [-0.179, 1.437, -2.083],
      ],
      0.014,
    ),
    0x48677f,
  )
  add(
    pipe(
      [
        [-0.27, 1.8, z],
        [-0.39, 1.732, z],
        [-0.514, 1.475, -1.812],
        [-0.709, 1.381, -1.78],
      ],
      0.022,
    ),
    rubber,
  )
}
// Площадки, складные секции лестниц и крепления к передней стенке кунга.
function ladders(w) {
  const node = w.node('Ladders')
  const add = (g, c = 0x51bc33, m = w.trim) => w.paint(node, m, c, g)
  for (const s of sides) {
    const x = -0.04 + s * 1.194,
      reach = s > 0 ? 0.36 : 0.254
    for (const z of [-1.636, -1.364]) {
      add(box([x, 2.143, z], [0.036, 1.803, 0.032]))
      add(box([x - (s * reach) / 2, 3.027, z], [reach, 0.035, 0.032]))
      add(box([x - s * reach, 2.86, z], [0.031, 0.356, 0.029]))
      add(box([x + s * 0.03, 1.623, z], [0.021, 1.069, 0.033]))
      for (const h of [1.318, 2.066]) {
        add(rod([x, h, z], [x + s * 0.046, h, z], 0.025, 10))
        add(rod([x + s * 0.046, h, z], [x + s * 0.054, h, z], 0.013, 6), steel, w.metal)
      }
    }
    for (let i = 0; i < 10; i++) {
      const dx = i < 5 ? 0.03 : 0
      const rung = box([x + s * dx, 1.106 + i * 0.213, -1.5], [0.027, 0.025, 0.272])
      // Обе торцевые грани верхних ступеней спрятаны в тетивах.
      if (i >= 5) rung.setIndex(Array.from(rung.index.array.slice(0, 24)))
      add(rung)
    }
    for (const h of [1.35, 2.06, 2.715]) {
      add(box([x - (s * reach) / 2, h, -1.364], [reach, 0.037, 0.038]))
      add(box([x - s * reach, h, -1.47], [0.036, 0.036, 0.295]))
      add(box([x - s * reach, h, -1.334], [0.086, 0.113, 0.028]))
    }
  }
  for (const s of sides) {
    for (const y of [1.391, 1.963, 2.557, 2.924])
      add(
        rod([-0.04 + s * 1.173, y, -1.322], [-0.04 + s * 1.173, y, -1.38], 0.009, 6),
        steel,
        w.metal,
      )
    add(box([-0.04 + s * 1.145, 2.117, -1.354], [0.073, 1.61, 0.058]))
  }
  add(box([-0.443, 1.793, -1.441], [0.388, 0.619, 0.232]), 0xa6a7a5, w.metal)
  add(box([-0.443, 1.793, -1.569], [0.398, 0.624, 0.028]), 0xc0c1ba)
  add(box([-0.577, 1.789, -1.59], [0.017, 0.089, 0.024]), graphite)
  add(
    pipe(
      [
        [-0.549, 1.528, -1.52],
        [-0.566, 1.431, -1.612],
        [-0.659, 1.429, -1.713],
        [-0.689, 1.424, -1.882],
        [-0.805, 1.414, -1.925],
        [-0.932, 1.437, -1.833],
        [-0.932, 1.453, -1.682],
        [-0.937, 1.464, -1.332],
      ],
      0.009,
    ),
    0x237eb6,
  )
}
export async function behindCab(w) {
  ladders(w)
  intake(w)
  reservoir(w)
  await exhaust(w)
}
