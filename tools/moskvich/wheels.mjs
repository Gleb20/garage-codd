import * as T from 'three'
import { png } from '../materials/vinyl.mjs'
import { box, panel, rod, rotation, tau } from './parts.mjs'

// Развёртка развёрнутой окружности. Шаг рисунка 2πr/72, три продольных канавки.
// Отдельный профиль высоты задаёт кромки, выборку резины и локальную окклюзию.
async function rubber(w) {
  const size = 512,
    albedo = Buffer.alloc(size * size * 3),
    normal = Buffer.alloc(albedo.length),
    orm = Buffer.alloc(albedo.length)
  const dist = (t) => Math.abs(t - Math.round(t))
  function cut(u, v) {
    const y = Math.abs(v - 0.5)
    if (y > 0.305) return Math.max(0, 1 - 110 * Math.abs(y - 0.42)) * 0.32
    const groove = Math.max(0, 1 - 36 * Math.min(y, Math.abs(y - 0.155)))
    const edge = dist(72 * u + 2.9 * y + (y > 0.155 ? 0.24 : 0))
    return Math.max(groove, Math.max(0, 1 - 7 * edge) * (y > 0.16 ? 0.91 : 0.58))
  }
  for (let i = 0; i < size * size; i++) {
    const u = (i % size) / size,
      v = Math.floor(i / size) / size,
      d = cut(u, v)
    const xy = [cut(u + 0.001, v) - cut(u - 0.001, v), cut(u, v - 0.002) - cut(u, v + 0.002)]
    const n = new T.Vector3(xy[0] * 0.85, xy[1] * 3, 1).normalize()
    normal.set(
      n.toArray().map((x) => Math.round(x * 127 + 128)),
      i * 3,
    )
    const bead = Math.max(0, 1 - Math.min(v, 1 - v) / 0.05)
    orm.set(
      [
        255 - 153 * d - 90 * bead,
        178 + 48 * d + 29 * T.MathUtils.smoothstep(Math.abs(v - 0.5), 0.23, 0.34),
        0,
      ],
      i * 3,
    )
    albedo.set([43 - 18 * d, 45 - 18 * d, 49 - 18 * d], i * 3)
  }
  const map = async (name, data) =>
    w.doc
      .createTexture(name)
      .setMimeType('image/png')
      .setImage(await png(data, size))
  const packed = await map('R18 ORM', orm)
  return w
    .surface('225/45 R18', 1, 1)
    .setBaseColorTexture(await map('R18', albedo))
    .setNormalTexture(await map('R18 normal', normal))
    .setOcclusionTexture(packed)
    .setMetallicRoughnessTexture(packed)
}

export async function wheels(w) {
  const { node, animation, metal, paint, emit, doc } = w
  const mat = await rubber(w)
  const wheelClip = animation('Wheels'),
    steering = animation('Steering')
  const keys = [
    [0, 0],
    [0.5, 0.165],
    [1, 0],
    [1.5, -0.165],
    [2, 0],
  ]
  steering(
    w.rim,
    'rotation',
    keys.map(([t, a]) => [t, rotation(w.rim.getExtras().axis, 15 * a)]),
  )
  let casting, caliper
  for (const code of ['FL', 'FR', 'RL', 'RR']) {
    const front = code[0] === 'F',
      left = code[1] === 'L',
      r = 0.32985
    const hub = node('Steering_' + code, [
      (front ? 0.755 : 0.75) * (left ? -1 : 1),
      r,
      front ? -1.2755 : 1.3445,
    ])
    const spin = node('WheelSpin_' + code, undefined, hub).setExtras({ radius: r })
    const brake = node('BrakeCaliper_' + code, undefined, hub)
    const visual = node('R18_' + code, undefined, spin)
    if (left) {
      visual.setRotation([0, 1, 0, 0])
      brake.setRotation([0, 1, 0, 0])
    }
    if (front)
      steering(
        hub,
        'rotation',
        keys.map(([t, a]) => [t, rotation([0, 1, 0], a)]),
      )
    wheelClip(
      spin,
      'rotation',
      Array.from({ length: 5 }, (_, i) => [i / 4, rotation([1, 0, 0], (-i * tau) / 4)]),
    )
    if (casting) {
      visual.setMesh(casting)
      brake.setMesh(caliper)
      continue
    }
    casting = doc.createMesh('R18')
    visual.setMesh(casting)
    caliper = doc.createMesh('FloatingCaliper')
    brake.setMesh(caliper)
    const lathe = (section, n = 48) =>
      new T.LatheGeometry(
        section.map(([x, y]) => new T.Vector2(y, x)),
        n,
      ).rotateZ(-Math.PI / 2)
    const half = [
      [0.101, 0.221],
      [0.107, 0.232],
      [0.1125, 0.268],
      [0.11, 0.298],
      [0.102, 0.317],
      [0.094, 0.325],
      [0.086, 0.329],
      [0.081, r],
    ]
    const tyre = lathe([...half.map(([x, y]) => [-x, y]), ...half.reverse()], 60)
    const uv = tyre.attributes.uv,
      v = [0, 0.03, 0.085, 0.134, 0.164, 0.18, 0.19, 0.201]
    for (let i = 0; i < uv.count; i++) {
      const j = i % 16
      uv.setY(i, j < 8 ? v[j] : 1 - v[15 - j])
    }
    emit(casting, tyre, mat)
    const add = (g, c = 0x343b44) => paint(visual, metal, c, g)
    add(
      lathe([
        [-0.106, 0.227],
        [-0.103, 0.208],
        [0.082, 0.208],
        [0.096, 0.218],
        [0.104, 0.219],
      ]),
    )
    add(
      lathe([
        [0.104, 0.218],
        [0.107, 0.221],
        [0.107, 0.226],
        [0.102, 0.229],
      ]),
      0xe0e2e4,
    )
    add(
      lathe(
        [
          [0.024, 0.06],
          [0.024, 0.155],
          [0.028, 0.16],
          [0.041, 0.16],
          [0.043, 0.152],
          [0.043, 0.06],
        ],
        40,
      ),
      0x939597,
    )
    add(
      lathe(
        [
          [0.043, 0.091],
          [0.048, 0.078],
          [0.084, 0.07],
          [0.09, 0.055],
          [0.09, 0],
        ],
        30,
      ),
    )
    add(
      lathe(
        [
          [0.089, 0.027],
          [0.093, 0.025],
          [0.094, 0],
        ],
        20,
      ),
      0xc0c7ca,
    )
    add(
      lathe(
        [
          [0.094, 0.021],
          [0.096, 0.019],
          [0.096, 0],
        ],
        20,
      ),
      0x212327,
    )
    for (let i = 0; i < 5; i++) {
      for (const r of [0.13, 0.148])
        for (let j = 0; j < 5; j++) {
          const a = ((i * 5 + j) * tau) / 25 + (r - 0.13) * 5
          add(rod([0.043, r, 0], [0.0438, r, 0], 0.003, 5).rotateX(a), 0x2a2c2e)
        }
      const a = (i * tau) / 5
      add(rod([0.089, 0.044, 0], [0.097, 0.044, 0], 0.009, 6).rotateX(a), 0xd3d5d7)
      for (const s of [-1, 1]) {
        // Парные спицы с тёмной выемкой и фрезерованной асимметричной полкой.
        const blade = (cap) => {
          const g = box([0, 0, 0], [1, 1, 1]),
            p = g.attributes.position
          for (let j = 0; j < p.count; j++) {
            const t = p.getY(j) + 0.5
            const z =
              (0.011 + 0.053 * t) * s +
              p.getZ(j) * ((cap ? 0.016 : 0.031) + t * (cap ? 0.035 : 0.036)) +
              (cap ? 0.005 * s : 0) +
              t * 0.013
            p.setXYZ(
              j,
              0.086 + 0.014 * t + (p.getX(j) - 0.5) * (cap ? 0.003 : 0.028) + (cap ? 0.0035 : 0),
              0.049 + 0.167 * t,
              z,
            )
          }
          g.computeVertexNormals()
          return g.rotateX(a)
        }
        add(blade(false), 0x25282c)
        add(blade(true), 0xe0e0df)
      }
    }
    for (const [c, g] of [
      [0x696e73, panel([0.027, 0, 0.146], [0.062, 0.129, 0.062], 0.017, 0.005)],
      [0x898c8e, box([0.059, 0, 0.142], [0.013, 0.09, 0.04])],
    ])
      paint(brake, metal, c, g)
  }
}
