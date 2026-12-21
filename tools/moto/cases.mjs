import { box, pipe, rod, rotation } from '../moskvich/parts.mjs'

import * as T from 'three'

// Две хорды на четверть угла, отдельные ряды для плоскости и фасок.
function panel(center, [w, h, d], r, b, rx = 0) {
  const points = []
  for (let i = 0; i < 4; i++)
    for (let j = 0; j <= 2; j++) {
      const a = ((i + j / 2) * Math.PI) / 2
      points.push(
        new T.Vector2(
          (i === 0 || i === 3 ? 1 : -1) * (w / 2 - r) + (r - b) * Math.cos(a),
          (i < 2 ? 1 : -1) * (h / 2 - r) + (r - b) * Math.sin(a),
        ),
      )
    }
  return new T.ExtrudeGeometry(new T.Shape(points), {
    depth: d - 2 * b,
    bevelSize: b,
    bevelThickness: b,
    bevelSegments: 1,
  })
    .translate(0, 0, b - d / 2)
    .rotateX(rx)
    .translate(...center)
}

export function cases(w, all) {
  const { node, frame, paint, metal, trim } = w
  const silver = w.surface('Brushed aluminium', 0.34, 0.52)
  for (const s of [-1, 1, 0]) {
    const side = !!s,
      key = s < 0 ? 'Left' : s ? 'Right' : 'Top'
    const base = node(key + 'Box', undefined, frame)
    const x = s * 0.342,
      z = side ? 0.776 : 1.046,
      y = side ? 0.545 : 1.043
    const a = side ? 0.112 : 0.172,
      b = side ? 0.214 : 0.125,
      h = side ? 0.339 : 0.216
    const hinge = [x + s * a, y + h, z + (side ? 0 : b)]
    const lid = node(key + 'Lid', hinge, base)
    const cargo = node(key + 'Gear', undefined, base)
    const shell = (g, c = 0xc6c7c6, m = silver) => paint(base, m, c, g)
    const cover = (g, c = 0x23252a, m = trim) =>
      paint(lid, m, c, g.translate(...hinge.map((v) => -v)))
    const dark = 0x242528
    const bottom = y + h
    shell(panel([x, y + 0.01, z], [2 * a, 2 * b, 0.02], 0.022, 0.003, Math.PI / 2))
    shell(box([x, y + 0.023, z], [2 * a - 0.018, 0.012, 2 * b - 0.022]), dark, trim)
    for (const d of [-1, 1]) {
      shell(box([x + d * (a - 0.006), y + h / 2, z], [0.012, h, 2 * b - 0.03]))
      shell(box([x, y + h / 2, z + d * (b - 0.006)], [2 * a - 0.03, h, 0.012]))
      shell(
        box([x + d * (a - 0.012), bottom - 0.002, z], [0.022, 0.008, 2 * b - 0.047]),
        dark,
        trim,
      )
      shell(
        box([x, bottom - 0.002, z + d * (b - 0.012)], [2 * a - 0.047, 0.008, 0.022]),
        dark,
        trim,
      )
      for (const e of [-1, 1]) {
        const X = x + d * (a - 0.017),
          Z = z + e * (b - 0.017)
        shell(rod([X, y, Z], [X, bottom, Z], 0.017, 12))
        shell(
          panel(
            [x + d * (a - 0.031), y + 0.031, z + e * (b - 0.046)],
            [0.068, 0.096, 0.065],
            0.015,
            0.004,
            Math.PI / 2,
          ),
          dark,
          trim,
        )
        cover(
          panel(
            [x + d * (a - 0.031), bottom + 0.04, z + e * (b - 0.046)],
            [0.068, 0.096, 0.053],
            0.015,
            0.004,
            Math.PI / 2,
          ),
        )
        for (const Y of [y + 0.031, y + 0.083, bottom - 0.03, bottom + 0.043]) {
          const bolt = rod([x + d * (a - 0.003), Y, Z], [x + d * (a + 0.005), Y, Z], 0.005, 6)
          if (Y > bottom) cover(bolt, 0x939597, metal)
          else shell(bolt, 0x939597, metal)
        }
      }
      const pivot = side ? [0, 0, d * 0.123] : [d * 0.097, 0, 0]
      const point = (t) => hinge.map((v, i) => v + pivot[i] + (i === (side ? 2 : 0) ? t : 0))
      shell(rod(point(-0.034), point(0.034), 0.009), dark, trim)
      shell(
        box(
          point(0).map((v, i) => (i === 1 ? v - 0.02 : v)),
          side ? [0.008, 0.044, 0.052] : [0.052, 0.044, 0.008],
        ),
        dark,
        trim,
      )
      cover(rod(point(-0.016), point(0.016), 0.01, 10), 0xbfc6cc, metal)
    }
    cover(
      panel([x, bottom + 0.035, z], [2 * a, 2 * b, 0.058], 0.018, 0.004, Math.PI / 2),
      0xc8cacb,
      silver,
    )
    cover(
      panel(
        [x, bottom + 0.005, z],
        [2 * a - 0.052, 2 * b - 0.052, 0.009],
        0.016,
        0.002,
        Math.PI / 2,
      ),
      0x47494c,
    )
    const handle = (t, lift) => [x + (side ? 0 : t), bottom + 0.06 + lift, z + (side ? t : 0)]
    cover(
      pipe(
        [handle(-0.105, 0), handle(-0.073, 0.022), handle(0.073, 0.022), handle(0.105, 0)],
        0.014,
        8,
      ),
    )
    for (const d of [-1, 1])
      cover(rod(handle(d * 0.104, -0.008), handle(d * 0.104, 0.009), 0.021, 10))
    const latch = [x, bottom - 0.042, z - b]
    shell(box(latch, [0.056, 0.082, 0.015]), dark, trim)
    shell(
      rod([x, bottom - 0.052, z - b], [x, bottom - 0.052, z - b - 0.012], 0.012, 10),
      0xbcbcc0,
      metal,
    )
    cover(box([x, bottom + 0.03, z - b], [0.056, 0.047, 0.016]))
    if (side) {
      base.setMesh(w.doc.createMesh(key + 'CasePrint'))
      const print = (i, c) =>
        w.emit(base.getMesh(), all[i][s < 0 ? 0 : 1].translate(c, 0, 0), w.print)
      // Координаты островов уже переведены в метры.
      print(0, s * 0.002)
      const stripe = all[7][s < 0 ? 0 : 1]
      // Задний загиб исходной наклейки пересекает стенку нового кофра.
      // Оставляем боковину до начала скоса, вместе с её исходными UV.
      const sideFaces = []
      for (let i = 0; i < stripe.index.count; i += 3) {
        const face = stripe.index.array.subarray(i, i + 3)
        if (face.some((v) => stripe.attributes.position.getZ(v) < 0.964)) sideFaces.push(...face)
      }
      stripe.setIndex(sideFaces)
      stripe.translate(0, -0.644, 0).scale(1, 0.73, 1).translate(0, 0.64, 0)
      print(7, s * 0.002)
    } else {
      // Дно опирается на штатную площадку багажника.
      shell(panel([0, 1.15, 0.918], [0.213, 0.132, 0.029], 0.03, 0.005), dark, trim)
    }
    const clip = w.animation(key + 'Case')
    clip(
      lid,
      'rotation',
      Array.from({ length: 21 }, (_, i) => [
        i * 0.048,
        rotation(side ? [0, 0, -s] : [1, 0, 0], (1.84 * (1 - Math.cos((i * Math.PI) / 20))) / 2),
      ]),
    )
    const gear = (g, c, m = trim) => paint(cargo, m, c, g.translate(0, side ? -0.005 : 0, 0))
    if (s < 0) {
      // Стопка складных конусов и огнетушитель.
      for (let i = 0; i < 3; i++) {
        const Y = 0.772 + 0.028 * i
        gear(panel([x, Y, 0.696], [0.158, 0.156, 0.024], 0.016, 0.002, Math.PI / 2), 0xf6540a)
        gear(rod([x, Y, 0.696], [x, Y + 0.03, 0.696], 0.072, 24, 0.065), 0xff6210)
      }
      for (let i = 0; i < 4; i++)
        gear(
          rod(
            [x, 0.856 + i * 0.005, 0.696],
            [x, 0.861 + i * 0.005, 0.696],
            0.061 - i * 0.009,
            24,
            0.056 - i * 0.009,
          ),
          i % 2 ? 0xf93d00 : 0xffffff,
        )
      gear(rod([x, 0.58, 0.899], [x, 0.816, 0.899], 0.053, 24, 0.051), 0xcb1713)
      gear(rod([x, 0.816, 0.899], [x, 0.84, 0.899], 0.051, 20, 0.014), 0xff3018)
      gear(box([x, 0.858, 0.899], [0.022, 0.025, 0.113]), dark)
      gear(rod([x, 0.83, 0.899], [x, 0.863, 0.899], 0.016, 10), 0xc29755, metal)
      gear(
        pipe(
          [
            [x, 0.853, 0.94],
            [x + 0.062, 0.843, 0.961],
            [x + 0.072, 0.698, 0.907],
          ],
          0.008,
        ),
        dark,
      )
    } else if (s) {
      gear(panel([x, 0.804, 0.673], [0.164, 0.154, 0.123], 0.02, 0.004, Math.PI / 2), 0x38584b)
      gear(rod([x, 0.852, 0.673], [x, 0.869, 0.673], 0.051, 24), 0x15191e)
      gear(rod([x, 0.864, 0.673], [x, 0.87, 0.673], 0.041, 24), 0xdad7ca)
      gear(box([x, 0.871, 0.673], [0.004, 0.003, 0.052], 0, 0.55), 0xe62e25)
      gear(panel([x, 0.812, 0.874], [0.153, 0.184, 0.086], 0.019, 0.005, Math.PI / 2), 0x20232b)
      for (const d of [-1, 1]) {
        const c = d < 0 ? 0xda3120 : 0x454954
        gear(
          pipe(
            [
              [x + d * 0.041, 0.849, 0.941],
              [x + d * 0.069, 0.862, 0.881],
              [x + d * 0.046, 0.867, 0.831],
            ],
            0.008,
          ),
          c,
        )
        gear(box([x + d * 0.043, 0.866, 0.84], [0.03, 0.022, 0.079], 0, d * 0.29), c)
        gear(box([x + d * 0.03, 0.866, 0.793], [0.021, 0.02, 0.025]), 0xc4753d, metal)
      }
    } else {
      gear(panel([-0.078, 1.175, z], [0.139, 0.197, 0.133], 0.023, 0.006, Math.PI / 2), 0xc81c25)
      for (const d of [-1, 1])
        gear(
          box([-0.078, 1.243, z], d < 0 ? [0.088, 0.003, 0.027] : [0.027, 0.003, 0.088]),
          0xffffff,
        )
      gear(box([0.078, 1.216, z], [0.129, 0.032, 0.19]), 0x245d83)
      gear(box([0.076, 1.234, z], [0.117, 0.005, 0.176]), 0xf0f0e2)
      for (let i = 0; i < 13; i++)
        gear(box([0.076, 1.237, 0.974 + i * 0.012], [0.107, 0.001, 0.001]), 0x7690ae)
      gear(rod([0.13, 1.241, 0.981], [0.119, 1.241, 1.116], 0.005, 8), 0x2d3e64)
    }
    if (!side) gear(box([0.078, 1.14, z], [0.133, 0.12, 0.19]), 0x344c61)
    if (side) gear(box([x, 0.67, z], [0.17, 0.179, 0.368]), 0x323336)
  }
}
