import * as T from 'three'
import { box, panel, pipe, rod, sides, tau } from '../moskvich/parts.mjs'
import { salonMaps } from './atlas.mjs'
const black = 0x20232b,
  grey = 0x676978,
  liner = 0xc5c3c0,
  silver = 0xd4d8de,
  wood = 0x473432
const half = Math.PI / 2
function chair(w, n, x, y, z, angle, driver = false) {
  const add = (g, c, m = w.trim) => w.paint(n, m, c, g.rotateY(angle).translate(x, y, z))
  const surface = (cx, cy, cz, a, b, rx = 0) => {
    const pos = new T.Vector3(cx, cy, cz)
      .applyAxisAngle(new T.Vector3(0, 1, 0), angle)
      .add(new T.Vector3(x, y, z))
    w.face(n, pos.toArray(), [a, b], angle + Math.PI, 2, rx)
  }
  add(box([0, 0.146, 0], [0.263, 0.29, 0.269]), black)
  add(box([0, 0.044, 0], [0.399, 0.071, 0.38]), grey, w.metal)
  add(panel([0, 0.347, 0], [0.496, 0.136, 0.493], 0.065, 0), black)
  add(panel([0, 0.414, 0], [0.431, 0.052, 0.424], 0.024, 0), grey)
  surface(0, 0.442, 0, 0.37, 0.391, half)
  add(panel([0, 0.78, 0.228], [0.49, 0.882, 0.132], 0.096, 0.006, 0.097), black)
  add(panel([0, 0.782, 0.153], [0.421, 0.722, 0.052], 0.069, 0, 0.097), grey)
  surface(0, 0.738, 0.12, 0.362, 0.511, 0.097)
  add(panel([0, 1.079, 0.131], [0.397, 0.253, 0.106], 0.086, 0.008, 0.097), 0x2f303a)
  for (const s of sides) {
    add(box([0.228 * s, 0.524, 0.048], [0.047, 0.189, 0.057]), grey)
    add(box([0.228 * s, 0.608, -0.016], [0.055, 0.052, 0.259]), black)
    add(box([s * 0.207, 0.681, 0.105], [0.045, 0.493, 0.063], 0.104), 0x323640)
    if (driver) add(rod([s * 0.199, 0.28, 0.02], [s * 0.199, 0.34, 0.02], 0.019), silver)
  }
}
function cockpit(w) {
  const n = w.node('Cockpit')
  const add = (g, c = black, m = w.trim, node = n) => w.paint(node, m, c, g)
  chair(w, n, -0.635, 0.847, -5.758, 0, true)
  add(box([-0.456, 0.746, -6.022], [1.488, 0.187, 1.827]), 0x474852)
  for (const x of [-0.797, -0.536]) {
    add(box([x, 0.931, -6.488], [0.109, 0.041, 0.163], -0.326), black)
    for (let j = 0; j < 5; j++)
      add(box([x, 0.975 - 0.009 * j, -6.435 - 0.026 * j], [0.11, 0.008, 0.009], -0.326), grey)
  }
  // Консоль огибает водителя, приборный щиток с двумя шкалами.
  add(panel([-0.058, 1.414, -6.803], [2.096, 0.493, 0.362], 0.115, 0.021), 0x424753)
  add(panel([-0.297, 1.154, -6.868], [1.601, 0.559, 0.245], 0.103, 0.019), 0x393e4c)
  add(panel([-1.11, 1.193, -5.919], [0.643, 0.372, 0.197], 0.087, 0.012, 0, half), 0x343b48)
  for (let j = 0; j < 6; j++)
    add(box([-1.07, 1.377, -6.169 + 0.059 * j], [0.054, 0.027, 0.039]), black)
  for (const x of [-0.304, 0.175]) {
    add(rod([x, 1.651, -6.536], [x, 1.651, -6.491], 0.057, 20), silver, w.metal)
    add(rod([x, 1.651, -6.489], [x, 1.651, -6.481], 0.049, 20), black, w.frame)
    for (let k = -2; k < 3; k++)
      add(box([x, 1.65 + 0.014 * k, -6.478], [0.075, 0.005, 0.009]), 0x5d616b)
  }
  for (let j = 0; j < 3; j++) {
    add(
      rod([-0.162 + 0.075 * j, 1.431, -6.643], [-0.162 + 0.075 * j, 1.431, -6.585], 0.031, 18),
      grey,
      w.metal,
    )
    add(rod([-0.162 + 0.075 * j, 1.431, -6.585], [-0.162 + 0.075 * j, 1.431, -6.571], 0.028, 18))
  }
  for (const s of sides) {
    add(rod([-0.635, 1.606, -6.361], [-0.635 + s * 0.232, 1.628, -6.36], 0.011))
    add(rod([-0.635 + s * 0.189, 1.624, -6.36], [-0.635 + s * 0.251, 1.634, -6.36], 0.017))
  }
  add(box([0.658, 1.527, -6.613], [0.56, 0.017, 0.024]), silver, w.metal)
  add(box([0.671, 1.319, -6.619], [0.448, 0.153, 0.015]), 0x3c414c)
  for (let j = 0; j < 5; j++)
    add(box([0.66, 1.284 + 0.017 * j, -6.609], [0.328, 0.007, 0.01]), black)

  add(panel([-0.43, 1.638, -6.633], [1.428, 0.278, 0.187], 0.078, 0.011, -0.23))
  add(panel([-0.642, 1.699, -6.569], [0.575, 0.221, 0.103], 0.09, 0.009, -0.25), 0x343745)
  for (const cx of [-0.812, -0.469]) {
    add(new T.TorusGeometry(0.081, 0.005, 5, 32).translate(cx, 1.699, -6.493), silver, w.metal)
    add(rod([cx, 1.699, -6.517], [cx, 1.699, -6.494], 0.08, 32), 0x11151b)
    for (let j = 0; j < 23; j++) {
      const a = 2.3 - j * 0.207
      add(
        box([0, 0.066, 0], [0.0024, j % 3 === 0 ? 0.016 : 0.009, 0.003], 0, 0, a)
          .rotateZ(0)
          .translate(cx - 0.066 * Math.sin(a), 1.633 + 0.066 * Math.cos(a), -6.49),
        j < 4 ? 0xf78e63 : liner,
      )
    }
    add(rod([cx, 1.697, -6.485], [cx - 0.048, 1.658, -6.485], 0.003), 0xfa513e)
  }
  w.face(n, [-0.638, 1.701, -6.489], [0.12, 0.071], 0, 1)
  for (let i = 0; i < 6; i++)
    for (let j = 0; j < 3; j++) {
      add(
        box([-0.132 + i * 0.048, 1.571 + 0.049 * j, -6.514], [0.04, 0.039, 0.025]),
        i === 3 && j === 0 ? 0xb73728 : 0x3e414a,
      )
      add(
        box([-0.132 + i * 0.048, 1.574 + 0.049 * j, -6.499], [0.014, 0.003, 0.006]),
        i === 0 ? 0x99beaf : 0xc2c5ca,
      )
    }
  add(rod([-0.635, 1.335, -6.469], [-0.635, 1.684, -6.301], 0.074, 20), 0x353639)
  const wheel = (g, c = black, m = w.trim) => add(g.rotateX(-Math.atan2(1, 0.48)), c, m, w.rim)
  wheel(new T.TorusGeometry(0.222, 0.018, 10, 52), 0x22232c)
  wheel(panel([0, 0, 0], [0.225, 0.131, 0.062], 0.054, 0.006))
  for (const a of [-1.57, 1.57, Math.PI]) {
    wheel(box([0, 0.148, -0.007], [0.062, 0.137, 0.03]).rotateZ(a))
    wheel(box([0, 0.15, 0.011], [0.046, 0.094, 0.009]).rotateZ(a), grey, w.metal)
    for (let k = 0; k < 3; k++)
      wheel(box([0, 0.13 + 0.02 * k, 0.018], [0.032, 0.013, 0.008]).rotateZ(a))
  }
  wheel(panel([0, 0, 0.034], [0.084, 0.044, 0.009], 0.013, 0), silver, w.metal)
  add(
    pipe(
      [
        [0.342, 1.451, -6.58],
        [0.432, 1.478, -6.529],
        [1.004, 1.478, -6.528],
        [1.084, 1.383, -6.565],
      ],
      0.016,
    ),
    silver,
    w.metal,
  )
  add(box([0, 3.292, -6.51], [2.148, 0.234, 0.156]), black)
  add(box([-0.045, 3.172, -6.69], [0.512, 0.166, 0.089]))
  add(panel([-0.044, 3.172, -6.64], [0.477, 0.135, 0.016], 0.03, 0), grey, w.metal)
  for (const x of [-1.091, 0.983]) add(box([x, 2.461, -5.49], [0.15, 1.764, 0.144]), liner)
  add(box([0, 3.151, -6.018], [2.378, 0.284, 1.034]), 0x484b4f)
  for (const s of sides)
    add(box([s * 0.758, 2.346, -5.327], [0.933, 1.916, 0.061]), 0xffffff, w.pane)
  for (const s of sides) add(box([s * 0.318, 2.374, -5.339], [0.044, 1.974, 0.061]))
  for (let j = 0; j < 3; j++)
    add(box([-0.046, 0.911 + j * 0.213, -5.689 + 0.201 * j], [0.58, 0.226, 0.221]), 0x56545a)
}
function consoleTable(w, n, x, y, z, angle) {
  const add = (g, c = black, m = w.trim) => w.paint(n, m, c, g.rotateY(angle).translate(x, y, z))
  add(box([0, 0.024, 0], [0.405, 0.035, 0.273]))
  add(panel([0, 0.173, -0.126], [0.408, 0.268, 0.024], 0.022, 0, -0.116))
  const pos = new T.Vector3(0, 0.173, -0.111)
    .applyAxisAngle(new T.Vector3(0, 1, 0), angle)
    .add(new T.Vector3(x, y, z))
  w.face(n, pos.toArray(), [0.379, 0.228], angle, 0, -0.116)
  for (let i = 0; i < 12; i++)
    for (let j = 0; j < 4; j++)
      add(box([-0.164 + i * 0.03, 0.044, -0.074 + j * 0.028], [0.026, 0.006, 0.024]), 0x636771)
  add(box([0, 0.045, 0.086], [0.129, 0.003, 0.065]), 0x494d56)
}

// Лицевая сторона щитка в открытом шкафу. В плоскости панели +X вправо, +Y вверх.
// Положение приборов по панораме, без подписей и показаний на экранах.
function instrumentPanel(w, node) {
  const put = (shape, color, material = w.trim) =>
    w.paint(node, material, color, shape.rotateY(half).translate(-0.4, 2.991, 1.314))
  const housing = (x, y, width, height, depth = 0.012) =>
    put(box([x, y, depth / 2], [width, height, depth]), 0x191b21, w.frame)
  const face = (x, y, z, width, height, color) =>
    put(new T.PlaneGeometry(width, height).translate(x, y, z), color)
  const disc = (x, y, z, r, color, segments = 10) =>
    put(new T.CircleGeometry(r, segments).translate(x, y, z), color)
  const dark = 0x10131a
  put(box([0, 0, -0.024], [0.564, 0.418, 0.048]), 0xc3c6c5)

  // Слева один высокий корпус с цветными полями над круглой ручкой.
  put(panel([-0.163, 0.08, 0.009], [0.208, 0.206, 0.018], 0.011, 0), black, w.frame)
  face(-0.171, 0.126, 0.019, 0.152, 0.085, 0xd1d3cb)
  for (const [i, color] of [0xb9604b, 0x547584, 0x47827e, 0x5f888f, 0x848682].entries())
    face(
      -0.219 + (i % 3) * 0.048,
      i < 3 ? 0.145 : 0.105,
      0.0196,
      0.04,
      i < 3 ? 0.033 : 0.024,
      color,
    )
  put(rod([-0.18, 0.033, 0.018], [-0.18, 0.033, 0.029], 0.028, 16, 0.024), 0x343842)
  for (const x of [-0.223, -0.137]) disc(x, 0.063, 0.019, 0.01, 0x42454a)

  // Два одинаковых блока по центру. Правый край частично перекрыт на панораме.
  for (const y of [0.132, 0.021]) {
    housing(0.071, y, 0.198, 0.1)
    for (const x of [-0.007, 0.149])
      for (const s of sides) {
        disc(x, y + s * 0.024, 0.013, 0.01, 0x969da4)
        disc(x, y + s * 0.024, 0.0136, 0.005, black, 8)
      }
  }
  face(0.071, 0.145, 0.013, 0.104, 0.056, 0x93abb7)
  face(0.071, 0.034, 0.013, 0.104, 0.056, dark)
  housing(0.225, 0.077, 0.091, 0.21, 0.02)
  disc(0.222, 0.136, 0.021, 0.032, 0x404750, 16)
  for (const [i, c] of [0xc2944d, 0xb84b3c, 0x59689e].entries())
    put(new T.RingGeometry(0.019, 0.029, 5, 1, i * 1.31, 1.31).translate(0.222, 0.136, 0.022), c)
  for (const y of [0.048, 0.018])
    for (const x of [0.2, 0.223, 0.246]) disc(x, y, 0.021, 0.005, grey, 8)

  // Нижний ряд с красной клавишей и круглым прибором в ободке.
  housing(-0.15, -0.122, 0.2, 0.084)
  face(-0.15, -0.122, 0.013, 0.184, 0.068, 0x434752)
  face(-0.15, -0.122, 0.0136, 0.177, 0.061, dark)
  for (let i = 0; i < 4; i++)
    put(
      box([-0.201 + i * 0.038, -0.132, 0.018], [0.027, 0.023, 0.012]),
      i === 1 ? 0xd34d37 : 0x34383e,
    )
  const x = 0.072,
    y = -0.118
  put(rod([x, y, 0], [x, y, 0.015], 0.05, 24, 0.047), black, w.frame)
  disc(x, y, 0.016, 0.043, 0x434c53, 24)
  face(x, y + 0.005, 0.017, 0.055, 0.022, dark)
  for (const s of [-1, 0, 1]) disc(x + s * 0.014, y - 0.022, 0.017, 0.005, 0x91989f)
  face(x, -0.188, 0.001, 0.204, 0.033, 0x93989b)
  housing(0.251, -0.12, 0.046, 0.114)
  face(0.251, -0.107, 0.013, 0.025, 0.023, grey)
}

export async function interior(w) {
  await salonMaps(w)
  cockpit(w)
  const n = w.node('Saloon'),
    desk = w.node('Desks'),
    galley = w.node('Office'),
    network = w.node('Network'),
    board = w.node('Meeting'),
    wall = w.node('Wall')
  const add = (g, c = black, m = w.trim, node = n) => w.paint(node, m, c, g)
  // Проём средней лестницы проходит через настил. Световой плафон
  // и парные шкафы идут вдоль прохода над столами.
  for (const [x, width, a, b] of [
    [0, 2.411, -5.151, 0.289],
    [-0.488, 1.43, 0.289, 1.26],
    [0, 2.411, 1.26, 6.392],
  ]) {
    add(box([x, 1.396, (a + b) / 2], [width, 0.15, b - a]), wood)
    const count = Math.ceil((b - a) / 1.44)
    for (let j = 0; j < count; j++)
      w.face(
        n,
        [x, 1.472, a + ((b - a) * (j + 0.5)) / count],
        [width, (b - a) / count],
        0,
        4,
        -half,
      )
  }
  for (const s of sides) {
    for (const [a, b] of s > 0
      ? [
          [-5.151, 0.276],
          [1.279, 6.31],
        ]
      : [[-5.151, 6.31]]) {
      add(box([1.198 * s, 1.832, (a + b) / 2], [0.044, 0.792, b - a]), grey)
      add(box([1.195 * s, 2.224, (a + b) / 2], [0.06, 0.045, b - a]), black)
    }
    add(box([s * 0.821, 3.292, -2.531], [0.69, 0.294, 5.539]), wood)
    add(box([s * 0.51, 3.126, -1.974], [0.041, 0.016, 6.47]), 0xdedff5, w.strip)
    for (let j = 0; j < 5; j++) {
      w.face(n, [0.471 * s, 3.293, -4.872 + 0.972 * j], [0.954, 0.28], -s * half, 5)
      for (let k = 0; k < 6; k++)
        add(
          box(
            [s * (1.125 + 0.022 * (k % 2)), 2.68, -4.998 + j * 0.701 + 0.085 * k],
            [0.042, 0.912, 0.097],
            0,
            0.22 * (k % 2 ? 1 : -1),
          ),
          0x9999a4,
        )
    }
    // Четыре пары мест, кресла развёрнуты друг к другу.
    for (const z of [-3.964, -1.724]) {
      add(panel([0.774 * s, 2.192, z], [0.811, 0.051, 0.618], 0.094, 0.005), wood, w.trim, desk)
      add(rod([s * 0.844, 1.47, z], [s * 0.844, 2.18, z], 0.05), grey, w.metal, desk)
      for (const side of sides)
        chair(w, desk, 0.787 * s, 1.472, z + side * 0.669, side === 1 ? 0 : Math.PI)
      consoleTable(w, desk, 0.784 * s, 2.218, z, -s * half)
    }
    for (let j = 0; j < 4; j++) {
      const z = 2.548 + j * 0.931
      chair(w, board, s * 0.819, 1.472, z, s * half)
      add(
        panel([s * 1.08, 2.985, z], [0.928, 0.593, 0.058], 0.027, 0, 0, -s * half),
        black,
        w.frame,
        wall,
      )
      w.face(wall, [s * 1.048, 2.985, z], [0.893, 0.553], -s * half, 1)
    }
    add(box([s * 1.155, 2.462, 4.027], [0.09, 1.962, 4.397]), 0x363647)
    add(box([s * 0.757, 2.461, 1.773], [0.875, 1.97, 0.074]), wood)
    add(box([s * 0.318, 2.461, 1.726], [0.038, 1.97, 0.081]), silver, w.metal)
  }
  add(box([0, 3.454, 0.384], [2.339, 0.105, 11.921]), liner)
  for (let i = 0; i < 12; i++) {
    w.face(n, [0, 3.395, -4.807 + i * 0.968], [0.849, 0.949], 0, 3, half)
    for (const s of sides)
      add(box([0.438 * s, 3.392, -4.807 + i * 0.968], [0.016, 0.031, 0.968]), silver, w.metal)
  }
  // Сервисная зона с кофемашиной и связью. Вход к центральному проходу справа.
  for (const [y, h] of [
    [1.808, 0.662],
    [3.046, 0.632],
  ]) {
    add(box([-0.809, y, 0.625], [0.751, h, 2.079]), wood, w.trim, galley)
    for (let i = 0; i < 3; i++) {
      w.face(galley, [-0.431, y, -0.066 + i * 0.684], [0.665, h - 0.024], half, 5)
      add(
        rod([-0.43, y, -0.233 + i * 0.684], [-0.407, y, -0.233 + i * 0.684], 0.031, 12),
        black,
        w.frame,
        galley,
      )
    }
  }
  const counterHeight = 0.086
  const counterTop = 2.213
  const trayHeight = 0.023
  const cupBase = counterTop + trayHeight
  add(
    box([-0.811, counterTop - counterHeight / 2, 0.624], [0.828, counterHeight, 2.087]),
    black,
    w.frame,
    galley,
  )
  add(
    panel([-0.955, counterTop + 0.459 / 2, 0.677], [0.43, 0.459, 0.311], 0.047, 0.004, 0, half),
    black,
    w.shell,
    galley,
  )
  add(box([-0.773, 2.506, 0.666], [0.068, 0.097, 0.288]), silver, w.metal, galley)
  add(
    box([-0.687, counterTop + trayHeight / 2, 0.666], [0.183, trayHeight, 0.274]),
    0x43464e,
    w.metal,
    galley,
  )
  for (const z of [0.6, 0.712])
    add(rod([-0.727, cupBase, z], [-0.727, cupBase + 0.101, z], 0.046, 16), liner, w.trim, galley)
  add(
    rod([-0.834, counterTop, 1.12], [-0.834, counterTop + 0.253, 1.12], 0.086, 16, 0.061),
    silver,
    w.metal,
    galley,
  )
  add(
    pipe(
      [
        [-0.823, counterTop + 0.192, 1.181],
        [-0.814, counterTop + 0.197, 1.249],
        [-0.814, counterTop + 0.062, 1.252],
        [-0.816, counterTop + 0.063, 1.181],
      ],
      0.013,
    ),
    black,
    w.frame,
    galley,
  )
  add(
    rod([-0.834, counterTop + 0.253, 1.12], [-0.834, counterTop + 0.268, 1.12], 0.059, 16),
    black,
    w.frame,
    galley,
  )
  instrumentPanel(w, network)
  add(box([0.801, 1.821, -0.068], [0.76, 0.7, 0.62]), wood, w.trim, galley)
  add(box([0.801, 2.193, -0.068], [0.783, 0.053, 0.648]), grey, w.shell, galley)
  // В нише у второго входа стоит принтер с верхней подачей бумаги.
  add(panel([0.79, 2.295, -0.078], [0.318, 0.152, 0.396], 0.029, 0.003), 0x343640, w.shell, galley)
  add(box([0.765, 2.361, -0.078], [0.229, 0.042, 0.329]), 0x161921, w.frame, galley)
  add(box([0.878, 2.448, -0.079], [0.028, 0.208, 0.271], 0, 0, -0.183), black, w.frame, galley)
  add(box([0.864, 2.463, -0.079], [0.013, 0.216, 0.239], 0, 0, -0.183), 0xededf2, w.trim, galley)
  add(box([0.606, 2.258, -0.08], [0.155, 0.017, 0.278]), 0x23252b, w.trim, galley)
  add(box([0.628, 2.289, -0.08], [0.008, 0.031, 0.311]), black, w.frame, galley)
  for (let i = 0; i < 4; i++)
    add(
      box([0.626, 2.335, 0.044 - 0.025 * i], [0.013, 0.014, 0.017]),
      i ? 0xb5b7bd : 0x5ecb66,
      w.glass,
      galley,
    )
  add(box([0.793, 3.121, -0.003], [0.739, 0.469, 0.558]), 0x98969b, w.trim, galley)
  for (let i = 0; i < 3; i++)
    add(box([0.416, 3.014, -0.161 + 0.154 * i], [0.018, 0.022, 0.094]), black, w.frame, galley)
  add(box([-0.736, 2.432, 0.667], [0.042, 0.157, 0.211]), 0x24272f, w.frame, galley)
  add(rod([-0.741, 2.401, 0.672], [-0.741, 2.35, 0.672], 0.028, 12), 0xbbbdc4, w.metal, galley)
  add(panel([0, 2.187, 4.193], [0.768, 0.072, 3.822], 0.033, 0.007), 0x333743, w.shell, board)
  add(panel([0, 2.229, 4.193], [0.719, 0.014, 3.764], 0.052, 0), 0x454954, w.trim, board)
  for (const s of sides) {
    add(box([s * 0.369, 2.225, 4.193], [0.012, 0.013, 3.672]), 0xefe3cd, w.strip, board)
    for (let i = 0; i < 4; i++) {
      const z = 2.61 + i * 0.922
      add(rod([s * 0.268, 2.246, z], [s * 0.209, 2.364, z + 0.053], 0.006), black, w.frame, board)
      add(
        rod([s * 0.209, 2.364, z + 0.053], [s * 0.195, 2.39, z + 0.064], 0.013),
        black,
        w.frame,
        board,
      )
    }
  }
  for (const z of [2.651, 5.699])
    add(box([0, 1.821, z], [0.307, 0.691, 0.323]), grey, w.metal, board)
  add(box([0, 2.452, 6.281], [2.374, 1.971, 0.21]), 0x272836)
  add(panel([0, 2.638, 6.144], [1.89, 1.029, 0.064], 0.028), black, w.frame, wall)
  w.face(wall, [0, 2.638, 6.106], [1.828, 0.971], Math.PI, 0)
}
