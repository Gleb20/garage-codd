import * as T from 'three'
import { box, rod, tau } from '../moskvich/parts.mjs'

// CF800-5 Touring, JT Sprockets s4317. По делительным окружностям
// за один оборот проходит ровно столько шагов, сколько зубьев.
const front = 16,
  rear = 45,
  links = 122,
  pitch = 0.015875
const small = (front * pitch) / tau,
  big = (rear * pitch) / tau
const delta = big - small
function length(span) {
  return (
    2 * Math.sqrt(span ** 2 - delta ** 2) +
    Math.PI * (big + small) +
    2 * delta * Math.asin(delta / span)
  )
}
let span = 0.72
for (let i = 0; i < 5; i++) span += (links * pitch - length(span)) / 2

// Пара звеньев. В верхней половине карты боковые пластины с пальцами,
// в нижней ролики между рядами. Производные берутся через границу тайла.
export async function chainFinish(surface, pbr) {
  const size = 256
  const color = Buffer.alloc(size ** 2 * 4),
    orm = Buffer.alloc(size ** 2 * 3),
    normal = Buffer.alloc(orm.length),
    h = new Float32Array(size ** 2)
  for (let i = 0; i < h.length; i++) {
    const u = (((i % size) + 0.5) * 2) / size,
      v = ((Math.floor(i / size) + 0.5) * 2) / size
    const a = Math.abs(u - Math.round(u)),
      b = Math.abs((v % 1) - 0.5)
    const pin = Math.hypot(a, b * 0.98)
    const outer = u < 1 || pin < 0.4
    const plate = b < 0.3 + 0.12 * Math.cos(tau * a)
    const roller = a < 0.325
    let value, height, rough, solid
    if (v < 1) {
      height =
        pin < 0.115
          ? 0.85
          : pin < 0.16
            ? 1
            : pin < 0.21
              ? 0.48
              : plate
                ? outer
                  ? 0.62
                  : 0.35
                : 0.05
      value =
        pin < 0.1 ? 155 : pin < 0.158 ? 206 : pin < 0.21 ? 58 : plate ? (outer ? 126 : 92) : 45
      solid = plate || pin < 0.42
      rough = pin < 0.16 ? 73 : outer ? 111 : 140
    } else {
      const rim = b > 0.325 || (b > 0.225 && u > 1)
      height = rim ? 0.58 : roller ? 0.12 + 0.38 * Math.sqrt(1 - (a / 0.325) ** 2) : 0
      value = rim ? 126 : roller ? 151 : 43
      solid = rim || roller
      rough = rim ? 110 : 74
    }
    h[i] = height
    color.set([value + 6, value, value - 8, solid ? 255 : 0], i * 4)
    orm.set([height < 0.2 ? 134 : 255, rough, 194], i * 3)
  }
  for (let i = 0; i < h.length; i++) {
    const x = i % size,
      dx = (h[x ? i - 1 : i + size - 1] - h[x === size - 1 ? i - size + 1 : i + 1]) * 3
    const dy = (h[(i + size) % h.length] - h[(i - size + h.length) % h.length]) * 3
    const k = 127 / Math.hypot(dx, dy, 1)
    normal.set([128 + k * dx, 128 + k * dy, 128 + k], i * 3)
  }
  return pbr(
    surface('Chain 520', 1, 1).setAlphaMode('MASK').setAlphaCutoff(0.42),
    '520',
    size,
    color,
    normal,
    orm,
  )
}

function band() {
  const beta = Math.asin(delta / span)
  const run = Math.sqrt(span ** 2 - delta ** 2)
  const wrap = small * (Math.PI - 2 * beta)
  const rings = [
    [big * Math.cos(beta), span - big * Math.sin(beta), Math.cos(beta), -Math.sin(beta), 0],
  ]
  // Верхняя ветвь идёт вперёд (−Z), нижняя возвращается к заднему колесу.
  function arc(z, r, a, b, n, start) {
    for (let i = 0; i <= n; i++) {
      const angle = a + ((b - a) * i) / n
      const y = Math.cos(angle),
        t = Math.sin(angle)
      rings.push([r * y, z + r * t, y, t, (start + (a - angle) * r) / (2 * pitch)])
    }
  }

  arc(0, small, -beta, beta - Math.PI, 20, run)
  arc(span, big, beta - Math.PI, -tau - beta, 44, 2 * run + wrap)
  const positions = [],
    normals = [],
    uv = [],
    indices = []
  const edge = [
    [-1, -1],
    [-1, 1],
    [1, 1],
    [1, -1],
  ]
  for (let k = 0; k < 4; k++) {
    const [x0, h0] = edge[k],
      [x1, h1] = edge[(k + 1) % 4]
    const v = (k % 2) * 0.5
    for (const [j, [y, z, ny, nz, u]] of rings.entries()) {
      const a = positions.length / 3
      for (const [x, h] of [
        [x0, h0],
        [x1, h1],
      ]) {
        positions.push(x * 0.009, y + ny * h * 0.0078, z + nz * h * 0.0078)
        normals.push((h0 - h1) / 2, (ny * (x1 - x0)) / 2, (nz * (x1 - x0)) / 2)
      }
      uv.push(u, v + 0.012, u, v + 0.488)
      if (j) indices.push(a - 2, a - 1, a, a, a - 1, a + 1)
    }
  }
  return new T.BufferGeometry()
    .setIndex(indices)
    .setAttribute('position', new T.Float32BufferAttribute(positions, 3))
    .setAttribute('normal', new T.Float32BufferAttribute(normals, 3))
    .setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
}

export function transmission(w, wheel) {
  const rise = 0.416 - 0.3209
  const origin = [-0.092, 0.416, 0.7655 - Math.sqrt(span ** 2 - rise ** 2)]
  const drive = w.node('Countershaft', origin, w.frame)
  const chain = w
    .node('DriveChain', origin, w.frame)
    .setExtras({ front, rear, links, pitch, span })
    .setRotation(
      new T.Quaternion().setFromAxisAngle(new T.Vector3(1, 0, 0), Math.asin(rise / span)).toArray(),
    )
  const mesh = w.doc.createMesh('Rollers')
  w.emit(mesh, band(), w.chain)
  chain.setMesh(mesh)
  for (const [node, teeth, r, x] of [
    [drive, front, small, 0],
    [wheel, rear, big, -0.092],
  ]) {
    const steel = (g, c = 0x868581) => w.paint(node, w.metal, c, g)
    if (node === wheel) {
      const lathe = new T.LatheGeometry(
        [
          [0.068, -0.003],
          [r - 0.006, -0.003],
          [r - 0.006, 0.003],
          [0.068, 0.003],
          [0.068, -0.003],
        ].map((p) => new T.Vector2(...p)),
        45,
      )
      steel(lathe.rotateZ(-Math.PI / 2).translate(x, 0, 0))
      for (let j = 0; j < 6; j++) {
        const angle = (j * tau) / 6
        steel(box([-0.075, 0, 0.052], [0.036, 0.025, 0.073]).rotateX(angle), 0x525358)
        steel(rod([-0.098, 0, 0.078], [-0.094, 0, 0.078], 0.007, 6).rotateX(angle), 0xc7c5be)
      }
    } else steel(rod([-0.003, 0, 0], [0.003, 0, 0], r - 0.006, 24))
    for (let j = 0; j < teeth; j++)
      steel(box([x, 0, r - 0.004], [0.005, 0.007, 0.009]).rotateX((j * tau) / teeth))
  }
}
