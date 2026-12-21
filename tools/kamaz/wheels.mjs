import * as T from 'three'
import { png } from '../materials/vinyl.mjs'
import { box, rod, rotation, tau } from '../moskvich/parts.mjs'

// Канавки между 32 парами грунтозацепов. Поперечный профиль V идёт от борта к борту.
async function tread(w) {
  const size = 512,
    base = Buffer.alloc(3 * size * size),
    normal = Buffer.alloc(base.length),
    orm = Buffer.alloc(base.length)
  const ridge = (x, k) => Math.max(0, 1 - k * Math.abs(x - Math.round(x)))
  function depth(u, v) {
    const y = Math.abs(v - 0.5)
    if (y > 0.345) {
      // Закраина обода, два выпуклых кольца на боковине и канавка у плеча.
      const t = (0.5 - y) * size
      const rib = (centre, width) => Math.max(0, 1 - ((t - centre) / width) ** 2)
      return 0.18 * rib(68, 3) - 0.13 * rib(17, 3) - 0.08 * rib(25, 2)
    }
    const a = u * 32 + (v < 0.5 ? 0.48 : 0)
    const groove = ridge(a + 2.55 * y + Math.max(0, y - 0.178) * 1.6, 4.1)
    return Math.max(
      groove,
      0.83 * ridge((y - 0.153 + 0.021 * Math.cos(a * tau)) * 3, 8),
      0.54 * ridge(2 * a + y * 4, 11),
    )
  }
  for (let i = 0; i < size * size; i++) {
    const u = (i % size) / size,
      v = (i >> 9) / size,
      d = depth(u, v)
    const n = new T.Vector3(
      (depth(u + 0.002, v) - depth(u - 0.002, v)) * 1.6,
      (depth(u, v - 0.002) - depth(u, v + 0.002)) * 4,
      1,
    ).normalize()
    normal.set(
      n.toArray().map((c) => Math.round(128 + 127 * c)),
      3 * i,
    )
    const shoulder = Math.abs(v - 0.5)
    const bead = Math.max(0, 1 - (0.5 - shoulder) / 0.046) ** 2
    const contact = T.MathUtils.smoothstep(shoulder, 0.2, 0.35)
    const cavity = Math.max(0, d)
    orm.set([255 - 168 * cavity - 106 * bead, 184 + 49 * d + 23 * contact + 16 * bead, 0], 3 * i)
    const grey = 46 - 18 * d - 6 * contact
    base.set([grey, grey + 2, grey + 4], 3 * i)
  }
  const map = async (name, data) =>
    w.doc
      .createTexture(name)
      .setMimeType('image/png')
      .setImage(await png(data, size))
  const packed = await map('Cross-country ORM', orm)
  return w
    .surface('Cross-country', 1, 1)
    .setBaseColorTexture(await map('Cross-country', base))
    .setNormalTexture(await map('Cross-country normal', normal))
    .setOcclusionTexture(packed)
    .setMetallicRoughnessTexture(packed)
}

export async function wheels(w) {
  const r = 0.612,
    mat = await tread(w),
    roll = w.animation('Wheels'),
    steering = w.animation('Steering')
  const keys = [
    [0, 0],
    [0.5, 0.165],
    [1, 0],
    [1.5, -0.165],
    [2, 0],
  ]
  steering(
    w.rim,
    'rotation',
    keys.map(([t, a]) => [t, rotation(w.axis.toArray(), 15 * a)]),
  )
  let wheel, brake
  for (const code of ['FL', 'FR', 'RL', 'RR']) {
    const left = code.endsWith('L'),
      front = code[0] === 'F'
    const hub = w.node('Steering_' + code, [
      -0.04 + (left ? -1 : 1) * 1.013,
      r,
      front ? -2.346 : 1.834,
    ])
    const spin = w.node('WheelSpin_' + code, undefined, hub).setExtras({ radius: r })
    const rim = w.node('Steel_' + code, undefined, spin),
      shield = w.node('BrakeShield_' + code, undefined, hub)
    if (left) for (const part of [rim, shield]) part.setRotation([0, 1, 0, 0])
    roll(
      spin,
      'rotation',
      Array.from({ length: 5 }, (_, i) => [i / 4, rotation([1, 0, 0], (-i * tau) / 4)]),
    )
    if (front)
      steering(
        hub,
        'rotation',
        keys.map(([t, a]) => [t, rotation([0, 1, 0], a)]),
      )
    if (wheel) {
      rim.setMesh(wheel)
      shield.setMesh(brake)
      continue
    }
    wheel = w.doc.createMesh('RimAndDrum')
    rim.setMesh(wheel)
    brake = w.doc.createMesh('FixedBrake')
    shield.setMesh(brake)
    const lathe = (section, n = 40) =>
      new T.LatheGeometry(
        section.map(([x, y]) => new T.Vector2(y, x)),
        n,
      ).rotateZ(-Math.PI / 2)
    const half = [
      [0.157, 0.304],
      [0.207, 0.388],
      [0.21, 0.487],
      [0.189, 0.561],
      [0.158, 0.587],
      [0.119, 0.605],
      [0.074, r],
    ]
    const tyre = lathe([...half.map(([x, y]) => [-x, y]), ...half.reverse()], 64)
    const uv = tyre.attributes.uv,
      v = [0, 0.036, 0.101, 0.153, 0.188, 0.23, 0.321]
    for (let j = 0; j < uv.count; j++) {
      const k = j % 14
      uv.setY(j, k < 7 ? v[k] : 1 - v[13 - k])
    }
    w.emit(wheel, tyre, mat)
    const add = (g, c = 0x42474a, m = w.metal) => w.paint(rim, m, c, g)
    const rubber = w.surface('Shoulder blocks', 0.79)
    for (let i = 0; i < 32; i++)
      for (const side of [-1, 1]) {
        const a = ((i + (side > 0 ? 0.48 : 0)) * tau) / 32
        add(
          box(
            [side * 0.158, 0.563, 0],
            [0.102, 0.045, 0.073],
            0,
            side * 0.37,
            -side * 0.445,
          ).rotateX(a),
          0x2a2b2d,
          rubber,
        )
      }
    add(
      lathe([
        [-0.166, 0.316],
        [-0.155, 0.283],
        [0.115, 0.268],
        [0.151, 0.289],
        [0.17, 0.305],
        [0.16, 0.32],
        [0.144, 0.321],
      ]),
      0x515459,
    )
    // Штампованный стальной диск. Десять сквозных проёмов с отбортовкой.
    const face = new T.Shape()
    face.absarc(0, 0, 0.273, 0, tau, false)
    for (let j = 0; j < 10; j++) {
      const a = (j * tau) / 10,
        y = 0.193 * Math.cos(a),
        z = 0.193 * Math.sin(a)
      const cut = new T.Path()
      cut.absarc(-z, y, 0.043, 0, tau, true)
      face.holes.push(cut)
      // Отбортовка штампуется в диске. Оставляем наружный скат и
      // стенку проёма, наружную кромку утапливаем до плоскости диска.
      const lip = new T.TorusGeometry(0.045, 0.005, 3, 10)
      const pos = lip.attributes.position
      for (let k = 0; k <= 10; k++) pos.setZ(k, -0.002)
      lip.setIndex(Array.from(lip.index.array.slice(0, 2 * 10 * 6)))
      add(lip.rotateY(Math.PI / 2).translate(0.106, y, z), 0x64666a)
      // Гайка прилегает к плоскости диска. Дно за фланцем закрыто.
      const nut = rod([0.104, 0.126, 0], [0.135, 0.126, 0], 0.017, 6)
      nut.setIndex(Array.from(nut.index.array.slice(0, 6 * 9)))
      add(nut.rotateX(a + 0.314), 0x9b9790)
    }
    add(new T.ShapeGeometry(face, 6).rotateY(Math.PI / 2).translate(0.104, 0, 0), 0x3e4246)
    add(
      lathe(
        [
          [0.106, 0.266],
          [0.116, 0.247],
          [0.115, 0.239],
        ],
        32,
      ),
      0x67696a,
    )
    add(
      lathe(
        [
          [0.104, 0.097],
          [0.157, 0.086],
          [0.17, 0.07],
          [0.17, 0],
        ],
        24,
      ),
      0x383c41,
    )
    // Диаметр рабочей поверхности барабана 400 мм. Щит и камера не вращаются с ним.
    add(rod([-0.121, 0, 0], [0.044, 0, 0], 0.214, 28), 0x615e59)
    w.paint(shield, w.metal, 0x353a41, rod([-0.145, 0, 0], [-0.124, 0, 0], 0.218, 28))
    w.paint(shield, w.metal, 0x272b30, rod([-0.248, 0.102, 0], [-0.128, 0.102, 0], 0.068, 10))
  }
  const frame = w.node('Frame')
  for (const z of [-2.346, 1.834]) {
    w.paint(frame, w.metal, 0x383d40, rod([-0.934, 0.612, z], [0.86, 0.612, z], 0.081, 12))
    for (const s of [-1, 1])
      for (let i = 0; i < 3; i++) {
        const leaf = box([-0.04 + s * 0.57, 0.725 + 0.024 * i, z], [0.109, 0.024, 1.3 - i * 0.184])
        // Каждый следующий лист короче. Нижняя грань полностью лежит на предыдущем.
        if (i) {
          const ids = Array.from(leaf.index.array)
          ids.splice(18, 6)
          leaf.setIndex(ids)
        }
        w.paint(frame, w.metal, 0x41464a, leaf)
      }
  }
  // Запаска в подвесе под кормой.
  const spare = w.node('Spare', [-0.04, 0.747, 2.833]).setRotation(rotation([0, 0, 1], Math.PI / 2))
  spare.setMesh(wheel)
  for (const x of [-0.47, 0.39])
    w.paint(frame, w.metal, 0x33373a, box([x, 0.524, 2.83], [0.072, 0.038, 1.33]))
}
