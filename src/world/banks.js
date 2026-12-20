import * as T from 'three'
import { pier } from './pier.js'
import { bankWidth, bridge } from './river.ts'
import { bankside } from './bankside.js'
import { quayMaterial } from './quay.js'
import { skyline } from './rostov.js'
import { waterMaterial } from './water.js'
import { ground } from './ring.ts'

export function banks(parent, _diff, m, light, maps) {
  const shade = { value: null }
  const water = waterMaterial(maps)
  const material = quayMaterial(shade, light, water.uniforms)
  bankside(parent, m, material)
  skyline(parent, material)
  pier(parent, light.lampsPower, light.shadowFade)

  // Оба берега в UV каждой вершины. Вода заходит на 54 см под гранит.
  const vertices = [],
    coords = [],
    indices = []
  const r = ground.size / 2
  for (const d of [-1, 1]) {
    for (let x = -r; x <= r; x += x < -160 || x >= 160 ? 8 : 1) {
      const w = bankWidth(x, d)
      const row = vertices.length / 3
      for (const z of [0, w * 0.72, w - 0.35, w + 0.54]) {
        const i = vertices.length / 3,
          a = i - 4
        vertices.push(x, bridge.waterY, d * z)
        coords.push(bankWidth(x, -1), bankWidth(x, 1))
        if (x !== -r && i !== row)
          indices.push(...(d > 0 ? [a - 1, a, i, a - 1, i, i - 1] : [a - 1, i, a, a - 1, i - 1, i]))
      }
    }
  }
  const geo = new T.BufferGeometry()
  geo.setIndex(indices)
  geo.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
  geo.setAttribute('uv', new T.Float32BufferAttribute(coords, 2))
  const river = new T.Mesh(geo, water)
  river.name = 'Река'
  parent.add(river)
  return { shade, uniforms: water.uniforms }
}
