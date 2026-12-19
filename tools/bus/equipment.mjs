import { anthracite } from './finish.mjs'
import { noseDepth } from './nose.mjs'
import { rear } from './rear.mjs'
import * as T from 'three'
import { box, panel, pipe, rod, sides } from '../moskvich/parts.mjs'
const black = 0x141820,
  steel = 0x929193,
  silver = 0xdde1e0
const transport = [414, 133, 138, 165]

function wiper(add, side) {
  // На фото анфас слева находится вход (+X), его щётка лежит выше водительской.
  const height = side > 0 ? 1.62 : 1.465
  const point = (x, y, d) => [side * x, y, noseDepth(x, y) - d]
  const pivot = point(0.96, 1.288, 0.057)
  const joint = point(0.89, T.MathUtils.lerp(1.288, height, 0.17), 0.06)
  const elbow = point(0.556, height - 0.007, 0.048)
  add(rod(point(0.96, 1.288, -0.01), pivot, 0.036, 10))
  add(rod(pivot, joint, 0.021, 6))
  add(rod(joint, elbow, 0.025, 10, 0.012))
  add(rod(elbow, point(0.16, height, 0.041), 0.011, 6))
  add(box(point(0.16, height, 0.033), [0.081, 0.033, 0.044], 0, side * 0.036), 0x303439)

  // От центрального зажима щётка сужается к концам и огибает стекло.
  const blade = new T.CylinderGeometry(1, 1, 2, 6, 6)
  const p = blade.attributes.position
  for (let i = 0; i < p.count; i++) {
    const t = p.getY(i)
    const radius = 0.013 - 0.008 * Math.abs(t)
    const x = side * 0.16 + 0.52 * t
    const y = height - 0.014 * t * t - radius * p.getX(i)
    p.setXYZ(i, x, y, noseDepth(x, y) - 0.003 - radius * (1 - p.getZ(i)))
  }
  blade.computeVertexNormals()
  add(blade, 0x1d2125)
}

export function equipment(w) {
  const b = w.body,
    beam = w.node('Beam'),
    thermal = w.node('Thermal'),
    camera = w.node('Camera'),
    eyes = w.node('Survey'),
    awn = w.node('Canopy')
  const add = (g, c = black, m = w.frame, n = b) => w.paint(n, m, c, g)
  const led = w.surface('Amber LED', 0.16, 0.06).setEmissiveFactor([1, 0.32, 0.009])
  const flash = w.animation('Beacons')
  // Балка с отдельными секциями под прозрачными колпаками.
  add(panel([0, 3.673, -6.478], [0.735, 0.13, 0.365], 0.037), black, w.frame, beam)
  add(panel([0, 3.719, -6.49], [0.759, 0.119, 0.306], 0.049), black, w.frame, beam)
  add(panel([0, 3.825, -6.504], [1.22, 0.147, 0.38], 0.07, 0.042), 0x31343b, w.shell, beam)
  for (const s of sides) {
    const on = [1, 1, 1],
      off = [0.0001, 0.0001, 0.0001],
      a = s < 0 ? 0.06 : 0.56
    const beacon = w.node(s < 0 ? 'BeaconLeft' : 'BeaconRight').setScale(off)
    flash(
      beacon,
      'scale',
      [
        [0, off],
        [a, on],
        [a + 0.11, off],
        [a + 0.176, on],
        [a + 0.3, off],
        [1, off],
      ],
      'STEP',
    )
    for (const end of sides) {
      add(
        panel([s * 0.469, 3.823, -6.504 + end * 0.185], [0.29, 0.126, 0.04], 0.041),
        0x55595b,
        w.glass,
        beam,
      )
      for (let j = 0; j < 5; j++)
        add(
          box([s * (0.355 + 0.056 * j), 3.824, -6.504 + end * 0.209], [0.05, 0.092, 0.01]),
          0xffbd18,
          led,
          beacon,
        )
    }
    // Дуга зеркала идёт вперёд за габарит маски, отражатели обращены к водителю.
    const arm = new T.TubeGeometry(
      new T.CatmullRomCurve3(
        [
          [1.212, 3.048, -6.344],
          [1.333, 3.085, -6.624],
          [1.43, 3.079, -7.238],
          [1.45, 3.066, -7.474],
          [1.461, 3.006, -7.567],
          [1.47, 2.902, -7.59],
        ].map(([x, y, z]) => new T.Vector3(s * x, y, z)),
      ),
      22,
      0.06,
      12,
    )
    add(arm)
    add(panel([s * 1.5, 2.707, -7.59], [0.251, 0.538, 0.201], 0.11, 0.049, 0, s * 0.164, s * 0.103))
    for (const [y, h] of [
      [2.787, 0.318],
      [2.544, 0.132],
    ])
      add(
        panel(
          [s * (1.516 - (y - 2.707) * 0.103), y, -7.494],
          [0.198, h, 0.011],
          0.043,
          0.003,
          0,
          s * 0.164,
          s * 0.103,
        ),
        0xbbcfd5,
        w.metal,
      )
    wiper(add, s)
    // Секции повторяют радиус обода маски. Размеры задаются в плоскости XY.
    const wrap = (g, depth, tint, material) => {
      const p = g.attributes.position
      for (let j = 0; j < p.count; j++) {
        const x = p.getX(j),
          y = p.getY(j)
        const z = noseDepth(x, y)
        p.setXYZ(j, s * x, y, z + depth + p.getZ(j))
      }
      g.computeVertexNormals()
      add(g, tint, material)
    }
    const patch = (points, d, offset, color, mat) => {
      const shape = new T.Shape(points.map(([x, y]) => new T.Vector2(x, y)))
      const g = new T.ExtrudeGeometry(shape, { depth: d, bevelEnabled: false })
      wrap(g, -offset, color, mat)
    }
    const blackFace = 0x0d1114
    patch(
      [
        [0.786, 0.512],
        [0.849, 0.746],
        [1.23, 0.846],
        [1.212, 0.587],
        [1.159, 0.495],
        [0.869, 0.483],
      ],
      0.041,
      0.033,
      anthracite,
      w.satin,
    )
    patch(
      [
        [0.802, 0.52],
        [0.855, 0.727],
        [1.205, 0.804],
        [1.187, 0.592],
        [1.146, 0.518],
        [0.874, 0.507],
      ],
      0.035,
      0.051,
      blackFace,
      w.gloss,
    )
    patch(
      [
        [0.837, 0.707],
        [0.853, 0.736],
        [1.064, 0.796],
        [1.239, 0.856],
        [1.236, 0.8],
        [1.057, 0.755],
      ],
      0.046,
      0.048,
      0x0a0c11,
      w.gloss,
    )
    // Продолжение чёрного пояса до касательной с бортом.
    const brow = new T.PlaneGeometry(1, 1, 14, 2)
    const rim = brow.attributes.position
    for (let i = 0; i < rim.count; i++) {
      const t = rim.getX(i) + 0.5
      const x = 1.275 * Math.sin(T.MathUtils.lerp(1.11, Math.PI / 2, t))
      const y = T.MathUtils.lerp(
        0.742 - 0.085 * t,
        0.73 + 0.156 * (x / 1.275) ** 4,
        0.5 + rim.getY(i),
      )
      rim.setXYZ(i, x, y, -0.002)
    }
    wrap(brow, -0.002, blackFace, w.gloss)
    for (let j = 0; j < 2; j++) {
      const x = 0.927 + j * 0.114
      wrap(rod([x, 0.631, 0], [x, 0.631, -0.018], 0.051, 18), -0.05, 0x9ea0a2, w.metal)
      wrap(rod([x, 0.631, 0], [x, 0.631, -0.007], 0.044, 18), -0.066, 0x48515b, w.glass)
      wrap(rod([x, 0.631, 0], [x, 0.631, -0.004], 0.031, 18), -0.073, 0xb1bfc9, w.metal)
    }
    wrap(
      pipe(
        [
          [0.814, 0.524, 0],
          [0.963, 0.532, 0],
          [1.127, 0.541, 0],
          [1.163, 0.581, 0],
          [1.17, 0.616, 0],
        ],
        0.011,
      ),
      -0.059,
      0xc8c7c1,
      w.glass,
    )
    wrap(
      pipe(
        [
          [0.801, 0.527, 0],
          [0.842, 0.676, 0],
          [0.867, 0.696, 0],
          [1.144, 0.724, 0],
          [1.199, 0.74, 0],
        ],
        0.009,
      ),
      -0.058,
      0xcacdd2,
      w.metal,
    )
    wrap(rod([1.051, 0.335, 0.014], [1.051, 0.335, -0.011], 0.057, 18), -0.01, 0x23252a, w.trim)
    wrap(rod([1.051, 0.335, 0], [1.051, 0.335, -0.005], 0.04, 18), -0.021, 0x8391a1, w.glass)
    // Хром повторяет выпуклость панели под эмблемой.
    const trim = new T.PlaneGeometry(1, 1, 24, 2)
    const points = trim.attributes.position
    for (let i = 0; i < points.count; i++) {
      const t = points.getX(i) + 0.5
      const f = points.getY(i) + 0.5
      const x = 0.07 + t * (0.74 + 0.051 * f)
      const upper = 0.926 + 0.025 * t * t
      const lower = 0.863 + 0.039 * t - 0.046 * (1 - T.MathUtils.smoothstep(t, 0, 0.115))
      points.setXYZ(i, x, T.MathUtils.lerp(lower, upper, f), -0.01 * Math.sin(f * Math.PI))
    }
    wrap(trim, -0.016, 0xecefef, w.metal)
    wrap(
      pipe(
        [
          [0.588, 0.312, 0],
          [0.718, 0.509, 0],
          [0.831, 0.729, 0],
          [0.932, 0.963, 0],
        ],
        0.007,
      ),
      -0.01,
      blackFace,
      w.frame,
    )
    patch(
      [
        [0.689, 0.462],
        [0.817, 0.724],
        [0.85, 0.735],
        [0.787, 0.481],
      ],
      0.038,
      0.033,
      anthracite,
      w.satin,
    )
    for (const z of [-3.28, 1.335, 5.75]) {
      add(rod([s * 1.155, 3.515, z], [s * 1.251, 3.57, z], 0.052, 12), 0x404044, w.metal, eyes)
      add(rod([s * 1.223, 3.574, z], [s * 1.278, 3.574, z], 0.069, 16), black, w.frame, eyes)
      add(new T.SphereGeometry(0.052, 12, 8).translate(s * 1.28, 3.574, z), 0x172935, w.glass, eyes)
    }
  }
  // Трапеция утоплена в маску по краям и выходит вперёд под шильдиком.
  const grille = new T.PlaneGeometry(1, 1, 36, 8)
  const pos = grille.attributes.position
  for (let i = 0; i < pos.count; i++) {
    const t = pos.getY(i) + 0.5
    const x = -2 * pos.getX(i) * (0.613 + 0.227 * t)
    const y = 0.326 + 0.41 * t - 0.012 * (1 - t) * x * x
    pos.setXYZ(i, x, y, noseDepth(x, y) - 0.022)
  }
  grille.computeVertexNormals()
  add(grille, 0x080a0b, w.gloss)
  for (const y of [0.712, 0.69, 0.425]) {
    const width = y < 0.5 ? 0.636 : 0.771
    add(
      pipe(
        Array.from({ length: 13 }, (_, i) => {
          const x = (i / 6 - 1) * width
          return [x, y, noseDepth(x, y) - 0.026]
        }),
        0.006,
      ),
      0x212327,
      w.frame,
    )
  }
  w.printMan(b, [0, 0.603, -7.232], 0.532, Math.PI)
  w.print(b, [0, 1.16, -7.213], 0.208, Math.PI, transport)
  w.print(b, [0, 0.874, -7.239], 0.158, Math.PI, [187, 685, 117, 81])
  add(panel([0, 0.283, -7.236], [0.545, 0.151, 0.034], 0.014))
  w.print(b, [0, 0.283, -7.254], 0.509, Math.PI)
  rear(w)
  // Неповоротная в приложении камера на отдельном основании с вилкой.
  const part = (g, c = silver, m = w.shell) => add(g, c, m, camera)
  const x = -0.768,
    z = 6.919
  camera.setTranslation([0, 0.276, 0])
  part(rod([x, 2.43, z], [x, 2.939, z], 0.113, 24), 0x494950, w.metal)
  for (const y of [2.737, 2.923, 2.984])
    part(rod([x, y - 0.012, z], [x, y + 0.012, z], 0.122, 24), black, w.trim)
  part(rod([x, 2.923, z], [x, 3.027, z], 0.101, 24))
  part(panel([x, 3.057, z], [0.2, 0.116, 0.216], 0.037))
  for (const s of sides) {
    part(box([x + s * 0.094, 3.176, z], [0.036, 0.274, 0.143]))
    part(rod([x + s * 0.047, 3.294, z], [x + s * 0.124, 3.294, z], 0.052, 16), 0xbec1bc)
    part(rod([x + s * 0.124, 3.294, z], [x + s * 0.132, 3.294, z], 0.029, 12), 0x51535b, w.metal)
  }
  part(rod([x, 3.297, 6.813], [x, 3.297, 7.079], 0.09, 24))
  part(rod([x, 3.297, 7.076], [x, 3.297, 7.107], 0.097, 24), 0x2a2c31, w.frame)
  part(rod([x, 3.297, 7.108], [x, 3.297, 7.126], 0.072, 24), 0x132537, w.glass)
  part(rod([x, 3.297, 7.127], [x, 3.297, 7.132], 0.047, 20), 0x253847, w.glass)
  part(box([x, 3.388, 6.995], [0.187, 0.013, 0.287]), 0xd9d8d6)
  thermal.setTranslation([0, -0.07, 0.136])
  add(box([0, 3.514, -6.844], [0.178, 0.107, 0.232]), 0x1e2022, w.trim, thermal)
  add(box([0, 3.49, -6.938], [0.201, 0.13, 0.142]), 0x292a30, w.trim, thermal)
  add(panel([0, 3.497, -6.976], [0.161, 0.205, 0.135], 0.067), black, w.frame, thermal)
  add(rod([0, 3.482, -7.023], [0, 3.482, -7.086], 0.055, 20), 0x19314b, w.glass, thermal)
  add(rod([1.173, 3.729, -3.014], [1.173, 3.729, 1.002], 0.072, 14), steel, w.metal, awn)
  for (const z of [-3.015, 1.003])
    add(rod([1.173, 3.729, z - 0.029], [1.173, 3.729, z + 0.029], 0.079, 16), 0x262932, w.trim, awn)
  add(box([1.234, 3.68, -1.006], [0.027, 0.049, 3.937]), 0xbfc1bf, w.metal, awn)
  for (const z of [-2.779, -0.906, 0.8])
    add(box([1.122, 3.666, z], [0.186, 0.142, 0.071]), black, w.frame, awn)
}
