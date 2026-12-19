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
    ring(0, rim - 0.022, rim, 0.92 * lip, 0xb2751d, 72)
    drum(-0.062, 0.062, 0.032, 0x414244)
    for (const s of [-1, 1]) {
      ring(s * lip, rim - 0.021, rim + 0.006, 0.004, 0xe6a135, 72)
      drum(0.027 * s, 0.039 * s, 0.052, 0x5f6262)
      drum(0.057 * s, 0.103 * s, 0.016, 0xb6b8bf, 12)
      for (let i = 0; i < 18; i++) {
        const angle = (tau * (i + (s > 0 ? 0.5 : 0))) / 18
        const polar = (x, r, t) => [x, r * Math.sin(t), r * Math.cos(t)]
        const root = polar(0.032 * s, 0.045, angle + (i % 2 ? 0.43 : -0.43))
        const head = polar(0.014 * s, rim - 0.019, angle)
        finish(rod(root, head, 0.0023, 5), 0xd3d5d9)
        finish(rod(head, polar(0.014 * s, rim - 0.033, angle), 0.004, 6), 0x706c64)
      }
      if (!front && s < 0) {
        ring(-0.091, 0.068, 0.107, 0.005, 0x747377)
        for (let j = 0; j < 6; j++)
          finish(box([-0.075, 0, 0.052], [0.04, 0.024, 0.073]).rotateX((j * tau) / 6), 0x636468)
        continue
      }
      const x = s * (front ? 0.067 : 0.072),
        disc = front ? 0.16 : 0.13
      ring(x, disc - 0.034, disc, 0.0027, 0xb6b4af, 64)
      ring(x, 0.043, 0.057, 0.003, 0x39383b)
      for (let i = 0; i < 10; i++) {
        const a = (tau * i) / 10
        finish(
          box([x, 0, (disc - 0.034 + 0.049) / 2], [0.005, 0.023, disc - 0.066], 0.19).rotateX(a),
          0x66635f,
        )
        finish(
          rod([x - 0.005, 0, disc - 0.035], [x + 0.005, 0, disc - 0.035], 0.007, 8).rotateX(a),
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
      const caliper = (g, c = 0x323336) => paint(brake, trim, c, g.rotateX(front ? -0.36 : -2.13))
      caliper(box([x, 0, disc - 0.006], [0.054, 0.116, 0.052]))
      for (const sign of [-1, 1]) {
        caliper(
          rod(
            [x, sign * 0.028, disc - 0.011],
            [x + s * 0.031, sign * 0.028, disc - 0.011],
            0.022,
            10,
          ),
          0x494848,
        )
        caliper(
          rod(
            [x + s * 0.03, sign * 0.028, disc - 0.011],
            [x + s * 0.034, sign * 0.028, disc - 0.011],
            0.008,
            6,
          ),
          0x999999,
        )
        caliper(rod([x + s * 0.021, sign * 0.028, disc - 0.02], [s * 0.096, 0, 0.021], 0.012, 8))
      }
    }
  }
}
