import {
  BufferGeometry,
  Float32BufferAttribute,
  MathUtils,
  Mesh,
  MeshStandardMaterial,
} from 'three'
import { ground, sectors } from './ring.ts'

export const bridge = sectors.find((p) => p.bridge)!.bridge!
export const bankLimit = 30
// Шаг кратен 12 м огней и 96 м проекции отражений. Больше дальности камеры.
export const promenade = { start: 192, length: 480 } as const
export const berth = {
  from: 39,
  to: 57,
  inner: 10,
  shore: 16,
  deck: 0.8,
  fender: 10.228,
  x: 48,
  z: 8.46,
} as const
const { minX, maxX, channelWidth } = bridge

// Абсолютное расстояние до берега в локальных координатах плиты.
// У устоев берега параллельны. Вниз по течению открывается плёс.
function bridgeBank(x: number, side: number) {
  const d = Math.max(0, minX - x, x - maxX)
  const open = MathUtils.smoothstep(d, 0, 27)
  const bend = 2.4 * Math.sin(x * 0.051) + 1.7 * Math.cos(x * 0.098)
  const natural = channelWidth / 2 + open * (8 + side * bend + Math.sin(x * 0.19 + side))
  const dock = side > 0 ? MathUtils.smoothstep(Math.min(x - berth.from, berth.to - x), -9, 0) : 0
  return MathUtils.lerp(natural, berth.shore, dock)
}

export function bankWidth(x: number, side: number) {
  if (x <= promenade.start) return bridgeBank(x, side)
  const u = ((x - promenade.start) % promenade.length) / promenade.length
  const a = 2 * Math.PI * u
  return bridgeBank(promenade.start, side) + 1.48 * side * Math.sin(4 * a) + 0.83 * Math.sin(7 * a)
}

// Две половины общей земли используют один буфер. Внешний периметр
// следует за машиной, четыре вершины выреза следуют за плитой 5.
export function movingLand() {
  const r = ground.size / 2
  const geometry = new BufferGeometry()
  const positions = new Float32BufferAttribute(
    [-r, 0, -r, r, 0, -r, -r, 0, 0, r, 0, 0, -r, 0, 0, r, 0, 0, -r, 0, r, r, 0, r],
    3,
  )
  geometry.setAttribute('position', positions)
  geometry.setIndex([0, 2, 1, 1, 2, 3, 4, 6, 5, 5, 6, 7])
  geometry.computeVertexNormals()
  const mesh = new Mesh(geometry, new MeshStandardMaterial({ color: '#636e4a' }))
  mesh.name = 'Земля'
  mesh.position.y = ground.y
  function update(z: number, visible: boolean) {
    const near = visible ? z - bankLimit : 0
    const far = visible ? z + bankLimit : 0
    if (positions.getZ(2) === near && positions.getZ(4) === far) return
    positions.setZ(2, near).setZ(3, near).setZ(4, far).setZ(5, far)
    positions.needsUpdate = true
  }
  return { mesh, update }
}

export function crossingSurface() {
  const vertices: number[] = [],
    coords: number[] = [],
    indices: number[] = []
  function slab(a: number, b: number, l: number, r: number) {
    const i = vertices.length / 3
    for (const z of [a, b])
      for (const x of [l, r]) {
        vertices.push(x + 22, -z, 0)
        coords.push((x + 130) / 216, 0.5 - z / 216)
      }
    indices.push(i, i + 2, i + 1, i + 1, i + 2, i + 3)
  }
  slab(-108, -bankLimit, -130, 86)
  slab(-bankLimit, bankLimit, minX, maxX)
  slab(bankLimit, 108, -130, 86)
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(vertices, 3))
  geometry.setAttribute('uv', new Float32BufferAttribute(coords, 2))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}
