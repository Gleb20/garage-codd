import { cheek, sleeve } from './surfaces.mjs'
import { transmission } from './chain.mjs'
import * as T from 'three'
import { rod, box, tau, rotation } from '../moskvich/parts.mjs'

// Сечение в осевой плоскости. Внешний радиус задаёт и качение, и контакт в наклоне.
function lathe(profile, n, repeat = 1) {
  const g = new T.LatheGeometry(
    profile.map(([x, r]) => new T.Vector2(r, x)),
    n,
  ).rotateZ(-Math.PI / 2)
  const uv = g.attributes.uv
  for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * repeat)
  return g
}
export function wheels(w) {
  const { node, paint, metal, trim } = w
  const spin = w.animation('Wheels')
  for (const front of [true, false]) {
    const key = front ? 'FX' : 'RX',
      r = front ? 0.3293 : 0.3209,
      half = front ? 0.055 : 0.075,
      z = front ? -0.7655 : 0.7655
    const parent = front ? w.steer : w.frame
    const hub = node(
      'Steering_' + key,
      [0, r, z].map((x, i) => x - parent.getTranslation()[i]),
      parent,
    )
    const wheel = node('WheelSpin_' + key, [0, 0, 0], hub).setExtras({ radius: r, section: half })
    const brake = node('BrakeCaliper_' + key, [0, 0, 0], hub)
    spin(
      wheel,
      'rotation',
      Array.from({ length: 13 }, (_, i) => [i / 12, rotation([1, 0, 0], (-2 * i) / (12 * r))]),
    )
    const rim = front ? 0.2413 : 0.2159,
      lip = front ? 0.038 : 0.057
    const profile = [
      [-lip, rim - 0.005],
      [-half * 0.94, r - half * 1.28],
    ]
    for (let i = -6; i <= 6; i++)
      profile.push([
        half * Math.sin((i * Math.PI) / 12),
        r - half + half * Math.cos((i * Math.PI) / 12),
      ])
    profile.push([half * 0.94, r - half * 1.28], [lip, rim - 0.005])
    w.emit(
      wheel.setMesh(w.doc.createMesh('Spokes_' + key)).getMesh(),
      lathe(profile, 96, 12),
      w.rubber,
    )
    const finish = (g, c = 0xa2a6a6) => paint(wheel, metal, c, g)
    const drum = (a, b, rad, c, n = 24) => finish(rod([a, 0, 0], [b, 0, 0], rad, n), c)
    const ring = (x, inner, outer, d, c, n = 48) =>
      finish(
        lathe(
          [
            [-d, inner],
            [-d, outer],
            [d, outer],
            [d, inner],
            [-d, inner],
          ],
          n,
        ).translate(x, 0, 0),
        c,
      )
    ring(0, rim - 0.022, rim, lip - 0.003, 0xb2751d, 52)
    drum(-0.062, 0.062, 0.032, 0x414244)
    for (const s of [-1, 1]) {
      ring(s * lip, rim - 0.021, rim + 0.006, 0.004, 0xe6a135, 56)
      drum(0.027 * s, 0.039 * s, 0.052, 0x5f6262)
      drum(0.057 * s, 0.082 * s, 0.016, 0xb6b8bf, 12)
      for (let i = 0; i < 18; i++) {
        const angle = (tau * (i + (s > 0 ? 0.5 : 0))) / 18
        const polar = (x, r, t) => [x, r * Math.sin(t), r * Math.cos(t)]
        const root = polar(0.032 * s, 0.045, angle + (i % 2 ? 0.43 : -0.43))
        const head = polar(0.014 * s, rim - 0.019, angle)
        finish(sleeve(root, head, 0.0023, 5), 0xd3d5d9)
        finish(sleeve(head, polar(0.014 * s, rim - 0.033, angle), 0.004, 5, true), 0x706c64)
      }
      if (!front && s < 0) {
        transmission(w, wheel)
        continue
      }
      const x = s * (front ? 0.067 : 0.072),
        disc = front ? 0.16 : 0.13
      ring(x, disc - 0.034, disc, 0.0027, 0xb6b4af, 56)
      ring(x, 0.043, 0.057, 0.003, 0x39383b, 30)
      for (let i = 0; i < 10; i++) {
        const a = (tau * i) / 10
        finish(
          box([x, 0, (disc - 0.034 + 0.049) / 2], [0.005, 0.023, disc - 0.066], 0.19).rotateX(a),
          0x66635f,
        )
        finish(
          sleeve([x, 0, disc - 0.035], [x + s * 0.005, 0, disc - 0.035], 0.007, 7, true).rotateX(a),
          0xc0ad83,
        )
      }
      // Тёмные устья отверстий на внешней поверхности диска.
      for (let i = 0; i < 64; i++) {
        const a = (tau * i) / 64,
          d = disc - (i % 2 ? 0.011 : 0.023)
        finish(
          new T.CircleGeometry(0.0036, 6)
            .rotateY((s * Math.PI) / 2)
            .translate(x + s * 0.00285, 0, d)
            .rotateX(a),
          0x222123,
        )
      }
      // Две щеки разделены пазом под диск. Мостики охватывают его
      // снаружи, крепёж к стакану и оси проходит с внешней стороны.
      const caliper = (g, c = 0x323336, m = trim) =>
        paint(brake, m, c, g.rotateX(front ? -0.07 : -1.99))
      const face = 1000 * x,
        r = disc * 1000
      caliper(
        cheek(
          face - s * 11,
          10,
          [
            [r - 32, -39],
            [r + 9, -36],
            [r + 9, 36],
            [r - 32, 39],
          ],
          1,
        ),
      )
      caliper(
        cheek(
          face + s * 18,
          23,
          [
            [r - 26, -53],
            [r - 5, -58],
            [r + 14, -41],
            [r + 17, 28],
            [r + 8, 49],
            [r - 19, 54],
            [r - 36, 34],
            [r - 36, -34],
          ],
          2,
        ),
      )
      caliper(
        cheek(
          face + s * 24,
          11,
          [
            [10, -18],
            [r - 33, -47],
            [r - 16, -23],
            [r - 80, -9],
            [r - 34, 28],
            [r - 20, 46],
            [r - 50, 48],
            [9, 17],
          ],
          1,
        ),
        0x24252a,
      )
      for (const d of [-1, 1]) {
        caliper(box([x, d * 0.026, disc + 0.009], [0.034, 0.022, 0.012]), 0x36383b)
        const pin = (a, b, y, z, r, c, n = 8) =>
          caliper(sleeve([x + s * a, y, z], [x + s * b, y, z], r, n, true), c, metal)
        pin(0.025, 0.034, d * 0.022, disc - 0.011, 0.021, 0x555659, 12)
        pin(0.033, 0.036, d * 0.022, disc - 0.011, 0.016, 0x313336, 10)
        pin(0.026, 0.034, d * 0.041, disc - 0.024, 0.0065, 0xbabcbe, 6)
      }
      caliper(box([x + s * 0.037, 0, disc - 0.009], [0.004, 0.051, 0.014]), 0x44464b)
    }
  }
}
