import * as T from 'three'
import { box, rod, rotation, tau, sides } from '../moskvich/parts.mjs'
import { png } from '../materials/vinyl.mjs'

// Шоссейный рисунок. Продольные канавки и диагональные ламели в плечах.
async function rubber(w) {
  const n = 512,
    maps = [0, 1, 2].map(() => Buffer.alloc(3 * n * n))
  function depth(u, v) {
    const b = Math.abs(v - 0.5)
    const line = (t, k) => Math.max(0, 1 - k * Math.abs(t - Math.round(t)))
    if (b > 0.38) return 0.21 * line(19 * b, 9)
    return Math.max(line(6 * b + 0.5, 9), line(u * 72 + 4 * b, 9) * (b > 0.25 ? 0.89 : 0.28))
  }
  for (let i = 0; i < n * n; i++) {
    const u = (i % n) / n,
      v = (i >> 9) / n,
      d = depth(u, v)
    const normal = new T.Vector3(
      (depth(u + 0.002, v) - depth(u - 0.002, v)) * 0.8,
      (depth(u, v - 0.002) - depth(u, v + 0.002)) * 3,
      1,
    ).normalize()
    maps[0].set([42 - 20 * d, 43 - 20 * d, 45 - 20 * d], 3 * i)
    maps[1].set(
      normal.toArray().map((c) => Math.round(128 + 127 * c)),
      3 * i,
    )
    const bead = Math.max(0, 1 - Math.min(v, 1 - v) / 0.035)
    maps[2].set(
      [
        255 - 132 * d - 96 * bead,
        181 + 45 * d + 24 * T.MathUtils.smoothstep(Math.abs(v - 0.5), 0.3, 0.38),
        0,
      ],
      3 * i,
    )
  }
  const [base, normal, orm] = await Promise.all(
    maps.map(async (a, i) =>
      w.doc
        .createTexture(['Coach', 'Coach normal', 'Coach ORM'][i])
        .setMimeType('image/png')
        .setImage(await png(a, n)),
    ),
  )
  return w
    .surface('Coach', 1, 1)
    .setBaseColorTexture(base)
    .setNormalTexture(normal)
    .setMetallicRoughnessTexture(orm)
    .setOcclusionTexture(orm)
}

export async function wheels(w) {
  const r = 0.51,
    mat = await rubber(w),
    spin = w.animation('Wheels'),
    turn = w.animation('Steering')
  const keys = [
    [0, 0],
    [0.5, 0.165],
    [1, 0],
    [1.5, -0.165],
    [2, 0],
  ]
  turn(
    w.rim,
    'rotation',
    keys.map(([t, a]) => [t, rotation(w.axis, 15 * a)]),
  )
  const lathe = (points, n = 40) =>
    new T.LatheGeometry(
      points.map(([x, y]) => new T.Vector2(y, x)),
      n,
    ).rotateZ(-Math.PI / 2)
  const profile = [
    [-0.125, 0.286],
    [-0.153, 0.387],
    [-0.148, 0.47],
    [-0.121, 0.504],
    [-0.092, r],
  ]
  const tyre = lathe(
    [
      ...profile,
      ...profile
        .slice()
        .reverse()
        .map(([x, y]) => [-x, y]),
    ],
    48,
  )
  const uv = tyre.attributes.uv
  for (let i = 0; i < uv.count; i++)
    uv.setY(i, [0, 0.045, 0.112, 0.163, 0.239, 0.761, 0.837, 0.888, 0.955, 1][i % 10])
  const steel = 0xd4d7d4
  for (const [i, z] of w.axles.entries()) {
    w.paint(w.body, w.metal, 0x353639, rod([-0.985, r, z], [0.985, r, z], 0.081, 12))
    for (const s of sides) {
      const tag = 'FRT'[i] + (s < 0 ? 'L' : 'R')
      const hub = w.node('Steering_' + tag, [s * 1.065, r, z])
      const wheel = w
        .node('WheelSpin_' + tag, undefined, hub)
        .setExtras({ radius: r, rimRadius: 0.299 })
      const rim = w.node('Alloy_' + tag, undefined, wheel)
      const brake = w.node('BrakeCaliper_' + tag, undefined, hub)
      if (s < 0) for (const obj of [brake, rim]) obj.setRotation([0, 1, 0, 0])
      spin(
        wheel,
        'rotation',
        Array.from({ length: 5 }, (_, k) => [k / 4, rotation([1, 0, 0], (-k * tau) / 4)]),
      )
      if (i !== 1)
        turn(
          hub,
          'rotation',
          keys.map(([t, a]) => [
            t,
            rotation([0, 1, 0], i === 0 ? a : -Math.atan((Math.tan(a) * 1.47) / 6.6)),
          ]),
        )
      w.batch(rim, mat, tyre)
      if (i === 1) w.batch(rim, mat, tyre.clone().translate(-0.312, 0, 0))
      const add = (g, c = steel) => w.paint(rim, w.metal, c, g)
      add(
        lathe([
          [-0.145, 0.302],
          [-0.133, 0.268],
          [0.142, 0.268],
          [0.158, 0.292],
          [0.149, 0.305],
        ]),
      )
      add(rod([-0.054, 0, 0], [-0.036, 0, 0], 0.208, 32), 0x6a6865)
      w.paint(brake, w.metal, 0x41444a, box([-0.046, 0.179, 0], [0.114, 0.088, 0.165]))
      add(
        lathe([
          [0.13, 0.263],
          [0.154, 0.271],
          [0.174, 0.218],
          [0.18, 0.13],
          [0.185, 0.119],
          [0.183, 0.002],
        ]),
      )
      add(rod([0.178, 0, 0], [0.19, 0, 0], 0.115, 32), 0x212324)
      for (let j = 0; j < 8; j++) {
        const a = (j * tau) / 8
        add(box([0.171, 0.246, 0], [0.012, 0.036, 0.101], 0, 0, 0.44).rotateX(a), 0x252729)
        add(box([0.18, 0.201, 0], [0.021, 0.096, 0.073], 0, 0, 0.22).rotateX(a + tau / 16))
      }
      w.printMan(rim, [0.191, 0, 0], 0.181, Math.PI / 2)
    }
  }
}
