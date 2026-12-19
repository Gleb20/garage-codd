import * as T from 'three'
import { box, panel, pipe, rod, sides } from '../moskvich/parts.mjs'
const black = 0x141820,
  steel = 0x929193,
  silver = 0xdde1e0
const brand = [125, 603, 331, 77]
const codd = [494, 750, 134, 140]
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
  add(panel([0, 3.719, -6.49], [0.759, 0.119, 0.306], 0.049), black, w.frame, beam)
  add(panel([0, 3.825, -6.504], [1.22, 0.147, 0.38], 0.068, 0.011), 0x31343b, w.shell, beam)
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
        0xe57d18,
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
    // Корпуса зеркал, оптические вставки и дворники.
    add(
      pipe(
        [
          [s * 1.202, 3.111, -6.49],
          [s * 1.426, 3.145, -6.912],
          [s * 1.525, 3.143, -7.157],
          [s * 1.526, 3.01, -7.2],
        ],
        0.063,
        10,
      ),
    )
    add(panel([s * 1.53, 2.833, -7.194], [0.238, 0.527, 0.19], 0.105, 0.023, 0, s * 0.164))
    for (const [y, h] of [
      [2.913, 0.318],
      [2.67, 0.132],
    ])
      add(
        panel([s * 1.547, y, -7.098], [0.198, h, 0.011], 0.043, 0.003, 0, s * 0.164),
        0xbbcfd5,
        w.metal,
      )
    const z = s === 1 ? -0.016 : 0
    add(rod([s * 0.966, 1.301, -7.134], [s * 0.561, 1.51 + z, -7.207], 0.018))
    add(rod([s * 0.571, 1.516 + z, -7.211], [s * 0.029, 1.53 + z, -7.223], 0.015))
    add(rod([s * 0.073, 1.382, -7.244], [s * 0.143, 1.421, -7.213], 0.018))
    // Фара и повторитель в углах узкой хромированной рамки.
    add(
      panel(
        [s * 1.049, 0.572, -7.081],
        [0.399, 0.324, 0.117],
        0.088,
        0.014,
        0,
        -s * 0.287,
        s * 0.142,
      ),
      steel,
      w.shell,
    )
    add(
      panel(
        [s * 0.979, 0.623, -7.126],
        [0.446, 0.229, 0.107],
        0.053,
        0.009,
        0,
        -s * 0.174,
        s * 0.117,
      ),
    )
    for (let j = 0; j < 2; j++) {
      const x = 0.899 + j * 0.119
      add(rod([s * x, 0.653, -7.159], [s * x, 0.653, -7.204], 0.056, 20), silver, w.metal)
      add(rod([s * x, 0.653, -7.204], [s * x, 0.653, -7.212], 0.045, 18), 0x97a7b3, w.glass)
    }
    add(
      pipe(
        [
          [s * 0.826, 0.519, -7.225],
          [s * 1.135, 0.542, -7.165],
          [s * 1.156, 0.681, -7.158],
        ],
        0.018,
      ),
      0xff9920,
      w.glass,
    )
    add(rod([s * 1.05, 0.326, -7.172], [s * 1.05, 0.326, -7.184], 0.046, 20), 0x212734, w.glass)
    add(rod([s * 1.05, 0.326, -7.099], [s * 1.05, 0.326, -7.175], 0.055, 16), silver, w.metal)
    add(
      pipe(
        [
          [s * 0.151, 0.862, -7.236],
          [s * 0.841, 0.904, -7.174],
          [s * 1.193, 1.012, -7.066],
        ],
        0.021,
      ),
      silver,
      w.metal,
    )
    add(
      pipe(
        [
          [s * 0.637, 0.298, -7.212],
          [s * 0.846, 0.838, -7.201],
          [s * 1.164, 0.932, -7.083],
        ],
        0.023,
      ),
    )
    add(
      pipe(
        [
          [s * 0.786, 0.466, -7.212],
          [s * 0.885, 0.762, -7.188],
          [s * 1.154, 0.821, -7.141],
        ],
        0.012,
      ),
      silver,
      w.metal,
    )
    add(
      box([s * 0.478, 0.88, -7.203], [0.853, 0.056, 0.029], 0, -s * 0.058, s * 0.046),
      silver,
      w.metal,
    )
    // Задние фонари на углах дополнительного блока.
    add(panel([s * 0.987, 1.01, 7.143], [0.192, 0.82, 0.098], 0.093, 0.009, 0, s * 0.137))
    add(panel([s * 0.981, 1.02, 7.199], [0.149, 0.722, 0.037], 0.069, 0.004), 0x981222, w.glass)
    for (let j = 0; j < 6; j++)
      add(
        box([s * 0.985, 0.731 + j * 0.09, 7.222], [0.112, 0.026, 0.008], 0, 0, s * 0.18),
        0xe42a33,
        w.glass,
      )
    add(box([s * 0.982, 1.291, 7.223], [0.104, 0.063, 0.01]), 0xff9521, w.glass)
    for (const z of [-3.28, 1.335, 5.75]) {
      add(rod([s * 1.223, 3.574, z], [s * 1.278, 3.574, z], 0.069, 16), black, w.frame, eyes)
      add(new T.SphereGeometry(0.052, 12, 8).translate(s * 1.28, 3.574, z), 0x172935, w.glass, eyes)
    }
  }
  // Характерная трапеция под логотипом.
  const grille = new T.Shape(
    [
      [-0.84, 0.766],
      [0.84, 0.766],
      [0.623, 0.28],
      [-0.623, 0.28],
    ].map(([x, y]) => new T.Vector2(-x, y)),
  )
  add(new T.ShapeGeometry(grille).rotateY(Math.PI).translate(0, 0, -7.218))
  w.print(b, [0, 0.586, -7.223], 0.517, Math.PI, brand)
  w.print(b, [0, 1.157, -7.242], 0.208, Math.PI, codd)
  w.print(b, [0, 0.873, -7.228], 0.189, Math.PI, [223, 675, 179, 93])
  for (const [z, y] of [
    [-7.254, 0.324],
    [7.218, 0.664],
  ]) {
    const dir = Math.sign(z)
    add(panel([0, y, z - dir * 0.018], [0.545, 0.151, 0.034], 0.014))
    w.print(b, [0, y, z], 0.509, z > 0 ? 0 : Math.PI)
  }
  add(panel([0, 1.506, 6.937], [2.28, 2.412, 0.427], 0.206, 0.037), steel, w.shell)
  add(panel([0, 1.624, 7.117], [2.113, 2.031, 0.15], 0.241, 0.022))
  for (let i = 0; i < 5; i++)
    add(box([0, 2.413 - i * 0.035, 7.198], [1.64, 0.018, 0.009]), 0x36393d, w.shell)
  w.print(b, [0, 2.094, 7.197], 0.617, 0, brand)
  w.print(b, [0, 1.507, 7.197], 1.317, 0, [85, 125, 715, 185])
  w.skin(b, panel([0, 0.508, 6.969], [2.286, 0.409, 0.443], 0.083, 0.014), 0, 0.837)
  w.skin(b, panel([0, 0.342, 6.968], [2.282, 0.183, 0.464], 0.063, 0.01), 0, 0.745)
  add(box([0, 2.586, 7.172], [0.4, 0.032, 0.066]), 0xbd1023, w.glass)
  for (const x of [-0.89, 0.89])
    for (const y of [0.611, 2.29]) add(rod([x, y, 6.523], [x, y, 6.812], 0.066), 0x56545a, w.metal)
  add(rod([-0.598, 2.645, 6.919], [-0.598, 2.992, 6.919], 0.115, 20), 0x505054, w.metal, camera)
  add(rod([-0.598, 2.911, 6.919], [-0.598, 3.302, 6.919], 0.081, 18), silver, w.shell, camera)
  add(panel([-0.598, 3.303, 6.955], [0.232, 0.177, 0.318], 0.071), silver, w.shell, camera)
  for (const s of sides)
    add(
      rod([-0.598, 3.301, 6.947], [-0.598, 3.301, 6.947 + s * 0.178], 0.072, 20),
      black,
      w.glass,
      camera,
    )
  add(panel([0, 3.497, -6.976], [0.161, 0.205, 0.135], 0.067), black, w.frame, thermal)
  add(rod([0, 3.482, -7.023], [0, 3.482, -7.086], 0.055, 20), 0x19314b, w.glass, thermal)
  add(rod([1.173, 3.729, -3.014], [1.173, 3.729, 1.002], 0.072, 14), steel, w.metal, awn)
  for (const z of [-2.779, -0.906, 0.8])
    add(box([1.122, 3.666, z], [0.186, 0.142, 0.071]), black, w.frame, awn)
}
