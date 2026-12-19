import * as T from 'three'
import { rod, box, tau, sides } from '../moskvich/parts.mjs'
import { drum } from './wheels.mjs'

export function drive(w, frame) {
  const { part, draw, emit, metal, animation, spin } = w
  const crank = part('Crank', [0, 0.333, 0.09], frame)
  const cassette = part('Cassette', [0, 0.378, 0.62], frame)
  const run = animation('Pedalling')
  run(crank, 'rotation', spin(-tau))
  run(cassette, 'rotation', spin(-tau * 2.5))
  draw(frame, rod([-0.114, 0.333, 0.09], [0.114, 0.333, 0.09], 0.016, 16), 0x6a6c72, metal)
  for (const s of sides) {
    const z = 0.09 + s * 0.17
    draw(
      crank,
      rod([s * 0.115, 0.333, 0.09], [s * 0.115, 0.333, z], 0.014, 10, 0.011),
      0x303239,
      metal,
    )
    draw(crank, rod([s * 0.102, 0.333, 0.09], [s * 0.131, 0.333, 0.09], 0.023, 16))
    draw(crank, rod([s * 0.131, 0.333, 0.09], [s * 0.132, 0.333, 0.09], 0.009, 6), 0x727882, metal)
    draw(crank, rod([s * 0.107, 0.333, z], [s * 0.18, 0.333, z], 0.008, 10), 0x8c939a, metal)
    const axle = part('PedalAxle_' + (s < 0 ? 'L' : 'R'), [s * 0.18, 0.333, z], crank)
    run(axle, 'rotation', spin(tau))
    const pedal = part('Pedal_' + (s < 0 ? 'L' : 'R'), [s * 0.18, 0.345, z], axle)
    for (const d of sides) {
      draw(pedal, box([s * 0.18, 0.333, z + d * 0.041], [0.102, 0.021, 0.008]))
      draw(pedal, box([s * 0.18, 0.333, z + d * 0.045], [0.073, 0.011, 0.003]), 0xfdb014)
      draw(pedal, box([s * 0.18 + d * 0.046, 0.333, z], [0.009, 0.024, 0.081]))
      for (let i = -3; i <= 3; i++)
        draw(
          pedal,
          box([s * 0.18 + i * 0.012, 0.344, z + d * 0.041], [0.005, 0.002, 0.006]),
          0x47474a,
        )
    }
    draw(pedal, box([s * 0.18, 0.333, z], [0.096, 0.019, 0.016]))
  }
  const R = 0.081,
    r = 0.0324
  for (const [n, y, z, radius, count] of [
    [crank, 0.333, 0.09, R, 40],
    [cassette, 0.378, 0.62, r, 16],
  ]) {
    draw(
      n,
      drum(
        0.084,
        y,
        z,
        [
          [radius - 0.001, -0.002],
          [radius - 0.001, 0.002],
          [radius - 0.012, 0.002],
          [radius - 0.012, -0.002],
          [radius - 0.001, -0.002],
        ],
        48,
      ),
      0x747678,
      metal,
    )
    for (let i = 0; i < count; i++) {
      const a = (tau * i) / count
      draw(
        n,
        box(
          [0.084, y + (radius - 0.001) * Math.cos(a), z + (radius - 0.001) * Math.sin(a)],
          [0.002, 0.007, 0.006],
          a,
        ),
        0x9a9993,
        metal,
      )
      if (i % (count / 4) === 0)
        draw(
          n,
          rod(
            [0.084, y, z],
            [0.084, y + (radius - 0.006) * Math.cos(a), z + (radius - 0.006) * Math.sin(a)],
            0.004,
            6,
          ),
          0x41444a,
          metal,
        )
    }
  }
  draw(
    crank,
    drum(0.096, 0.333, 0.09, [
      [0.089, -0.002],
      [0.089, 0.002],
      [0.074, 0.002],
      [0.074, -0.002],
      [0.089, -0.002],
    ]),
    0x32353a,
  )
  for (let i = 0; i < 5; i++) {
    const a = (i * tau) / 5
    draw(
      crank,
      rod(
        [0.096, 0.333, 0.09],
        [0.096, 0.333 + 0.081 * Math.cos(a), 0.09 + 0.081 * Math.sin(a)],
        0.006,
      ),
    )
  }
  for (let i = 0; i < 6; i++)
    draw(
      cassette,
      rod([0.05 + i * 0.005, 0.378, 0.62], [0.053 + i * 0.005, 0.378, 0.62], 0.057 - i * 0.004, 28),
      0x626568,
      metal,
    )
  // Внешние касательные к звёздам и двум роликам натяжителя.
  const centers = [
    [0.333, 0.09, R],
    [0.378, 0.62, r],
    [0.305, 0.64, 0.021],
    [0.214, 0.558, 0.022],
  ]
  const tangent = centers.map(([y, z, r], i) => {
    const [v, u, t] = centers[(i + 1) % centers.length]
    return Math.atan2(u - z, v - y) - Math.acos((r - t) / Math.hypot(u - z, v - y))
  })
  const path = []
  centers.forEach(([y, z, r], i) => {
    const a = tangent[(i + 3) % 4],
      b = (tangent[i] - a + tau) % tau
    for (let j = 0; j <= 16; j++) {
      const t = a + (j * b) / 16
      path.push(new T.Vector3(0.084, y + r * Math.cos(t), z + r * Math.sin(t)))
    }
  })
  const belt = part('Chain', [0, 0, 0], frame)
  const pos = [],
    uv = [],
    indices = []
  path.push(path[0])
  let length = 0
  for (const [i, p] of path.entries()) {
    if (i) length += p.distanceTo(path[i - 1])
    const dir = path[(i + 1) % (path.length - 1)]
      .clone()
      .sub(path[(i + path.length - 2) % (path.length - 1)])
      .normalize()
    // Две щеки оставляют осевой просвет для зубьев. Снаружи цепь замкнута.
    for (const s of sides)
      for (const [x, h] of [
        [0.0026, -1],
        [0.0026, 1],
        [0.004, 1],
        [0.004, -1],
        [0.0026, -1],
      ]) {
        const k = pos.length / 3
        pos.push(0.084 + s * x, p.y + dir.z * 0.0046 * h, p.z - dir.y * 0.0046 * h)
        uv.push(length / 0.0127, (h + 1) / 2 + 0.002 * x)
        if (i && k % 5) indices.push(k - 11, k - 10, k, k, k - 1, k - 11)
      }
  }
  const g = new T.BufferGeometry()
    .setAttribute('position', new T.Float32BufferAttribute(pos, 3))
    .setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
    .setIndex(indices)
  g.computeVertexNormals()
  emit(belt, g, w.links)
  const mech = part('Derailleur', [0, 0, 0], frame)
  draw(mech, rod([0.106, 0.378, 0.62], [0.106, 0.305, 0.64], 0.01))
  draw(mech, rod([0.094, 0.305, 0.64], [0.094, 0.214, 0.558], 0.009), 0x515459, metal)
  draw(mech, box([0.104, 0.306, 0.62], [0.025, 0.034, 0.074], -0.19), 0x33363c)
  draw(mech, rod([0.103, 0.318, 0.593], [0.11, 0.296, 0.646], 0.014, 10), 0x404349)
  for (const z of [0.594, 0.633]) {
    draw(mech, rod([0.112, 0.31, z], [0.12, 0.31, z], 0.005, 6), 0x8c939b, metal)
  }
  draw(mech, rod([0.105, 0.357, 0.628], [0.105, 0.32, 0.61], 0.009, 10), 0x777e84, metal)
  draw(mech, rod([0.092, 0.378, 0.62], [0.118, 0.378, 0.62], 0.012, 8), 0x343637, metal)
  for (const [y, z, r] of centers.slice(2)) {
    const pulley = part(y > 0.25 ? 'Guide' : 'Tension', [0.084, y, z], frame)
    draw(pulley, rod([0.082, y, z], [0.086, y, z], r - 0.002, 14), 0x393a3d)
    draw(mech, rod([0.082, y, z], [0.109, y, z], 0.006, 6), 0xa4a4a4, metal)
    run(pulley, 'rotation', spin(-tau * 4))
  }
}
