import * as T from 'three'
import { rod } from '../moskvich/parts.mjs'

// Контур в плоскости борта, размеры в мм. Оси контура — назад и вверх.
export function cheek(x, depth, points, bevel = 1.5) {
  const shape = new T.Shape(points.map(([z, y]) => new T.Vector2(z, y)))
  return new T.ExtrudeGeometry(shape, {
    depth: depth - 2 * bevel,
    bevelEnabled: bevel > 0,
    bevelSegments: 1,
    bevelSize: bevel,
    bevelThickness: bevel,
  })
    .translate(0, 0, -depth / 2 + bevel)
    .rotateY(-Math.PI / 2)
    .translate(x, 0, 0)
    .scale(0.001, 0.001, 0.001)
}

// Концы спиц уходят внутрь ступицы и ниппеля. У наружной втулки
// оставляем только видимый торец, у самой спицы убираем оба.
export function sleeve(a, b, r, n, tip = false) {
  const g = rod(a, b, r, n)
  return g.setIndex(Array.from(g.index.array.slice(0, n * (tip ? 9 : 6))))
}

export function mudguard(w, fork) {
  const shield = w.node('Mudguard', undefined, fork)
  const paint = (g, c = 0x32353a, m = w.trim) => w.paint(shield, m, c, g)
  const xyz = [],
    ids = []
  // Угол от вертикали по ходу от короткого козырька к заднему брызговику.
  // В сечении сохраняем корону, скруглённое плечо и загиб края.
  const profile = [
    [-1, 319],
    [-0.99, 331],
    [-0.9, 342],
    [-0.68, 349],
    [-0.36, 353],
    [0, 354],
    [0.36, 353],
    [0.68, 349],
    [0.9, 342],
    [0.99, 331],
    [1, 319],
  ]
  const n = profile.length
  for (let i = 0; i <= 24; i++) {
    const t = i / 24
    for (const [u, r] of profile) {
      const edge = Math.abs(u),
        a = -0.346 + 1.86 * t + (0.24 * (1 - t) ** 9 - 0.05 * t ** 8) * edge ** 2
      const radius = r + 6 * (1 - t) ** 4 - 5 * t ** 5 + 19 * edge ** 5 * (1 - t) ** 7
      const j = xyz.length / 3
      xyz.push(u * (70 - 5 * t - 4 * (1 - t) ** 7), radius * Math.cos(a), radius * Math.sin(a))
      if (i && j % n) ids.push(j - n - 1, j - 1, j, j - n - 1, j, j - n)
    }
  }
  const g = new T.BufferGeometry()
    .setIndex(ids)
    .setAttribute('position', new T.Float32BufferAttribute(xyz, 3))
    .scale(0.001, 0.001, 0.001)
  g.computeVertexNormals()
  paint(g)
  for (const s of [-1, 1]) {
    // Растяжка у задней кромки, наклонный кожух пера и катафот.
    paint(
      cheek(s * 73, 12, [
        [84, 78],
        [112, 61],
        [282, 123],
        [320, 109],
        [299, 172],
        [271, 181],
        [233, 155],
        [110, 98],
      ]),
      0x212329,
    )
    paint(
      cheek(s * 81, 24, [
        [-44, 32],
        [44, 54],
        [149, 263],
        [154, 299],
        [99, 326],
        [27, 337],
        [61, 310],
        [74, 274],
      ]),
      0x34363a,
    )
    paint(
      cheek(s * 126, 15, [
        [-38, 35],
        [35, 54],
        [154, 282],
        [122, 313],
        [89, 277],
        [64, 245],
      ]),
      0x494c50,
    )
    for (const [y, z] of [
      [63, 1],
      [144, 57],
      [253, 108],
    ]) {
      paint(
        rod([s * 0.133, y / 1000, z / 1000], [s * 0.139, y / 1000, z / 1000], 0.011, 10),
        0x17181c,
      )
      paint(
        rod([s * 0.138, y / 1000, z / 1000], [s * 0.141, y / 1000, z / 1000], 0.005, 6),
        0x999da0,
        w.metal,
      )
    }
    paint(
      cheek(
        s * 136,
        6,
        [
          [64, 157],
          [97, 171],
          [137, 250],
          [103, 264],
        ],
        1,
      ),
      0x222326,
    )
    paint(
      cheek(
        s * 140,
        4,
        [
          [69, 162],
          [94, 174],
          [131, 248],
          [105, 259],
        ],
        1,
      ),
      0xff8a0d,
      w.glass,
    )
  }
}
