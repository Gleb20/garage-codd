import { box, rod, pipe, sides, panel, rotation } from '../moskvich/parts.mjs'
import * as T from 'three'

export function cargo(w, frame) {
  const { draw, part, metal, animation, donor } = w
  const rack = part('Rack', [0, 0, 0], frame)
  const bags = part('Bags', [0, 0, 0], rack)
  for (const s of sides) {
    const x = s * 0.078
    draw(
      rack,
      pipe(
        [
          [s * 0.11, 0.389, 0.62],
          [s * 0.113, 0.477, 0.62],
          [x, 0.544, 0.58],
          [x, 0.79, 0.51],
        ],
        0.007,
      ),
    )
    draw(
      rack,
      pipe(
        [
          [s * 0.11, 0.389, 0.62],
          [s * 0.117, 0.477, 0.645],
          [x, 0.544, 0.68],
          [x, 0.79, 0.763],
        ],
        0.007,
      ),
    )
    draw(rack, rod([x, 0.79, 0.35], [x, 0.79, 0.836], 0.01))
    draw(rack, rod([0, 0.736, 0.185], [x, 0.79, 0.35], 0.008))
    draw(rack, rod([x, 0.722, 0.435], [x, 0.722, 0.79], 0.008))
    for (const z of [0.53, 0.744]) {
      draw(rack, rod([x, 0.79, z], [x, 0.721, z - 0.04], 0.007))
      draw(bags, box([s * 0.092, 0.717, z], [0.042, 0.029, 0.024]))
    }
    donor(bags, s < 0 ? 32 : 0, [s * 0.153, 0.64, 0.65], [0.139, 0.224, 0.299])
    draw(bags, rod([s * 0.15, 0.733, 0.501], [s * 0.159, 0.723, 0.508], 0.012))
    draw(bags, box([s * 0.156, 0.697, 0.503], [0.022, 0.058, 0.009]), 0x33363b)
    draw(bags, box([s * 0.156, 0.676, 0.5], [0.031, 0.02, 0.012]))
  }
  for (const z of [0.41, 0.53, 0.74, 0.836])
    draw(rack, rod([-0.078, 0.79, z], [0.078, 0.79, z], 0.009))
  draw(rack, panel([0, 0.804, 0.647], [0.202, 0.364, 0.012], 0.024, 0.002, Math.PI / 2))
  const body = part('Case', [0, 0, 0], rack)
  const lid = part('CaseLid', [0, 0.949, 0.844], body)
  const kit = part('Kit', [0, 0, 0], body)
  // Сечения корпуса, полости и крышки с загнутым кантом.
  function shell(target, rings, color) {
    const points = [],
      indices = [],
      count = 24
    for (const [j, [height, x, z, depth, r]] of rings.entries()) {
      for (let i = 0; i < count; i++) {
        const c = Math.floor(i / 6),
          a = ((c + (i % 6) / 5) * Math.PI) / 2
        const px = (c === 0 || c === 3 ? 1 : -1) * (x - r) + r * Math.cos(a)
        const pz = z + (c < 2 ? 1 : -1) * (depth - r) + r * Math.sin(a)
        points.push(px, height, pz)
        if (j) {
          const u = j * count + i,
            v = j * count + ((i + 1) % count)
          indices.push(u - count, u, v, v, v - count, u - count)
        }
      }
    }
    const g = new T.BufferGeometry()
      .setAttribute('position', new T.Float32BufferAttribute(points, 3))
      .setIndex(indices)
    g.computeVertexNormals()
    draw(target, g, color)
  }
  shell(
    body,
    [
      [0.81, 0.004, 0.65, 0.005, 0.002],
      [0.81, 0.094, 0.653, 0.168, 0.034],
      [0.817, 0.103, 0.653, 0.175, 0.038],
      [0.859, 0.11, 0.65, 0.184, 0.042],
      [0.933, 0.116, 0.65, 0.191, 0.044],
      [0.941, 0.116, 0.65, 0.191, 0.044],
      [0.941, 0.106, 0.65, 0.181, 0.036],
      [0.827, 0.093, 0.65, 0.163, 0.029],
      [0.827, 0.005, 0.65, 0.005, 0.002],
    ],
    0x26282e,
  )
  draw(body, box([0, 0.822, 0.65], [0.174, 0.012, 0.29]))
  shell(
    lid,
    [
      [0.945, 0.118, 0.65, 0.192, 0.044],
      [0.959, 0.118, 0.65, 0.192, 0.044],
      [0.983, 0.116, 0.654, 0.187, 0.041],
      [1.009, 0.105, 0.664, 0.17, 0.036],
      [1.023, 0.085, 0.679, 0.142, 0.03],
      [1.034, 0.041, 0.687, 0.071, 0.016],
      [1.035, 0.004, 0.687, 0.005, 0.002],
    ],
    0x292c33,
  )
  draw(lid, panel([0, 0.956, 0.65], [0.226, 0.372, 0.019], 0.04, 0.002, Math.PI / 2))
  draw(
    lid,
    panel([0, 1.033, 0.687], [0.047, 0.048, 0.005], 0.02, 0.001, Math.PI / 2),
    0x52565d,
    metal,
  )
  for (const s of sides) {
    draw(body, rod([s * 0.018, 0.949, 0.844], [s * 0.077, 0.949, 0.844], 0.008, 12))
    draw(body, box([s * 0.049, 0.938, 0.839], [0.026, 0.018, 0.014]))
    draw(lid, box([s * 0.118, 0.939, 0.75], [0.013, 0.044, 0.024]), 0x383b42)
    draw(lid, rod([s * 0.125, 0.929, 0.75], [s * 0.128, 0.929, 0.75], 0.006, 8), 0x949695, metal)
    draw(body, rod([s * 0.113, 0.87, 0.49], [s * 0.115, 0.932, 0.752], 0.003), 0x17181b)
  }
  draw(body, rod([0, 0.897, 0.84], [0, 0.897, 0.847], 0.013, 16), 0x9ca0a3, metal)
  draw(body, box([0, 0.897, 0.848], [0.003, 0.014, 0.002]))
  const open = animation('OpenCase')
  open(
    lid,
    'rotation',
    Array.from({ length: 25 }, (_, i) => [
      i / 25,
      rotation([1, 0, 0], 0.917 * (1 - Math.cos((i * Math.PI) / 24))),
    ]),
  )
  // Вариант укладки по перечню Мостранса, без вымышленной маркировки.
  draw(
    kit,
    panel([-0.025, 0.867, 0.564], [0.119, 0.123, 0.076], 0.021, 0.003, Math.PI / 2),
    0xb12625,
  )
  draw(
    kit,
    panel([-0.025, 0.868, 0.564], [0.121, 0.125, 0.006], 0.021, 0.001, Math.PI / 2),
    0x75231e,
  )
  for (const s of sides)
    draw(
      kit,
      box([-0.025, 0.906, 0.564], [s < 0 ? 0.069 : 0.021, 0.003, s > 0 ? 0.069 : 0.021]),
      0xfafafa,
    )
  draw(kit, rod([0.064, 0.856, 0.513], [0.064, 0.856, 0.764], 0.017, 16), 0xbac1c5, metal)
  draw(kit, rod([0.064, 0.856, 0.678], [0.064, 0.856, 0.783], 0.02, 16))
  draw(kit, rod([0.064, 0.856, 0.499], [0.064, 0.856, 0.526], 0.021, 12))
  draw(kit, rod([0.061, 0.856, 0.509], [0.035, 0.856, 0.509], 0.009))
  draw(
    kit,
    panel([-0.023, 0.86, 0.716], [0.121, 0.133, 0.056], 0.012, 0.003, Math.PI / 2),
    0x4e565c,
  )
  for (let i = 0; i < 3; i++)
    draw(
      kit,
      rod([-0.068, 0.892, 0.686 + i * 0.03], [0.018, 0.892, 0.686 + i * 0.03], 0.005, 8),
      0xbab9af,
      metal,
    )
  for (const x of [-0.054, 0]) draw(kit, box([x, 0.891, 0.717], [0.012, 0.014, 0.128]))
  draw(rack, box([0, 0.77, 0.843], [0.142, 0.048, 0.045]))
  for (let i = -5; i <= 5; i++) {
    draw(
      rack,
      rod([0.01 * i, 0.767, 0.878], [0.01 * i, 0.767, 0.881], 0.003, 10),
      0xff7059,
      w.glass,
    )
  }
  draw(
    part('TailLamp', [0, 0, 0], rack),
    panel([0, 0.769, 0.871], [0.128, 0.036, 0.014], 0.014, 0.003),
    0xd91715,
    w.surface('Red lens', 0.21, 0.17),
  )
}
