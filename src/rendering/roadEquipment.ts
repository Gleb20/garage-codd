import { BufferAttribute, BufferGeometry, type Group, type Mesh } from 'three'
import { mountWipers, type Windshield } from './wipers.ts'

type Equipment = {
  // Полуоткрытые интервалы треугольников в индексном буфере примитива GLB.
  source: string
  triangles: number
  remove: [number, number][]
  glass: Windshield
}

// Профили измерены в системе кузова. h — расстояние вверх вдоль наклона,
// q — квадрат расстояния от продольной оси стекла. Прогиб наружу в метрах.
const cars: Record<string, Equipment> = {
  poer: {
    source: 'Body_5',
    triangles: 6062,
    remove: [
      [669, 758],
      [1138, 1146],
      [2868, 2876],
    ],
    glass: {
      base: [0, 1.218, -1.285],
      slope: 1.45,
      depth: (h, q) =>
        -0.0018 +
        h * (0.0334 + 0.0018 * h - 0.1088 * h * h) +
        q * (-0.1062 + 0.0216 * q + 0.0084 * h),
      arms: [
        { pivot: -0.57, reach: 0.46, rise: 0.116, length: 0.612, sweep: 82 },
        { pivot: -0.135, reach: 0.57, rise: 0.125, length: 0.422, sweep: 72 },
      ],
    },
  },
  moskvich: {
    source: 'Shell_16',
    triangles: 754,
    remove: [[0, 754]],
    glass: {
      base: [0, 1.01, -1.154],
      slope: 1.61,
      depth: (h, q) =>
        0.0013 +
        h * (0.0092 + 0.0143 * h - 0.0446 * h * h) +
        q * (-0.0562 - 0.0401 * q - 0.015 * h),
      arms: [
        { pivot: -0.54, reach: 0.425, rise: 0.115, length: 0.572, sweep: 83 },
        { pivot: -0.09, reach: 0.478, rise: 0.12, length: 0.398, sweep: 74 },
      ],
    },
  },
  kamaz: {
    // Три неподвижных основания и ручка посередине остаются в сетке кабины.
    source: 'Shell_5',
    triangles: 6004,
    remove: [
      [1507, 1602],
      [1708, 2225],
      [2311, 2883],
      [2921, 2924],
      [2990, 3727],
      [5997, 6002],
    ],
    glass: {
      base: [-0.04, 1.959, -3.562],
      slope: 0.36,
      // Запас 3 мм на локальную неровность граней у центра стекла.
      depth: (h, q) =>
        0.0055 +
        h * (-0.0066 + 0.0619 * h - 0.0982 * h * h) +
        q * (-0.0404 - 0.0278 * q - 0.0042 * h),
      arms: [-0.915, -0.413, 0.073].map((pivot, i) => ({
        pivot,
        reach: 0.45,
        rise: 0.174,
        length: 0.45,
        sweep: 66,
        rake: 0.19,
        hub: i === 0 ? 0.116 : 0.1,
        offset: -0.03,
      })),
    },
  },
  bus: {
    source: 'Shell_6',
    triangles: 3700,
    remove: [
      [1284, 1508],
      [2288, 2512],
    ],
    glass: {
      base: [0, 1.288, -7.2],
      slope: 0,
      depth: (h, q) =>
        h * (-0.0122 - 0.0692 * h - 0.0017 * h * h) + q * (-0.1058 - 0.0322 * q + 0.0122 * h),
      arms: [
        { pivot: -0.96, reach: 0.8, rise: 0.177, length: 1.04, sweep: 74, delay: 0.24 },
        { pivot: 0.96, reach: -0.8, rise: 0.332, length: 1.04, sweep: 71 },
      ],
    },
  },
}

export function roadEquipment(model: Group, id: string) {
  const spec = cars[id]
  if (!spec) return
  const source = model.getObjectByName(spec.source) as Mesh | undefined
  const original = source?.geometry
  const index = original?.index
  if (!source || !original || !index || index.count !== spec.triangles * 3) return

  // Не меняем общие атрибуты GLB и не загружаем их второй раз.
  const body = new BufferGeometry()
  for (const [key, value] of Object.entries(original.attributes)) body.setAttribute(key, value)
  body.boundingBox = original.boundingBox
  body.boundingSphere = original.boundingSphere
  const keep = index.array.slice()
  let offset = 0,
    cursor = 0
  for (const [first, end] of spec.remove) {
    keep.copyWithin(offset, cursor, 3 * first)
    offset += 3 * first - cursor
    cursor = 3 * end
  }
  keep.copyWithin(offset, cursor)
  body.setIndex(new BufferAttribute(keep.subarray(0, offset + index.count - cursor), 1))
  source.geometry = body
  const wipers = mountWipers(model, spec.glass)
  return {
    wipe: wipers.frame,
    dispose() {
      wipers.dispose()
      source.geometry = original
      body.dispose()
    },
  }
}
