import * as T from 'three'
import { outline } from './shell.mjs'
import { V, box, panel, pipe, rod, sides } from './parts.mjs'

// Полости строятся от фактического внешнего контура. Все размеры в метрах.
function strip(a, b, closed = false) {
  const vertices = []
  for (let i = 0; i < a.length - (closed ? 0 : 1); i++) {
    const j = (i + 1) % a.length
    vertices.push(...a[i], ...a[j], ...b[j])
    if (b[i].some((x, k) => x !== b[j][k])) vertices.push(...a[i], ...b[j], ...b[i])
  }
  const g = new T.BufferGeometry().setAttribute(
    'position',
    new T.Float32BufferAttribute(vertices, 3),
  )
  g.computeVertexNormals()
  return g
}
function charge(w) {
  const { Charge, trim, metal, paint, skin } = w
  const socket = w.node('Socket')
  const lip = outline.map(([x, y]) =>
    skin.find(({ uv }) => Math.abs(1024 * uv.x - x) + Math.abs(1024 * uv.y - y) < 0.01).p.toArray(),
  )
  const origin = new V(...Charge.getTranslation()).negate()
  const tab = (g, color = 0x202429) => paint(Charge, trim, color, g.translate(...origin.toArray()))
  const under = lip.map(([x, y, z]) => [
    x + 0.009,
    0.854 + (y - 0.854) * 0.95,
    -1.08 + (z + 1.08) * 0.95,
  ])
  tab(strip(lip, under, true))
  tab(
    strip(
      under,
      under.map(() => [-0.825, 0.85, -1.08]),
      true,
    ),
  )
  for (const y of [0.846, 0.868]) tab(rod([-0.815, y, -1.16], [-0.821, y, -1.21], 0.006))
  const add = (g, c = 0x17181c, m = trim) => paint(socket, m, c, g)
  add(
    strip(
      lip,
      lip.map(([, y, z]) => [-0.752, y, z]),
      true,
    ),
    0x303337,
  )
  add(panel([-0.75, 0.857, -1.073], [0.288, 0.153, 0.015], 0.025, 0.002, 0, -Math.PI / 2))
  // Верхняя часть Type 2 и два нижних контакта постоянного тока.
  const disk = (x, y, z, r, d, col, m = trim, n = 20) =>
    add(rod([x, y, z], [x - d, y, z], r, n), col, m)
  const z = -1.047
  add(panel([-0.774, 0.86, z], [0.105, 0.122, 0.036], 0.026, 0.004, 0, -Math.PI / 2), 0x404449)
  disk(-0.791, 0.877, z, 0.041, 0.01, 0x15181c, trim, 32)
  disk(-0.801, 0.877, z, 0.035, 0.002, 0x474b4f, trim, 32)
  add(panel([-0.799, 0.828, z], [0.074, 0.031, 0.011], 0.014, 0.002, 0, -Math.PI / 2), 0x11151a)
  for (const [dy, dz, r] of [
    [17, -10, 5],
    [17, 10, 5],
    [0, -19, 7],
    [0, 0, 7],
    [0, 19, 7],
    [-17, -10, 7],
    [-17, 10, 7],
    [-49, -17, 11],
    [-49, 17, 11],
  ]) {
    const y = 0.877 + dy * 0.001,
      p = z + dz * 0.001
    disk(-0.802, y, p, r * 0.001, 0.004, 0x090b0e, trim, 12)
    disk(-0.806, y, p, r * 0.00046, 0.002, 0xc3b89c, metal, 10)
    disk(-0.808, y, p, r * 0.00027, 0.0004, 0x15181a, trim, 10)
  }
  add(box([-0.772, 0.863, -1.148], [0.025, 0.075, 0.05]), 0x34383b)
  for (let i = 0; i < 5; i++)
    add(
      box([-0.785, 0.886 - i * 0.011, -1.148], [0.002, 0.005, 0.028]),
      i < 3 ? 0x51bc33 : 0x798187,
    )
  add(rod([-0.77, 0.86, -1.195], [-0.824, 0.86, -1.201], 0.009))
}

function beam(w) {
  const { node, metal, glass, trim, paint, Beam } = w
  const flash = w.animation('Beacons')
  const amber = w.surface('Amber LED', 0.21, 0.06, 0xff8200)
  const white = w.surface('Position LED', 0.21, 0.04, 0xc6deec)
  const optics = node('Cameras')
  for (const s of sides) {
    // Чередующиеся двойные импульсы. Вне клипа диоды остаются под рассеивателями.
    const lights = node(s < 0 ? 'BeaconLeft' : 'BeaconRight', undefined, Beam).setScale([
      0.0001, 0.0001, 0.0001,
    ])
    flash(
      lights,
      'scale',
      Array.from({ length: 11 }, (_, i) => [
        i * 0.09,
        Array(3).fill((s < 0 ? [1, 3] : [6, 8]).includes(i) ? 1 : 0.0001),
      ]),
      'STEP',
    )
    for (const face of sides) {
      const y = 1.756,
        z = 0.592 + face * 0.101
      for (const a of [0.18, 0.363]) {
        paint(Beam, trim, 0x251e19, box([a * s, y, z], [0.132, 0.017, 0.007], -face * 0.62))
        for (let i = 0; i < 7; i++) {
          const x = s * (a + (i - 3) * 0.016)
          paint(
            Beam,
            glass,
            0xdf8a22,
            box([x, y, z + face * 0.004], [0.012, 0.011, 0.005], -face * 0.62),
          )
          paint(
            lights,
            amber,
            0xffdf83,
            box([x, y, z + face * 0.01], [0.015, 0.014, 0.006], -face * 0.62),
          )
        }
      }
      paint(
        lights,
        white,
        0xf5f9ff,
        box([0.377 * s, 1.692, 0.592 + face * 0.148], [0.105, 0.016, 0.004]),
      )
      paint(
        Beam,
        metal,
        0xd3dadb,
        panel([0.377 * s, 1.692, 0.592 + face * 0.14], [0.119, 0.024, 0.01], 0.007),
      )
      // Центральная и угловая оптика с обоймой и глубоко посаженной линзой.
      for (const [x, y, z] of [
        [0.046, 1.71, 0.592 + face * 0.173],
        [0.502, 1.688, 0.592 + face * 0.12],
      ]) {
        const ax = x * s
        paint(optics, trim, 0x17191d, panel([ax, y, z], [0.062, 0.06, 0.021], 0.008))
        for (const [d, r, c, m] of [
          [0.01, 0.023, 0x494e51, metal],
          [0.013, 0.019, 0x070b0e, trim],
          [0.016, 0.014, 0x183754, glass],
          [0.018, 0.009, 0x08111f, glass],
        ]) {
          paint(optics, m, c, rod([ax, y, z + face * d], [ax, y, z + face * (d + 0.003)], r, 14))
        }
        paint(
          optics,
          glass,
          0x78a6b0,
          rod(
            [ax - 0.005, y + 0.006, z + face * 0.019],
            [ax - 0.005, y + 0.006, z + face * 0.022],
            0.0025,
          ),
        )
      }
    }
  }
}

function boot(w) {
  const { node, paint, metal, trim, Lift, Body } = w
  const inset = (g, c = 0x272b30) => paint(Lift, trim, c, g.translate(0, -1.499, -1.595))
  // Глубина накладки и задней панели по поперечным сечениям штатной двери.
  const contour = [
    [0, 0.66, 2.178],
    [0.205, 0.66, 2.17],
    [0.344, 0.66, 2.146],
    [0.474, 0.66, 2.111],
    [0.594, 0.66, 2.07],
    [0.594, 0.73, 2.078],
    [0.594, 0.78, 2.054],
    [0.594, 1, 2.026],
    [0.594, 1.11, 1.94],
    [0.59, 1.195, 1.82],
  ]
  for (const s of sides) {
    const outer = contour.map(([x, y, z]) => [x * s, y, z])
    const inner = outer.map(([x, y, z]) => [x * 0.939, y + 0.018, z - 0.06])
    inset(strip(outer, inner), 0x32353a)
    inset(
      strip(
        inner,
        inner.map(() => [0.24 * s, 0.957, 2.003]),
      ),
    )
    const seal = [
      [s * 0.57, 0.672, 2.055],
      [s * 0.57, 0.817, 2.012],
      [s * 0.56, 1.049, 1.953],
      [s * 0.54, 1.18, 1.807],
      [s * 0.484, 1.41, 1.624],
      [s * 0.414, 1.467, 1.58],
    ]
    paint(Body, trim, 0x111517, pipe(seal, 0.017))
    paint(
      Body,
      trim,
      0x3e4246,
      strip(
        seal,
        seal.map(([x, y, z]) => [x + s * 0.083, y - 0.013, z - 0.101]),
      ),
    )
    paint(Body, trim, 0x292b31, box([0.591 * s, 0.872, 1.619], [0.131, 0.42, 0.682]))
    paint(
      Body,
      trim,
      0x42454a,
      panel([0.518 * s, 0.79, 1.55], [0.453, 0.275, 0.127], 0.049, 0.012, 0, Math.PI / 2),
    )
    // Закрываем полость задних стоек со стороны багажника.
    const edge = [
      [0.595, 0.676, 2.052],
      [0.595, 0.82, 2.021],
      [0.595, 1.065, 1.969],
      [0.595, 1.185, 1.821],
      [0.536, 1.401, 1.649],
      [0.466, 1.469, 1.59],
    ].map(([x, y, z]) => [x * s, y, z])
    paint(Body, trim, 0x1e2228, strip(edge, seal))
    const jamb = outer.slice(4)
    paint(
      Body,
      trim,
      0x25282b,
      strip(
        jamb,
        jamb.map(([x, y, z]) => [x - 0.021 * s, y, z - 0.062]),
      ),
    )
    paint(
      Body,
      trim,
      0x24282c,
      pipe(
        jamb.map(([x, y, z]) => [x + 0.002 * s, y, z - 0.006]),
        0.005,
      ),
    )
    paint(
      Body,
      trim,
      0x282b30,
      strip(
        seal,
        seal.map(([x, y, z]) => [x * 0.948, y - 0.039, z - 0.148]),
      ),
    )
    inset(
      pipe(
        [
          [s * 0.56, 1.155, 1.844],
          [s * 0.54, 1.27, 1.76],
          [s * 0.465, 1.446, 1.64],
        ],
        0.023,
      ),
    )
    inset(box([0.422 * s, 1.444, 1.631], [0.078, 0.038, 0.127], 0.45))
    inset(panel([0.355 * s, 0.769, 2.046], [0.132, 0.047, 0.015], 0.018, 0.003), 0x0d1114)
  }
  inset(box([0, 0.699, 2.107], [0.112, 0.042, 0.041]))
  inset(box([0, 0.677, 2.123], [0.043, 0.032, 0.014]), 0x93989b)
  paint(Body, trim, 0x24282d, box([0, 0.627, 1.652], [1.16, 0.061, 0.899]))
  paint(Body, trim, 0x474b51, box([0, 0.66, 1.613], [1.058, 0.01, 0.794]))
  paint(Body, trim, 0x2d3034, box([0, 0.691, 2.03], [1.139, 0.061, 0.126]))
  for (let j = -20; j <= 20; j++)
    paint(Body, trim, 0x52565b, box([j * 0.025, 0.724, 2.033], [0.011, 0.005, 0.093]))
  paint(Body, metal, 0xb0b3b4, rod([-0.035, 0.725, 2.032], [0.035, 0.725, 2.032], 0.007))
  paint(Body, trim, 0x252830, panel([0, 0.883, 1.286], [1.028, 0.445, 0.054], 0.035, 0.007, 0.08))
  for (const x of [-0.339, 0, 0.339]) {
    paint(Body, trim, 0x3c4047, panel([x, 0.88, 1.319], [0.294, 0.346, 0.023], 0.025, 0.004, 0.08))
    paint(Body, metal, 0xb7babe, box([x, 0.981, 1.32], [0.062, 0.023, 0.011]))
  }
  const kit = node('RescueKit')
  const add = (g, c) => paint(kit, trim, c, g)
  // Раскладка комплекта условна. Пара конусов, трос, аптечка, пусковое устройство.
  for (const x of [-0.361, -0.161]) {
    add(panel([x, 0.679, 1.55], [0.184, 0.184, 0.023], 0.012, 0.004, Math.PI / 2), 0x21242a)
    const ys = [0, 0.091, 0.143, 0.206, 0.246, 0.285]
    for (let j = 1; j < ys.length; j++) {
      const a = ys[j - 1],
        b = ys[j]
      add(
        new T.CylinderGeometry(0.084 - b * 0.228, 0.084 - a * 0.228, b - a, 18, 1, true).translate(
          x,
          0.69 + (a + b) / 2,
          1.55,
        ),
        j % 2 ? 0xf35315 : 0xf1eddd,
      )
    }
    add(rod([x, 0.974, 1.55], [x, 0.976, 1.55], 0.0191, 18), 0x5d2918)
  }
  for (let j = 0; j < 4; j++)
    add(
      new T.TorusGeometry(0.098, 0.011, 6, 24)
        .rotateX(Math.PI / 2)
        .translate(-0.267, 0.677 + j * 0.021, 1.833),
      0xf7a52a,
    )
  add(panel([0.239, 0.783, 1.57], [0.39, 0.228, 0.255], 0.029, 0.008), 0x1d232b)
  for (const x of [0.095, 0.378]) add(box([x, 0.786, 1.701], [0.038, 0.052, 0.015]), 0x8c9395)
  add(box([0.237, 0.902, 1.582], [0.18, 0.027, 0.059]), 0x454a52)
  add(box([0.239, 0.821, 1.697], [0.171, 0.075, 0.011]), 0x32353a)
  for (let j = 0; j < 4; j++)
    add(box([0.19 + 0.03 * j, 0.826, 1.706], [0.023, 0.019, 0.01]), 0x53bc62)
  add(panel([0.226, 0.758, 1.831], [0.335, 0.177, 0.12], 0.033, 0.007), 0xc52c26)
  add(box([0.226, 0.758, 1.895], [0.096, 0.027, 0.005]), 0xf6f5ee)
  add(box([0.226, 0.758, 1.895], [0.027, 0.096, 0.006]), 0xf6f5ee)
  for (const x of [0.126, 0.326]) add(box([x, 0.758, 1.892], [0.022, 0.18, 0.012]), 0x2d3136)
}

export function equipment(w) {
  charge(w)
  beam(w)
  boot(w)
}
