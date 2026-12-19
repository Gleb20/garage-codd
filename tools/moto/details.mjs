import { box, panel, pipe, rod, tau, sides } from '../moskvich/parts.mjs'

// Координаты в системе рамы. На бортах разные картеры и крышки.
export function details(w, engine) {
  const { frame, beam, node, paint, metal, trim } = w
  const graphite = 0x232429,
    satin = 0xbcb9b2
  const cast = w.surface('AlSi', 0.38, 0.49)
  const part = (n, g, c = graphite, m = trim) => paint(n, m, c, g)
  const casing = (g, c = satin) => part(engine, g, c, cast)
  for (const s of sides) {
    const cyl = (x, y, z, r, len, c, n = 20) =>
      casing(rod([s * x, y, z], [s * (x + len), y, z], r, n), c)
    const Y = s < 0 ? 0.444 : 0.463,
      Z = s < 0 ? -0.075 : -0.038
    casing(panel([s * 0.092, 0.568, -0.129], [0.233, 0.35, 0.142], 0.042, 0.009, 0, Math.PI / 2, 0))
    for (let i = 0; i < 4; i++)
      casing(
        box([s * 0.141, 0.539 + i * 0.074, -0.125 - i * 0.02], [0.068, 0.011, 0.197], -0.29),
        0x9e9c98,
      )
    for (const dz of [-0.068, 0.057]) {
      casing(rod([s * 0.168, 0.482, -0.073 + dz], [s * 0.168, 0.727, -0.16 + dz], 0.014, 10))
      casing(rod([s * 0.168, 0.683, -0.145 + dz], [s * 0.168, 0.699, -0.15 + dz], 0.023, 10))
    }
    cyl(0.091, Y, Z, 0.119, 0.078, 0x737474, 32)
    cyl(0.165, Y, Z, 0.113, 0.025, satin, 32)
    cyl(0.188, Y, Z, 0.091, 0.012, 0xa8a7a4, 32)
    cyl(0.199, Y, Z, s < 0 ? 0.07 : 0.081, 0.006, satin, 32)
    if (s < 0) {
      cyl(0.204, Y, Z, 0.024, 0.01, 0x969493)
      cyl(0.213, Y, Z, 0.009, 0.006, 0x625e55, 6)
      cyl(0.154, 0.569, 0.006, 0.052, 0.044)
      cyl(0.196, 0.569, 0.006, 0.038, 0.007, 0x989893)
    } else casing(box([0.204, Y + 0.026, Z], [0.016, 0.136, 0.019], -0.17), 0xa7a7a1)
    for (let i = 0; i < 9; i++) {
      const a = (tau * i) / 9,
        y = Y + 0.114 * Math.cos(a),
        z = Z + 0.114 * Math.sin(a)
      cyl(0.149, y, z, 0.014, 0.045)
      cyl(0.194, y, z, 0.008, 0.009, 0x62615e, 6)
    }
    part(
      engine,
      pipe(
        [
          [s * 0.125, 0.793, -0.22],
          [s * 0.202, 0.722, -0.27],
          [s * 0.209, 0.447, -0.175],
          [s * 0.186, 0.324, -0.15],
        ],
        0.013,
        8,
      ),
    )
    part(
      engine,
      pipe(
        [
          [s * 0.131, 0.727, -0.25],
          [s * 0.153, 0.595, -0.32],
          [s * 0.152, 0.375, -0.297],
          [s * 0.115, 0.258, -0.178],
          [s * 0.098, 0.244, 0.134],
          [0.093, 0.326, 0.298],
          [0.13, 0.377, 0.398],
        ],
        0.022,
        10,
      ),
      0xb5845f,
      metal,
    )
    part(
      engine,
      panel([s * 0.173, 0.311, -0.06], [0.398, 0.12, 0.038], 0.038, 0.006, 0, Math.PI / 2),
    )
    for (const z of [-0.209, -0.164, 0.049, 0.097]) {
      cyl(0.19, 0.317, z, 0.014, 0.005, 0x101010, 10)
      cyl(0.194, 0.317, z, 0.006, 0.005, 0x64666a, 6)
    }
    for (let i = 0; i < 8; i++)
      casing(box([s * (0.203 + i * 0.016), 0.334, 0.143], [0.007, 0.014, 0.065]), 0x646365)
    for (const y of [0.583, 0.639, 0.707]) {
      cyl(0.16, y, -0.132, 0.014, 0.021, 0xb6b8b8, 10)
      cyl(0.178, y, -0.132, 0.008, 0.009, 0x535553, 6)
    }
    part(
      engine,
      pipe(
        [
          [s * 0.106, 0.704, -0.241],
          [s * 0.19, 0.603, -0.283],
          [s * 0.222, 0.512, -0.232],
          [s * 0.19, 0.415, -0.16],
        ],
        0.005,
        6,
      ),
    )
    // Хомуты, решётка радиатора и пара круглых рабочих фар.
    const x = s * 0.242
    part(
      frame,
      rod([s * 0.112, 0.641, -0.474], [s * 0.306, 0.641, -0.474], 0.015, 12),
      satin,
      metal,
    )
    for (const d of [-1, 1]) {
      const X = x + d * 0.023
      part(
        frame,
        rod([X - 0.006, 0.641, -0.474], [X + 0.006, 0.641, -0.474], 0.023, 12),
        0xacafb1,
        metal,
      )
      part(frame, box([X, 0.637, -0.474], [0.012, 0.12, 0.02]), satin, metal)
    }
    for (const [z, r, c] of [
      [-0.556, 0.044, 0xb8bbba],
      [-0.562, 0.037, 0x242729],
      [-0.565, 0.029, 0x696d6e],
    ]) {
      part(frame, rod([x, 0.725, z + 0.009], [x, 0.725, z], r, 24), c, metal)
    }
    for (let i = -2; i <= 2; i++)
      part(frame, box([x, 0.725 + i * 0.008, -0.566], [0.044, 0.002, 0.003]), 0xd4e1eb, metal)
    part(frame, rod([x, 0.542, -0.429], [x, 0.542, -0.547], 0.056, 24), 0x16171a)
    part(frame, rod([x, 0.542, -0.548], [x, 0.542, -0.567], 0.029, 16, 0.015), 0x353639)
    part(
      frame,
      pipe(
        [
          [s * 0.078, 0.955, -0.508],
          [s * 0.168, 0.834, -0.576],
          [s * 0.234, 0.853, -0.616],
        ],
        0.01,
        8,
      ),
      satin,
      metal,
    )
    part(
      beam,
      panel([s * 0.222, 0.886, -0.634], [0.144, 0.079, 0.023], 0.01, 0.003),
      0x6a6e71,
      metal,
    )
    part(
      beam,
      panel([s * 0.222, 0.886, -0.646], [0.133, 0.065, 0.005], 0.009, 0.001),
      0x424746,
      trim,
    )
    for (const d of sides) {
      part(
        frame,
        rod([x + d * 0.023, 0.63, -0.474], [x + d * 0.023, 0.62, -0.509], 0.007, 6),
        0x90929a,
        metal,
      )
      part(
        frame,
        rod([s * 0.078 + d * 0.022, 0.96, -0.512], [s * 0.078 + d * 0.022, 0.96, -0.54], 0.009, 6),
        0xb9b9b9,
        metal,
      )
    }
    for (let i = 0; i < 4; i++)
      for (let j = 0; j < 2; j++) {
        const X = s * (0.174 + i * 0.032),
          y = 0.872 + j * 0.029
        part(beam, rod([X, y, -0.645], [X, y, -0.65], 0.014, 8), 0xc7c6bb, metal)
        part(beam, rod([X, y, -0.65], [X, y, -0.653], 0.009, 8), 0x73797a, w.glass)
      }
  }
  for (let i = 0; i < 22; i++)
    part(frame, box([0, 0.457 + i * 0.014, -0.396], [0.319, 0.008, 0.023]), 0x414044, metal)
  part(
    frame,
    pipe(
      [
        [0, 1.008, -0.501],
        [0.049, 0.86, -0.531],
        [0.031, 0.733, -0.537],
        [0.063, 0.526, -0.414],
      ],
      0.006,
    ),
  )
  const arm = frame.listChildren().find((n) => n.getName() === 'Swingarm')
  for (const d of [-1, 1])
    for (let i = 0; i < 36; i++) {
      const z = i * 0.0175,
        y = d * 0.1 - 0.155 * z
      part(
        arm,
        box([-0.091, y, z], [0.017, 0.014, 0.016], 0.153),
        i % 2 ? 0x746e64 : 0x433f3c,
        metal,
      )
      part(arm, rod([-0.099, y, z], [-0.102, y, z], 0.005, 6), 0xaaa18f, metal)
    }
  // Обратная ветвь на ведомой звезде и отдельная пружина моноамортизатора.
  for (let i = 0; i < 18; i++) {
    const a = (i * Math.PI) / 17
    part(
      arm,
      rod(
        [-0.083, -0.096 + 0.1 * Math.cos(a), 0.6195 + 0.1 * Math.sin(a)],
        [-0.099, -0.096 + 0.1 * Math.cos(a), 0.6195 + 0.1 * Math.sin(a)],
        0.011,
        6,
      ),
      0x685e52,
      metal,
    )
  }
  part(frame, rod([0, 0.435, 0.249], [0, 0.734, 0.123], 0.024, 14), 0x767475, metal)
  part(
    frame,
    pipe(
      Array.from({ length: 69 }, (_, i) => [
        0.044 * Math.cos(i * 0.74),
        0.485 + i * 0.003,
        0.233 - i * 0.0013 + 0.038 * Math.sin(i * 0.74),
      ]),
      0.006,
      5,
    ),
    0x4b4d50,
    metal,
  )
  const camera = node('Recorder', undefined, frame)
  part(camera, box([0, 1.029, 1.119], [0.089, 0.027, 0.077]), satin, metal)
  part(camera, rod([0, 1.014, 1.127], [0, 1.014, 1.181], 0.024, 16))
  part(camera, rod([0, 1.014, 1.18], [0, 1.014, 1.185], 0.016, 16), 0x415767, w.glass)
  part(camera, rod([0, 1.014, 1.183], [0, 1.014, 1.187], 0.009, 16), 0x172b32, w.glass)
  part(frame, box([0, 0.857, 1.069], [0.082, 0.031, 0.018]), 0xca0e16, w.glass)
  for (const y of [0.804, 0.93, 1.313, 1.54]) {
    const x = 0.219,
      z = 1.054
    part(
      beam,
      rod([x, y - 0.012, z], [x, y + 0.012, z], y > 1.5 ? 0.046 : 0.022, 16),
      y < 1 ? 0x81858a : 0x19191b,
      metal,
    )
    if (y < 1) part(beam, rod([x, y, z], [0.132, y - 0.063, 0.955], 0.016, 8))
  }
}
