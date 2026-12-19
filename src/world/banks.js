import * as T from 'three'
import { bankLimit, bankWidth, bridge } from './river.ts'
import { ground } from './ring.ts'

const { minX, maxX, waterY, span } = bridge
const smooth = T.MathUtils.smoothstep

// Один ряд поперёк откоса, от подводной подошвы до газона.
// Первая и последняя вершины заходят ниже смежных поверхностей.
function profile(x, d) {
  const edge = bankWidth(x, d)
  const dist = Math.max(minX - x, x - maxX)
  const k = smooth(dist, 0, 18)
  const noise = d * Math.sin(x * 2.7) * 0.09 + Math.sin(x * 0.72) * 0.17
  const crest = T.MathUtils.lerp(span / 2, edge + 0.8 * (bankLimit - edge), k)
  const rise = Math.sin(x * 0.26 + d) * 0.47 + noise
  return [
    [edge - 0.12, waterY - 0.45, '#454132'],
    [edge, waterY, '#484638'],
    [edge + 0.38, waterY + 0.26 + k * 0.11 * noise, '#978566'],
    [edge + 0.74, waterY + 0.49 + k * noise, '#a5a061'],
    [edge + 0.44 * (crest - edge), -4.55 + k * (noise + rise), '#798742'],
    [edge + 0.69 * (crest - edge), -2.27 + k * rise, '#606f37'],
    [crest, bridge.y + k * (0.65 + rise), '#839249'],
    [bankLimit, bridge.y, '#758142'],
    [bankLimit, ground.y - 0.01, '#566538'],
  ]
}

function surface(parent, name, mat) {
  const vertices = [],
    colors = [],
    coords = [],
    indices = []
  const color = new T.Color()
  function row(x, points, d, first) {
    for (const [j, [z, y, tint, gain = 1]] of points.entries()) {
      const i = vertices.length / 3,
        a = i - points.length
      vertices.push(x, y, d * z)
      coords.push(x / 105, (z + y) / 52)
      colors.push(...color.set(tint).multiplyScalar(gain).toArray())
      if (!first && j)
        indices.push(...(d > 0 ? [a - 1, a, i, a - 1, i, i - 1] : [a - 1, i, a, a - 1, i - 1, i]))
    }
  }
  function finish() {
    const geo = new T.BufferGeometry()
    geo.setIndex(indices)
    for (const [attr, array, n] of [
      ['position', vertices, 3],
      ['color', colors, 3],
      ['uv', coords, 2],
    ])
      geo.setAttribute(attr, new T.Float32BufferAttribute(array, n))
    geo.computeVertexNormals()
    const mesh = new T.Mesh(geo, mat)
    mesh.name = name
    parent.add(mesh)
    return mesh
  }
  return { row, finish }
}

export function banks(parent, diff) {
  const terrain = surface(
    parent,
    'Откосы',
    new T.MeshStandardMaterial({ map: diff, vertexColors: true, roughness: 1 }),
  )
  const water = surface(parent, 'Река', new T.MeshLambertMaterial({ vertexColors: true }))
  const r = ground.size / 2
  // Вершины обеих половин воды совпадают на оси. Тень пролёта и
  // затемнение от берега заданы цветом вершин без прохода отражений.
  for (const d of [-1, 1]) {
    for (let x = -r; x <= r; x += Math.abs(x) >= 160 && x !== -160 ? 8 : 1) {
      const w = bankWidth(x, d)
      const shadow = smooth(Math.max(minX - x - 5, x - maxX + 5), -1.6, 1.8)
      const g = 0.22 + 0.78 * shadow
      water.row(
        x,
        [
          [0, waterY, '#4e8d95', g],
          [w * 0.72, waterY, '#427e81', g],
          [w - 0.35, waterY, '#2d5850', g],
          [w + 0.12, waterY, '#273b32', g],
        ],
        d,
        x === -r,
      )
      if (x > minX && x < maxX) continue
      const points = profile(x, d)
      for (const [i, p] of points.entries()) {
        const shade = 0.5 + 0.5 * smooth(Math.max(minX - x, x - maxX), 0, 6)
        p.push((i < 4 ? 3.5 : 4.6) * shade * (1 + 0.11 * Math.sin(x * 2.24 + i)))
      }
      terrain.row(x, points, d, x === -r || x === maxX)
    }
  }
  terrain.finish()
  water.finish()
}
