import { box, rod, panel, rotation, sides } from '../moskvich/parts.mjs'
import { PlaneGeometry, Shape, ExtrudeGeometry } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

const green = 0x51bc33,
  edge = 0xb9c2c7,
  seal = 0x222629,
  white = 0xe0ded6
const front = -1.326,
  back = 3.68
const wall = (s) => -0.04 + s * 1.23
// Координаты отверстий в боковой стенке (Z,Y). Доступ к инструменту с обоих бортов.
const entry = [-1.144, -0.3, 0.64, 2.88],
  win = [-0.74, -0.034, 2.29, 2.721]
const power = [2.702, 3.456, 1.351, 2.114],
  air = [1.54, 2.118, 1.516, 2.139]
const rescue = [2.72, 3.461, 1.313, 1.891],
  locker = [2.701, 3.492, 0.637, 1.095]
const port = [-0.984, -0.621, 0.86, 1.174],
  fuel = [0.102, 0.448, 0.86, 1.174]

// Один вырез для настила, плиты пола и двух ниш над задней осью.
const arch = [1.035, 2.63, 0.55, 1.463]
const [nose, tail, sill, crown] = arch
const inner = 0.712
export const floorPanels = [
  [-1.217, 0.541, -1.276, nose],
  [0.541, 1.134, -1.274, -1.142],
  [0.541, 1.134, -0.271, nose],
  [-0.04 - inner, -0.04 + inner, nose, tail],
  [-1.217, 1.134, tail, 3.579],
].map(([l, r, a, b]) => [(l + r) / 2, (a + b) / 2, r - l, b - a])

// Цельный гнутый подкрылок. В сечении ZY верх короба служит основанием компрессора.
function wheelhouse(w, hull, coat, s) {
  function sheet(points, start, end, color, material = w.trim) {
    const profile = new Shape()
    for (const [i, [z, y]] of points.entries()) {
      if (i) profile.lineTo(z, y)
      else profile.moveTo(z, y)
    }
    profile.closePath()
    const g = new ExtrudeGeometry(profile, { depth: end - start, bevelEnabled: false })
      .rotateY(-Math.PI / 2)
      .translate(-0.04 + (s > 0 ? end : -start), 0, 0)
    w.paint(hull, material, color, g)
  }
  const lip = [
    [nose, sill],
    [nose, 1.128],
    [nose + 0.336, crown],
    [tail - 0.336, crown],
    [tail, 1.128],
    [tail, sill],
  ]
  const liner = [
    [nose + 0.03, sill],
    [nose + 0.03, 1.105],
    [nose + 0.344, 1.405],
    [tail - 0.344, 1.405],
    [tail - 0.03, 1.105],
    [tail - 0.03, sill],
  ]
  sheet(
    [[nose, sill], [nose, 1.4335], [tail, 1.4335], [tail, sill], ...liner.slice().reverse()],
    inner,
    1.178,
    0x15191c,
  )
  sheet(
    [
      [nose, 0.758],
      [nose, 1.4335],
      [tail, 1.4335],
      [tail, 0.758],
    ],
    inner,
    inner + 0.026,
    0x11161a,
  )
  sheet([...lip, ...liner.slice().reverse()], 1.178, 1.232, 0x262b2c)
  const flange = [
    [nose - 0.032, sill],
    [nose - 0.032, 1.142],
    [nose + 0.323, crown + 0.032],
    [tail - 0.323, crown + 0.032],
    [tail + 0.032, 1.142],
    [tail + 0.032, sill],
  ]
  sheet([...flange, ...lip.slice().reverse()], 1.23, 1.235, green, coat)
  // Брызговик идёт вниз и назад от прижимной планки, за плоскостью проёма.
  const x = -0.04 + s * 0.975
  w.paint(hull, w.trim, 0x232629, box([x, 0.429, tail + 0.026], [0.488, 0.407, 0.016], -0.215))
  w.paint(hull, w.metal, 0x494e50, box([x, 0.597, tail - 0.025], [0.489, 0.056, 0.021]))
  for (const z of [nose, tail]) {
    const d = z === nose ? 1 : -1
    for (const [dz, y] of [
      [-0.016, 0.624],
      [-0.016, 1.1],
      [0.146, 1.296],
      [0.354, 1.479],
    ]) {
      const centre = z + d * dz
      w.paint(
        hull,
        w.metal,
        edge,
        rod([-0.04 + s * 1.235, y, centre], [-0.04 + s * 1.239, y, centre], 0.007, 6),
      )
    }
  }
}

// Симметричное сечение от оси кунга. Профиль идёт по плоскости XY.
export function section(profile, z, depth) {
  const shape = new Shape()
  shape.moveTo(...profile[0])
  for (const point of profile.slice(1)) shape.lineTo(...point)
  shape.closePath()
  return new ExtrudeGeometry(shape, { depth, bevelEnabled: false }).translate(-0.04, 0, z)
}

function swing(w, name, origin, axis, angle, clip, time = 1.36) {
  const n = w.mesh(name, origin)
  clip(
    n,
    'rotation',
    Array.from({ length: 21 }, (_, i) => [
      (time * i) / 20,
      rotation(axis, angle * (0.5 - 0.5 * Math.cos((Math.PI * i) / 20))),
    ]),
  )
  return n
}
export function workshopBody(w) {
  const hull = w.mesh('BoxBody')
  const coat = w
    .surface('Enamel', 0.2, 4 / 255)
    .setExtension('KHR_materials_clearcoat', w.vinyl.getExtension('KHR_materials_clearcoat'))
  const skin = w.surface('Lining', 0.56, 0, 0x41403c)
  const batch = new Map()
  const add = (
    n,
    c,
    g,
    m = c === green ? coat : c === edge ? w.metal : c === white ? skin : w.trim,
  ) => w.paint(n, m, c, g)
  const place = (n, c, p, d, ...rot) => add(n, c, box(p, d, ...rot))
  // Декали разрезаны точно по кромке каждой подвижной панели.
  function print(n, s, at, width, h, [u, v, u2, v2]) {
    const g = new PlaneGeometry(width, h).rotateY((s * Math.PI) / 2).translate(...at)
    const uv = g.attributes.uv
    for (let j = 0; j < 4; j++)
      uv.setXY(j, (u + uv.getX(j) * (u2 - u)) / 1024, (v2 + uv.getY(j) * (v - v2)) / 1024)
    if (!batch.has(n)) batch.set(n, [])
    batch.get(n).push(g)
  }
  function wallPanel(n, x, a, b, c, d, holes = [], thick = 0.05) {
    // Разбивка на полосы не оставляет заглушек за открытой дверью.
    const zs = [a, b, ...holes.flatMap((r) => r.slice(0, 2))].sort((a, b) => a - b)
    for (let j = 1; j < zs.length; j++) {
      const z = zs[j - 1],
        end = zs[j]
      if (end <= z) continue
      let y = c
      const span = (top) => {
        if (top > y) place(n, green, [x, (y + top) / 2, (z + end) / 2], [thick, top - y, end - z])
      }
      for (const h of holes.filter((h) => h[0] <= z && h[1] >= end).sort((a, b) => a[2] - b[2])) {
        span(h[2])
        y = h[3]
      }
      span(d)
    }
  }
  function frame(n, x, [a, b, c, d], color, t = 0.026, depth = 0.022) {
    for (const z of [a, b]) place(n, color, [x, (c + d) / 2, z], [depth, d - c + t, t])
    for (const y of [c, d]) place(n, color, [x, y, (a + b) / 2], [depth, t, b - a - t])
  }
  const tint = w
    .surface('KUNG glass', 0.098, 0.09)
    .setAlphaMode('BLEND')
    .setBaseColorFactor([0.09, 0.135, 0.18, 0.52])
  const rearClip = w.animation('RearDoors'),
    lowClip = w.animation('Lockers'),
    service = w.animation('Service')
  for (const s of sides) {
    const x = wall(s),
      right = s > 0,
      outer = x + s * 0.004
    const openings = right
      ? [entry, air, rescue, locker, fuel]
      : [win, power, locker, port, fuel.map((v, i) => (i < 2 ? v - 0.53 : v))]
    wheelhouse(w, hull, coat, s)
    wallPanel(hull, x - s * 0.025, front, back, 0.55, 3.253, [...openings, arch])
    for (const sign of sides) {
      const shape = new Shape()
      shape.moveTo(0, 0)
      shape.lineTo(0.336 * sign, 0)
      shape.lineTo(0, -0.335)
      shape.closePath()
      add(
        hull,
        green,
        new ExtrudeGeometry(shape, { depth: 0.05, bevelEnabled: false })
          .rotateY(-Math.PI / 2)
          .translate(x + (right ? 0 : 0.05), 1.463, sign > 0 ? 1.035 : 2.63),
      )
    }
    place(hull, green, [x, 3.218, 1.177], [0.026, 0.041, 5.006])
    // Полки лонжерона, окантовки и крепёж.
    for (const z of [-1.238, 3.555]) {
      place(hull, green, [x + s * 0.004, 2.218, z], [0.011, 1.968, 0.037])
    }
    for (const z of [0.598, 2.693, 3.509]) {
      place(hull, seal, [outer + s * 0.009, 1.146, z], [0.028, 0.051, 0.103])
      place(hull, 0xfc8d14, [outer + s * 0.025, 1.146, z], [0.023, 0.039, 0.083])
    }
    // Указатели и повторители секциями, обрамление и заклёпки.
    for (const z of [-1.208, 3.565]) {
      for (let j = 0; j < 17; j++) {
        const stud = box([outer, 1.224 + j * 0.12, z], [0.009, 0.013, 0.013])
        // Внутренний торец заклёпки полностью утоплен в наружную панель.
        const ids = Array.from(stud.index.array)
        ids.splice(right ? 6 : 0, 6)
        stud.setIndex(ids)
        add(hull, edge, stud)
      }
    }
    for (const z of [-0.897, 0.392, 1.815, 3.149])
      for (const dir of sides) {
        place(hull, seal, [outer, 3.094, z + dir * 0.102], [0.038, 0.086, 0.2])
        place(hull, edge, [outer + s * 0.021, 3.094, z + dir * 0.102], [0.024, 0.066, 0.187])
      }
    for (const z of [-1.28, 3.62]) {
      for (const y of [2.41, 2.617, 1.91, 2.117])
        place(hull, edge, [outer + s * 0.013, y, z], [0.039, 0.176, 0.053])
    }
    for (const z of [0.376, 1.83, 3.093, ...(right ? [] : [-0.778])])
      for (const dir of sides) {
        const y = z === 1.83 ? 1.495 : 1.215
        place(hull, edge, [outer + s * 0.012, y, z + dir * 0.102], [0.032, 0.052, 0.186])
      }
    print(hull, s, [outer, 2.85, 0.962], 1.847, 0.202, [510, 450, 1007, 511])
    print(
      hull,
      s,
      [outer, 2.625, 2.864],
      1.29,
      0.666,
      right ? [994, 272, 631, 432] : [631, 272, 994, 432],
    )
    if (right) {
      print(hull, s, [outer, 1.844, 0.621], 1.54, 0.339, [252, 184, 607, 265])
      print(hull, s, [outer, 2.294, 0.643], 0.368, 0.43, [131, 171, 247, 299])
    } else print(hull, s, [outer, 1.83, 0.419], 2.667, 0.704, [132, 172, 607, 299])
    for (const [a, b] of [
      [right ? -0.276 : -1.295, 1.013],
      [2.65, 2.698],
      [3.5, 3.664],
    ])
      print(hull, s, [outer, 0.751, (a + b) / 2], b - a, 0.325, [
        21 + (a + 1.3) * 121,
        732,
        21 + (b + 1.3) * 121,
        770,
      ])
    for (const h of openings) {
      const [a, b, c, d] = h,
        mid = (a + b) / 2,
        cy = (c + d) / 2
      frame(hull, x, h, seal, 0.038, 0.053)
      if (h === win) {
        frame(hull, outer, h, seal, 0.043, 0.039)
        add(hull, 0xffffff, box([x - 0.001, cy, mid], [0.013, d - c - 0.016, b - a - 0.016]), tint)
        continue
      }
      const door = h === entry,
        side = door || h === air,
        low = h === locker,
        small = d < 1.2 && !low
      const name = door
        ? 'Entry'
        : h === air
          ? 'Air'
          : h === power
            ? 'Power'
            : h === rescue
              ? 'Rescue'
              : low
                ? right
                  ? 'LockerR'
                  : 'LockerL'
                : right
                  ? 'Fuel'
                  : h === port
                    ? 'ServiceA'
                    : 'ServiceB'
      const clip = low ? lowClip : small ? service : w.animation(name + 'Door')
      const origin = [x + s * 0.05, side ? cy : low ? c : d, side ? a : mid]
      const n = swing(
        w,
        name,
        origin,
        side ? [0, 1, 0] : [0, 0, 1],
        side ? 1.73 : low ? -s * 1.49 : s * 1.84,
        clip,
      )
      const y = cy - origin[1],
        z = mid - origin[2],
        dx = -s * 0.065
      const local = [
        a - origin[2] + 0.024,
        b - origin[2] - 0.024,
        c - origin[1] + 0.024,
        d - origin[1] - 0.024,
      ]
      const pane = [z - 0.122, z + 0.122, y + 0.193, y + 0.67]
      wallPanel(n, dx, ...local, door ? [pane] : [], 0.041)
      frame(n, -s * 0.039, local, small ? green : edge, small ? 0.012 : 0.028)
      if (!small) place(hull, edge, [x + s * 0.03, d + 0.105, mid], [0.107, 0.023, b - a + 0.11])
      if (door) {
        frame(n, -0.039, pane, seal)
        add(n, 0xffffff, box([dx, y + 0.432, z], [0.013, 0.456, 0.225]), tint)
        for (const dir of sides)
          add(
            n,
            0xffb521,
            rod([-0.122, y + dir * 0.08, z + 0.263], [-0.122, y + dir * 0.73, z - 0.21], 0.016),
          )
        place(n, seal, [-0.021, y - 0.076, z + 0.249], [0.06, 0.124, 0.172])
      } else {
        const latchY = side ? 0 : low ? y + 0.117 : y - (d - c) * 0.5 + 0.109
        for (const i of low ? sides : [0]) {
          const latchZ = side ? z + 0.17 : i * 0.211
          place(n, edge, [-s * 0.029, latchY, latchZ], [0.029, 0.099, 0.108])
          place(n, seal, [-s * 0.011, latchY, latchZ], [0.012, 0.059, 0.071])
          place(n, edge, [0, latchY + 0.016, latchZ], [0.015, 0.019, 0.063])
        }
        if (low) print(n, s, [-s * 0.039, y - 0.049, 0], 0.71, 0.259, [137, 731, 242, 768])
      }
      for (const dir of sides) {
        const yy = side ? dir * (d - c) * 0.317 : 0,
          zz = side ? 0 : dir * (b - a) * 0.31
        place(n, edge, [-s * 0.019, yy, zz], [0.041, side ? 0.045 : 0.168, side ? 0.173 : 0.038])
        add(
          n,
          edge,
          rod(
            [0, yy - (side ? 0.051 : 0), zz - (side ? 0 : 0.051)],
            [0, yy + (side ? 0.051 : 0), zz + (side ? 0 : 0.051)],
            0.019,
          ),
        )
      }
    }
  }
  // Внутренние отбортовки вырезов, пороги и ниши колес.
  for (const s of sides) {
    const x = wall(s)
    for (const z of [2.713, 3.462])
      place(hull, seal, [x - s * 0.319, 1.723, z], [0.543, 0.757, 0.017])
    place(hull, seal, [x - s * 0.317, 2.127, 3.084], [0.548, 0.026, 0.758])
  }
  // Крыша, потолок и проём распашной кормы с раздельными петлями.
  // Гнутый лист и оба торца сходятся по общему профилю без просветов на скосах.
  const outline = [
    [-1.23, 3.253],
    [-1.23, 3.264],
    [-1.043, 3.451],
    [1.043, 3.451],
    [1.23, 3.264],
    [1.23, 3.253],
  ]
  const underside = [
    [1.18, 3.253],
    [1.18, 3.232],
    [1.015, 3.397],
    [-1.015, 3.397],
    [-1.18, 3.232],
    [-1.18, 3.253],
  ]
  add(hull, green, section([...outline, ...underside], front, back - front))
  place(hull, white, [-0.04, 3.381, 1.177], [2.099, 0.028, 4.918])
  place(hull, green, [-0.04, 1.94, front + 0.029], [2.36, 2.626, 0.058])
  for (const z of [front, back - 0.058]) add(hull, green, section(underside.slice(1, -1), z, 0.058))
  for (const s of sides) {
    place(hull, seal, [-0.04 + s * 0.942, 0.835, 3.609], [0.547, 0.572, 0.119])

    place(hull, green, [-0.04 + s * 1.184, 2.201, back - 0.015], [0.018, 2.067, 0.041])
    for (const y of [2.556, 2.774])
      place(hull, edge, [-0.04 + s * 1.197, y, back + 0.023], [0.055, 0.186, 0.051])
  }
  place(hull, green, [-0.04, 1.19, back - 0.03], [2.36, 0.136, 0.06])
  place(hull, green, [-0.04, 3.132, back - 0.03], [2.36, 0.259, 0.06])
  print(hull, 0, [-0.04, 3.12, back + 0.004], 1.43, 0.152, [510, 450, 1007, 511])
  const chevron = (n, x1, x2, dx = 0, dz = 0) =>
    print(n, 0, [(x1 + x2) / 2 - dx, 2.122, back + 0.005 - dz], x2 - x1, 1.357, [
      26 + (x1 + 1.24) * 158,
      439,
      26 + (x2 + 1.24) * 158,
      501,
    ])
  for (const s of sides) {
    const right = s > 0,
      x = 0.299 + s * 0.712,
      a = right ? x : -1.22,
      b = right ? 1.14 : x
    place(hull, green, [(a + b) / 2, 2.13, back - 0.03], [b - a, 1.75, 0.06])
    chevron(hull, right ? a : -1.24, right ? 1.16 : b)
    place(hull, seal, [x, 2.13, back - 0.012], [0.051, 1.767, 0.049])
    const n = swing(
      w,
      right ? 'DoorR' : 'DoorL',
      [x, 0, back + 0.063],
      [0, 1, 0],
      s * 1.903,
      rearClip,
      1.61,
    )
    place(n, green, [-s * 0.356, 2.13, -0.087], [0.68, 1.683, 0.052])
    place(n, white, [-s * 0.356, 2.13, -0.118], [0.664, 1.666, 0.009])
    chevron(n, right ? 0.31 : x + 0.019, right ? x - 0.019 : 0.288, x, back + 0.063)
    for (const dir of sides) {
      place(n, edge, [-s * (0.355 + dir * 0.339), 2.13, -0.05], [0.026, 1.688, 0.028])
      place(n, edge, [-s * 0.356, 2.13 + dir * 0.844, -0.05], [0.705, 0.03, 0.028])
    }
    for (const y of [1.451, 2.131, 2.821]) {
      place(n, edge, [-s * 0.068, y, -0.023], [0.177, 0.043, 0.032])
      add(n, edge, rod([0, y - 0.06, 0], [0, y + 0.06, 0], 0.024))
    }
    if (right) place(n, seal, [-0.547, 2.056, -0.035], [0.191, 0.094, 0.069])
    else add(n, 0xe89c16, rod([0.57, 1.56, -0.155], [0.139, 2.71, -0.155], 0.022))
  }
  // Притвор задних дверей, крепление ручек.
  for (const x of [-0.395, 0.299, 1.0])
    place(hull, seal, [x, 3.001, back - 0.037], [0.04, 0.018, 0.047])
  for (const [n, p] of batch) w.emit(n.getMesh(), mergeGeometries(p), w.vinyl)
  // Выдвижная двухступенчатая лестница под входом.
  const step = w.node('Steps', [0.786, 0.512, -0.722])
  const move = w.animation('StepsOut')
  move(step, 'translation', [
    [0, [0.786, 0.512, -0.722]],
    [0.17, [0.786, 0.512, -0.722]],
    [0.9, [1.482, 0.512, -0.722]],
    [1.36, [1.482, 0.512, -0.722]],
  ])
  for (const s of sides) place(step, seal, [-0.208, 0, s * 0.226], [0.841, 0.037, 0.036])
  for (let i = 0; i < 2; i++)
    place(step, edge, [-0.15 + i * 0.221, -i * 0.189, 0], [0.22, 0.038, 0.494])
  for (const s of sides) place(step, seal, [0.003, -0.088, s * 0.225], [0.031, 0.22, 0.031])
}
