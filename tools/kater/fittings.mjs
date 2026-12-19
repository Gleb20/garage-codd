import { Matrix4, Vector3, BoxGeometry, BufferGeometry, Float32BufferAttribute } from 'three'

export function fittings({ box, rod, node, animate, add, cable }, panes) {
  const sweep = []
  const smooth = (t) => (1 - Math.cos(t * Math.PI)) / 2
  for (const sign of [-1, 1]) {
    const n = sign < 0 ? 'WiperPort' : 'WiperStarboard'
    const { normal, constant } = panes[sign < 0 ? 0 : 1]
    const x = sign * 0.765,
      y = 2.4
    const base = new Vector3(x, y, -(constant + x * normal.x + y * normal.y) / normal.z)
    const pivot = base.clone().addScaledVector(normal, 0.022).toArray()
    node(n, pivot)
    rod('Windshield', 'Seal', base.clone().addScaledVector(normal, -0.051).toArray(), pivot, 0.026)
    const slope = new Vector3(0.68, -1, (normal.y - 0.68 * normal.x) / normal.z)
    const at = (d, h = 0.022) =>
      base.clone().addScaledVector(slope, d).addScaledVector(normal, h).toArray()
    rod(n, 'Seal', pivot, at(0.216), 0.009, 0.007)
    rod(n, 'Steel', at(0.12), at(0.216, 0.014), 0.006)
    // Плоская кромка резины вращается в плоскости своего стекла.
    const along = slope.clone().normalize()
    const basis = new Matrix4().makeBasis(new Vector3().crossVectors(normal, along), normal, along)
    add(
      n,
      'Seal',
      new BoxGeometry(0.018, 0.016, 0.18 * slope.length())
        .applyMatrix4(basis)
        .translate(...at(0.219, 0.008)),
    )
    sweep.push([n, normal.toArray(), (t) => 1.21 * smooth(t)])
    // Вместо индивидуального кода трафарет ЦОДД на обоих бортах.
    const strokes = [
      [
        [0, 1],
        [0, 0],
        [0.72, 0],
        [0.72, 1],
      ],
      [
        [0.72, 0],
        [0.86, 0],
        [0.86, -0.21],
      ],
      [
        [1.14, 0.16],
        [1.14, 0.84],
        [1.26, 1],
        [1.75, 1],
        [1.87, 0.84],
        [1.87, 0.16],
        [1.75, 0],
        [1.26, 0],
        [1.14, 0.16],
      ],
    ]
    for (const x of [2.14, 3.36])
      strokes.push(
        [
          [x, -0.21],
          [x, 0],
          [x + 0.95, 0],
          [x + 0.95, -0.21],
        ],
        [
          [x + 0.08, 0],
          [x + 0.21, 0.25],
          [x + 0.26, 1],
          [x + 0.8, 1],
          [x + 0.8, 0],
        ],
      )
    for (const path of strokes)
      for (let j = 1; j < path.length; j++) {
        const [u, v] = path[j - 1],
          [a, b] = path[j]
        box(
          'Mark',
          'Polymer',
          [sign * 1.277, 1.622 + (v + b) * 0.082, -1.47 - sign * ((u + a) * 0.082 - 0.35)],
          [0.006, 0.026, 0.164 * Math.hypot(a - u, b - v) + 0.014],
          0,
          [sign * Math.atan2(b - v, a - u), 0, 0],
        )
      }
    for (const z of [2.217, 2.87, 3.223]) {
      box('Cover', 'Steel', [sign * 0.48, 1.604, z], [0.082, 0.014, 0.078])
      for (const dx of [-0.025, 0.025])
        rod('Cover', 'Seal', [sign * 0.48 + dx, 1.607, z], [sign * 0.48 + dx, 1.616, z], 0.005)
    }
    for (const z of [-1.04, -2.14])
      box('Body', 'Green', [sign * 0.622, 2.824, z], [1.21, 0.06, 0.053], 0.014, [
        0,
        0,
        -sign * 0.067,
      ])
  }
  animate('Sweep', sweep, 21)
  animate('Search', [['Projector', [0, 1, 0], (t) => 1.18 * smooth(t)]], 32)
  const m = 'Radar'
  // Подвес, набор линз и уплотнение фары-искателя.
  box('Projector', 'Seal', [-0.097, 3.966, 0.069], [0.203, 0.149, 0.022], 0.008)
  for (const i of [-1, 0, 1])
    for (const j of [-1, 1]) {
      const x = -0.097 + i * 0.062,
        y = 3.967 + j * 0.033
      rod('Projector', 'Steel', [x, y, 0.06], [x, y, 0.044], 0.031, 0.026, 16)
      rod('Projector', 'Lens', [x, y, 0.043], [x, y, 0.042], 0.021, 0.021, 16)
    }
  cable(
    m,
    'Seal',
    [
      [-0.098, 3.737, 0.36],
      [-0.177, 3.734, 0.332],
      [-0.182, 3.813, 0.206],
      [-0.115, 3.83, 0.148],
    ],
    0.007,
  )
  rod(m, 'Steel', [-0.097, 3.811, 0.148], [-0.097, 3.855, 0.148], 0.056)
  rod(m, 'Steel', [-0.097, 3.76, 0.35], [-0.097, 3.76, 0.606], 0.012)
  for (const sign of [-1, 1]) {
    const x = -0.062 + sign * 0.285
    rod('Jet', 'Steel', [x, 0.36, 5.25], [x, 0.63, 5.02], 0.023)
    box('Jet', 'Steel', [x, 0.5, 5.019], [0.112, 0.342, 0.065])
    for (const z of [-2.14, -1.04])
      box('Body', 'Green', [sign * 0.617, 2.77, z], [1.235, 0.119, 0.047], 0, [0, 0, -sign * 0.067])
  }

  cable(
    m,
    'Seal',
    [
      [-0.3, 2.84, -0.062],
      [-0.212, 3.1, -0.28],
      [-0.1, 3.25, -0.16],
      [-0.101, 3.31, -0.27],
    ],
    0.017,
  )
  cable(
    m,
    'Seal',
    [
      [0.213, 2.842, -0.145],
      [0.023, 3.22, 0.13],
      [-0.105, 3.365, 0.475],
      [-0.094, 3.832, 0.577],
    ],
    0.013,
  )
  rod(m, 'Steel', [-0.098, 4.14, 0.36], [-0.098, 4.14, 0.665], 0.012)
  rod(m, 'Steel', [-0.098, 3.604, 0.661], [-0.098, 4.143, 0.661], 0.008)
  // Мягкие складки флага на фале.
  for (const [i, color] of ['Polymer', 'Blue', 'Red'].entries()) {
    const data = []
    const pt = (j, k) => [
      -0.098 + 0.065 * Math.sin(0.82 * j),
      3.613 + 0.165 * (3 - i - k) - 0.073 * Math.sin(0.24 * j),
      0.661 + j * 0.059,
    ]
    for (let j = 0; j < 13; j++)
      data.push(
        ...pt(j, 0),
        ...pt(j, 1),
        ...pt(j + 1, 0),
        ...pt(j, 1),
        ...pt(j + 1, 1),
        ...pt(j + 1, 0),
      )
    const g = new BufferGeometry().setAttribute('position', new Float32BufferAttribute(data, 3))
    g.computeVertexNormals()
    add('Flag', color, g)
  }
  // Кромка сопла и тёмный выход водомёта под транцевой площадкой.
  rod('Jet', 'Steel', [-0.062, 0.474, 5.51], [-0.062, 0.474, 5.615], 0.125, 0.132, 32)
  rod('Jet', 'Seal', [-0.062, 0.474, 5.614], [-0.062, 0.474, 5.619], 0.113, 0.113, 32)
}
