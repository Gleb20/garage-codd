import * as T from 'three'
import { rod, box, tau, sides } from '../moskvich/parts.mjs'

// Кольца собраны вокруг X. Координата шва совпадает на обоих концах окружности.
export function drum(x, y, z, profile, steps = 64, repeats = 1) {
  const g = new T.LatheGeometry(
    profile.map(([r, a]) => new T.Vector2(r, a)),
    steps,
  )
    .rotateZ(-Math.PI / 2)
    .translate(x, y, z)
  const uv = g.attributes.uv
  for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * repeats)
  return g
}
export function wheels(w, frame, steer) {
  const { part, draw, metal, animation, spin } = w
  const roll = animation('Wheels')
  for (const front of [true, false]) {
    const tag = front ? 'FX' : 'RX',
      z = front ? -0.62 : 0.62,
      y = 0.378
    const hub = part('Steering_' + tag, [0, y, z], front ? steer : frame)
    const wheel = part('WheelSpin_' + tag, [0, y, z], hub).setExtras({ radius: y, section: 0.051 })
    const brake = part('BrakeCaliper_' + tag, [0, y, z], hub)
    rolling(w, wheel, front)
    draw(hub, rod([-0.122, y, z], [0.122, y, z], 0.009, 10), 0x98989b, metal)
    const d = front ? 1 : -1
    draw(brake, box([-0.079, 0.447, z + d * 0.053], [0.023, 0.052, 0.04], d * 0.61))
    draw(brake, box([-0.062, 0.463, z + d * 0.067], [0.027, 0.023, 0.052], d * 0.61), 0x33373b)
    draw(brake, rod([-0.087, 0.414, z + d * 0.01], [-0.087, 0.46, z + d * 0.067], 0.008))
    for (const s of sides)
      draw(
        brake,
        rod(
          [-0.094, 0.444 + s * 0.012, z + d * (0.051 - s * 0.008)],
          [-0.089, 0.444 + s * 0.012, z + d * (0.051 - s * 0.008)],
          0.005,
          6,
        ),
        0xb6b8bf,
        metal,
      )
    const mud = part('Fender_' + tag, [0, y, z], hub)
    const a = front ? -0.63 : -1.35,
      b = front ? 1.13 : 1.04
    for (const s of sides) {
      const end = [s * 0.056, y + 0.406 * Math.cos(b - 0.14), z + 0.406 * Math.sin(b - 0.14)]
      draw(mud, rod(front ? [s * 0.092, 0.516, -0.57] : [s * 0.078, 0.546, 0.68], end, 0.0023, 6))
    }
    const guard = new T.LatheGeometry(
      [
        [-0.055, 0.384],
        [-0.053, 0.397],
        [-0.045, 0.402],
        [0, 0.406],
        [0.045, 0.402],
        [0.053, 0.397],
        [0.055, 0.384],
        [0.052, 0.383],
        [0.049, 0.395],
        [0, 0.401],
        [-0.049, 0.395],
        [-0.052, 0.383],
        [-0.055, 0.384],
      ].map(([x, r]) => new T.Vector2(r, x)),
      40,
      a + Math.PI / 2,
      b - a,
    )
      .rotateZ(Math.PI / 2)
      .rotateY(Math.PI)
      .translate(0, y, z)
    draw(mud, guard, 0x34373c)
    roll(wheel, 'rotation', spin(-tau * 2.5))
  }
}

// У BoxGeometry и CylinderGeometry одна группа индексов на грань или крышку.
function withoutFace(geometry, face) {
  const { start, count } = geometry.groups[face]
  const ids = geometry.index.array
  geometry.setIndex([...ids.subarray(0, start), ...ids.subarray(start + count)])
  geometry.clearGroups()
  return geometry
}

// Сразу строим в системе оси. Сборщик сможет разделить между колёсами
// одинаковые буферы металла без погрешности вычитания смещения ±620 мм.
function rolling(w, wheel, front) {
  const { paint, emit, trim, metal } = w
  const at = (g, c = 0x23252b, m = trim) => paint(wheel, m, c, g)
  const ring = (r, x, t, n = 56) =>
    new T.TorusGeometry(r, t, 5, n).rotateY(Math.PI / 2).translate(x, 0, 0)
  const disk = (r, a, b, c) => at(rod([a, 0, 0], [b, 0, 0], r, 32), c, metal)
  const p = []
  for (let i = 0; i <= 16; i++) {
    const t = (Math.PI * (i - 8)) / 16
    p.push([0.323 + 0.055 * Math.cos(t), 0.051 * Math.sin(t)])
  }
  for (const s of sides) {
    at(
      drum(
        0,
        0,
        0,
        [[0.281, s * 0.031], [0.291, s * 0.039], [0.319, s * 0.05], s < 0 ? p[0] : p.at(-1)],
        72,
      ),
      0x212327,
    )
    at(ring(0.301, s * 0.044, 0.0018, 72), 0x46484c)
    at(ring(0.286, s * 0.036, 0.002), 0x818389, metal)
    for (let i = 0; i < 56; i++) {
      const a = (i * tau) / 56
      // Внутренняя грань целиком в покрышке. При |x|=34,5 мм
      // выступ заканчивается на 359,7 мм, протектор выше 362 мм.
      const lug = box(
        [s * 0.04, 0.357 * Math.cos(a), 0.357 * Math.sin(a)],
        [0.011, 0.005, 0.021],
        a,
      )
      at(withoutFace(lug, s > 0 ? 1 : 0), 0x1e2025)
    }
  }
  emit(wheel, drum(0, 0, 0, p, 80, 15), w.tread)
  at(
    drum(
      0,
      0,
      0,
      [
        [0.29, -0.039],
        [0.279, -0.037],
        [0.264, -0.021],
        [0.264, 0.021],
        [0.279, 0.037],
        [0.29, 0.039],
        [0.292, -0.039],
      ],
      72,
    ),
    0x353942,
    metal,
  )
  disk(0.082, -0.042, 0.042, 0x292d32)
  for (const s of sides) {
    disk(0.086, s * 0.033, s * 0.038, 0x46484d)
    disk(0.064, s * 0.042, s * 0.046, 0x32353a)
    at(ring(0.055, s * 0.046, 0.0016, 40), 0x57595b, metal)
    for (let i = 0; i < 18; i++) {
      const a = (tau * (i * 2 + (s + 1) / 2)) / 36,
        b = a + (i % 2 ? 0.54 : -0.54)
      const point = (x, r, t) => [
        s * (x + (i % 2 ? 0.003 : -0.003)),
        r * Math.cos(t),
        r * Math.sin(t),
      ]
      // Снимаем только торцы внутри обода. На радиусе 264,68–265,33 мм
      // все их вершины в пределах ±16,49 мм при полуширине обода 21 мм.
      at(
        withoutFace(rod(point(0.035, 0.081, b), point(0.011, 0.265, a), 0.00135, 5), 1),
        0x34383b,
        metal,
      )
      at(
        withoutFace(rod(point(0.012, 0.256, a), point(0.011, 0.265, a), 0.0025, 5), 1),
        0x888986,
        metal,
      )
      if (i % 3 === 0)
        at(rod(point(0.042, 0.072, b), point(0.046, 0.072, b), 0.003, 6), 0x888b8c, metal)
    }
  }
  // Оранжевые катафоты на правом ряду. Координата посадки находится
  // на отрезке конкретной спицы, а не на условной радиальной линии.
  for (const i of front ? [3, 12] : [8, 17]) {
    const a = (tau * (i * 2 + 1)) / 36,
      b = a + (i % 2 ? 0.54 : -0.54)
    const Y = 0.32 * 0.081 * Math.cos(b) + 0.68 * 0.265 * Math.cos(a)
    const Z = 0.32 * 0.081 * Math.sin(b) + 0.68 * 0.265 * Math.sin(a)
    const angle = Math.atan2(Z, Y)
    at(rod([0.018 + (i % 2 ? 0.003 : -0.003), Y, Z], [0.033, Y, Z], 0.004, 6), 0x555351)
    at(box([0.03, Y, Z], [0.006, 0.042, 0.076], angle), 0xff9f09, w.glass)
    for (let k = -2; k <= 2; k++)
      at(
        box(
          [0.033, Y - 0.014 * k * Math.sin(angle), Z + 0.014 * k * Math.cos(angle)],
          [0.002, 0.038, 0.002],
          angle,
        ),
        0xffc530,
      )
  }
  const rotor = -0.062
  at(
    drum(rotor, 0, 0, [
      [0.092, -0.001],
      [0.092, 0.001],
      [0.08, 0.001],
      [0.08, -0.001],
      [0.092, -0.001],
    ]),
    0xcacdd0,
    metal,
  )
  disk(0.031, rotor - 0.002, rotor + 0.002, 0xb7bdc3)
  for (let i = 0; i < 8; i++) {
    const a = (tau * i) / 8
    at(
      rod(
        [rotor, 0.024 * Math.cos(a), 0.024 * Math.sin(a)],
        [rotor, 0.084 * Math.cos(a + 0.48), 0.084 * Math.sin(a + 0.48)],
        0.005,
        6,
      ),
      0xbfc4c9,
      metal,
    )
  }
  for (let i = 0; i < 32; i++) {
    const a = (tau * i) / 32
    at(
      rod(
        [rotor - 0.0012, 0.086 * Math.cos(a), 0.086 * Math.sin(a)],
        [rotor + 0.0012, 0.086 * Math.cos(a), 0.086 * Math.sin(a)],
        0.0026,
        6,
      ),
      0x303136,
    )
  }
}
