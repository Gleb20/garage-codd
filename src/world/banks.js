import * as T from 'three'
import { shoreLights } from './shore.js'
import { pier } from './pier.js'
import { bankWidth, bridge, promenade } from './river.ts'
import { bankside, riverWalk } from './bankside.js'
import { quayMaterial } from './quay.js'
import { skyline, residential } from './rostov.js'
import { waterMaterial } from './water.js'
import { ground } from './ring.ts'

export function banks(parent, _diff, m, light, maps) {
  const shade = { value: null }
  const water = waterMaterial(maps)
  const material = quayMaterial(shade, light, water.uniforms)
  const r = ground.size / 2
  const shore = shoreLights()
  bankside(parent, m, material, shore.fixed)
  skyline(parent, material)
  pier(parent, light.lampsPower, light.shadowFade, shore.fixed)

  surface(parent, water, -r, promenade.start)
  const { start, length } = promenade
  const template = new T.Group()
  template.name = 'Продолжение русла'
  riverWalk(template, m, material, shore.repeat)
  residential(template, material, start, length)
  surface(template, water, start, start + length)
  return { shade, uniforms: water.uniforms, template, shore, quay: material }
}

// Общие буферы и материалы, одна группа у катера и по одной с каждой
// стороны. Переносим только дальнюю за плоскостью отсечения (420 м).
export function waterfront(parent, template, lights) {
  const tiles = [template, lights.repeat(template), lights.repeat(template)]
  const { start, length } = promenade
  // Вершинный шейдер воды берёт фазу ряби из position.x. Только
  // её небольшая сетка получает собственные координаты на каждой плите.
  const surfaces = tiles.map((tile, i) => {
    const river = tile.getObjectByName('Река')
    if (i) river.geometry = river.geometry.clone()
    return river
  })
  parent.add(...tiles)
  return function update(x) {
    const first = Math.max(0, Math.floor((x - start) / length) - 1)
    for (let i = 0; i < tiles.length; i++) {
      const index = first + i
      const slot = index % tiles.length
      const tile = tiles[slot]
      const shift = index * length - tile.position.x
      if (shift) {
        const river = surfaces[slot]
        river.geometry.translate(shift, 0, 0)
        tile.position.x += shift
        river.position.x = -tile.position.x
      }
      const local = x - start - tile.position.x
      tile.visible = local > -440 && local < length + 440
    }
  }
}

function surface(parent, water, from, to) {
  // Оба берега в UV каждой вершины. Вода заходит на 54 см под гранит.
  const vertices = [],
    coords = [],
    indices = []
  for (const d of [-1, 1]) {
    for (let x = from; x <= to; x += x < -160 ? 8 : x >= promenade.start ? 4 : 1) {
      const w = bankWidth(x, d)
      const row = vertices.length / 3
      for (const z of [0, w * 0.72, w - 0.35, w + 0.54]) {
        const i = vertices.length / 3,
          a = i - 4
        vertices.push(x, bridge.waterY, d * z)
        coords.push(bankWidth(x, -1), bankWidth(x, 1))
        if (x !== from && i !== row)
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
}
