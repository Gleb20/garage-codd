import * as T from 'three'
import { batches } from './batches.js'
import { berth, bridge } from './river.ts'
import { random } from './surfaces.js'

// Основания деревьев и валунов попадают точно на рёбра триангуляции откоса.
export function bankside(parent, m, profile) {
  const b = batches(parent, m),
    r = random(17108)
  const vertices = [],
    colors = [],
    rocks = new T.IcosahedronGeometry(1),
    stone = rocks.attributes.position
  const p = new T.Vector3(),
    color = new T.Color()
  function pebble(x, y, z, scale = 1) {
    const size = (0.16 + 0.55 * r() ** 2) * scale
    const a = 6 * r(),
      dx = Math.cos(a),
      dz = Math.sin(a)
    const w = 1.36 * r() + 0.72
    color.set(r() < 0.48 ? '#948879' : '#65685c').multiplyScalar(0.7 + r() * 0.54)
    for (let i = 0; i < stone.count; i++) {
      p.fromBufferAttribute(stone, i)
      vertices.push(
        x + size * (dx * p.x * w - dz * p.z),
        y + p.y * size * 0.82,
        z + size * (dz * p.x * w + dx * p.z),
      )
      const gain = 0.68 + 0.34 * p.y
      colors.push(color.r * gain, color.g * gain, color.b * gain)
    }
  }
  function sedge(x, y, z, d) {
    const size = 0.26 + 0.76 * r()
    for (let i = 0; i < 12; i++) {
      const a = i * 2.4,
        dx = Math.cos(a),
        dz = Math.sin(a)
      const h = size * (0.35 + 0.66 * r()),
        w = 0.02 + 0.032 * r()
      const left = x + 0.68 * dx,
        front = z + d * 0.15 * dz
      vertices.push(
        left - w * dz,
        y - 0.55,
        front - w * dx,
        left + w * dz,
        y - 0.55,
        front + w * dx,
        left + dx * 0.38,
        y + h,
        front + dz * 0.29,
      )
      color.set(i % 4 ? '#96a645' : '#d7c473')
      colors.push(0.052, 0.068, 0.018, 0.052, 0.068, 0.018, color.r, color.g, color.b)
    }
  }
  const tones = ['#bfd3c1', '#edf1be', '#afc6af', '#dbdda2']
  for (const d of [-1, 1])
    for (let x = -156; x <= 156; x++) {
      const dist = Math.max(bridge.minX - x, x - bridge.maxX)
      if (dist < 2) continue
      const bank = profile(x, d)
      function plant(j, h, width, shade) {
        const [edge, y] = bank[j]
        if (edge - width / 2 <= 10 || dist < width / 2 + 1) return
        const leaf = m.trees[Math.floor(r() * 3)]
        const a = r() * Math.PI
        if (d === 1 && Math.abs(berth.x - x) < width / 2 + 1.6) return
        for (const yaw of [a, a + Math.PI / 2])
          b.face(leaf, x, y + 0.45 * h - 0.09, edge * d, width, h, yaw, shade)
      }
      const stand = 0.5 + 0.3 * Math.sin(x * 0.29 + d) + 0.2 * Math.sin(x * 0.11 - d)
      if (r() < 0.32 + stand * 0.34) {
        const h = 4 + (4 + 7 * stand) * r()
        plant(6, h, h * (0.58 + r() * 0.27), tones[Math.floor(4 * r())])
      }
      if (d === 1 && x >= berth.from - 2 && x <= berth.to + 2) continue
      if (r() < 0.3 + stand * 0.52) {
        const h = 1.3 + r() * 3.4
        plant(r() < 0.5 ? 4 : 5, h, h * 1.52, '#d1d795')
      }
      if (dist > 100) continue
      if (bank[1][0] < bridge.channelWidth / 2 + 1.6) continue
      const [z, y] = bank[2]
      if (r() < 0.41) pebble(x, y - 0.07, d * z)
      if (r() < 0.19) pebble(x, y - 0.22, d * (z - 0.37))
      if (r() < 0.25 + stand * 0.52) {
        sedge(x, y, d * z, d)
        if (r() < 0.7) sedge(x, bank[3][1], d * bank[3][0], d)
      }
    }
  // Каменная наброска у подошвы конусов. Весь габарит остаётся
  // за линией воды даже у самого узкого места рядом с устоем.
  for (const start of [bridge.minX, bridge.maxX])
    for (const d of [-1, 1]) {
      for (let i = 1; i <= 11; i++) {
        const x = start + Math.sign(start) * i
        const row = profile(x, d)
        for (let j = 0; j < 6; j++) {
          const shift = r() - 0.5
          const index = j < 3 ? 3 : 2
          const [z, y] = row[index]
          const [nextZ, nextY] = profile(x + Math.sign(shift), d)[index]
          const side = T.MathUtils.lerp(z, nextZ, Math.abs(shift))
          const height = T.MathUtils.lerp(y, nextY, Math.abs(shift))
          pebble(x + shift, height - 0.035, d * side, j < 3 ? 0.63 : 0.31)
        }
        if (i % 2 === 0) sedge(x, row[3][1], d * row[3][0], d)
      }
    }
  // Геометрия камней и осоки объединена для обеих сторон.
  rocks.dispose()
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  geo.computeVertexNormals()
  const mesh = new T.Mesh(
    geo,
    new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide }),
  )
  mesh.name = 'Камни и осока'
  parent.add(mesh)
  b.end()
}
