import * as T from 'three'
import { workshop, rod, pipe, box, panel, sides, tau, rotation } from '../moskvich/parts.mjs'
import { maps } from './maps.mjs'
import { wheels } from './wheels.mjs'
import { drive } from './drive.mjs'
import { cargo } from './cargo.mjs'
import { cockpit } from './cockpit.mjs'

export async function veloModel(doc, scene, buffer, emit, source, body) {
  const w = workshop(doc, scene, buffer, emit)
  w.emit = (n, g, m) => {
    if (!n.getMesh()) n.setMesh(doc.createMesh(n.getName() + 'Parts'))
    emit(n.getMesh(), g, m)
  }
  const { metal, trim, node, paint, animation } = w
  const frame = node('Frame')
  frame.addChild(body)
  const origin = new Map([
    [frame, new T.Vector3()],
    [body, new T.Vector3()],
  ])
  function part(name, at, parent) {
    const pos = new T.Vector3(...at)
    const n = node(name, pos.clone().sub(origin.get(parent)).toArray(), parent)
    origin.set(n, pos)
    return n
  }
  function local(n, g) {
    const { x, y, z } = origin.get(n)
    return g.translate(-x, -y, -z)
  }
  const draw = (n, g, color = 0x202226, m = trim) => paint(n, m, color, local(n, g))
  function donor(n, i, center, size) {
    const sourceNode = source.listNodes()[i]
    const p = sourceNode.getMesh().listPrimitives()[0],
      g = new T.BufferGeometry()
    for (const key of ['position', 'normal'])
      g.setAttribute(
        key,
        new T.BufferAttribute(p.getAttribute(key.toUpperCase()).getArray().slice(), 3),
      )
    g.setIndex(new T.BufferAttribute(p.getIndices().getArray(), 1))
      .applyMatrix4(new T.Matrix4().fromArray(sourceNode.getWorldMatrix()))
      .rotateY(Math.PI)
      .center()
    const b = g.boundingBox.getSize(new T.Vector3())
    draw(n, g.scale(...size.map((v, k) => v / b.getComponent(k))).translate(...center), 0x282a2d)
  }
  const spin = (angle) =>
    Array.from({ length: 51 }, (_, i) => [i / 25, rotation([1, 0, 0], (angle * i) / 50)])
  Object.assign(w, { part, draw, donor, spin, local })
  await maps(w, source)
  const steer = part('SteeringWheel', [0, 0.96, -0.41], frame).setExtras({
    axis: [0, 1, 0.36],
    ratio: 1,
  })
  wheels(w, frame, steer)
  drive(w, frame)
  cargo(w, frame)
  cockpit(w, steer)
  const coat = w.surface('Satin powder', 0.423, 0.38)
  const tube = (g) => draw(body, g, 0x292c31, coat)
  tube(
    pipe(
      [
        [0, 0.984, -0.406],
        [0, 0.938, -0.322],
        [0, 0.751, 0.045],
        [0, 0.739, 0.184],
      ],
      0.021,
      12,
    ),
  )
  tube(rod([0, 0.333, 0.09], [0, 0.805, 0.201], 0.029, 16))
  tube(rod([0, 0.733, 0.181], [0, 0.956, 0.235], 0.02, 16))
  for (const y of [0.794, 0.922])
    draw(
      body,
      rod(
        [0, y, 0.09 + (y - 0.333) * 0.235],
        [0, y + 0.016, 0.094 + (y - 0.333) * 0.235],
        0.033,
        16,
      ),
    )
  draw(body, box([0, 0.939, 0.244], [0.052, 0.035, 0.075]))
  donor(part('Saddle', [0, 0, 0], frame), 2, [0, 0.966, 0.225], [0.206, 0.078, 0.257])
  tube(rod([0, 0.864, -0.445], [0, 1.009, -0.392], 0.038, 24))
  tube(rod([-0.073, 0.333, 0.09], [0.073, 0.333, 0.09], 0.029, 16))
  const pack = part('Battery', [0, 0, 0], frame)
  // Батарея и грани нижней трубы в общей системе координат.
  const angle = Math.atan2(0.544, 0.492)
  const point = (x, d, h = 0) => [
    x,
    0.333 + d * Math.sin(angle) + h * Math.cos(angle),
    0.09 - d * Math.cos(angle) + h * Math.sin(angle),
  ]
  tube(panel(point(0, 0.393), [0.075, 0.095, 0.786], 0.014, 0.003, angle))
  draw(
    pack,
    panel(point(0, 0.358, 0.012), [0.084, 0.093, 0.447], 0.013, 0.002, angle),
    0x22242a,
    coat,
  )
  for (const d of [0.144, 0.566])
    draw(pack, panel(point(0, d, 0.012), [0.087, 0.097, 0.022], 0.015, 0.002, angle), 0x35373b)
  draw(
    pack,
    panel(point(0, 0.549, 0.062), [0.064, 0.042, 0.005], 0.004, 0.0008, angle - Math.PI / 2),
    0x34383b,
  )
  draw(pack, box(point(0, 0.546, 0.0645), [0.048, 0.002, 0.017], angle), 0x17181c)
  for (let i = 0; i < 4; i++)
    draw(pack, box(point((i - 1.5) * 0.01, 0.546, 0.0656), [0.006, 0.001, 0.005], angle), 0x51bc33)
  draw(pack, box(point(0, 0.526, 0.061), [0.022, 0.006, 0.02], angle), 0x23252a)
  draw(pack, rod(point(-0.037, 0.597), point(-0.043, 0.597), 0.012, 18), 0x646565, metal)
  draw(pack, rod(point(-0.043, 0.597), point(-0.044, 0.597), 0.008, 16))
  draw(pack, box(point(-0.044, 0.597), [0.002, 0.01, 0.002], angle), 0x80848a, metal)
  for (const x of [-0.025, 0.025])
    draw(pack, rod(point(x, 0.52, 0.057), point(x, 0.52, 0.062), 0.003, 6), 0x949798, metal)
  const badge = new T.PlaneGeometry(0.044, 0.045, 10, 1)
  const pos = badge.attributes.position
  for (let i = 0; i < pos.count; i++) {
    const a = pos.getX(i) / 0.038
    pos.setXYZ(i, -0.039 * Math.sin(a), pos.getY(i), -0.039 * Math.cos(a))
  }
  badge.rotateX(Math.atan(0.36)).translate(0, 0.963, -0.408)
  w.sticker(body, badge, [307, 54, 49, 62])
  for (const s of sides) {
    for (const [d, x, h, l, b, uv] of [
      [0.359, 0.0426, 0.012, 0.302, 0.048, [118, 386, 148, 34]],
      [0.68, 0.0382, 0, 0.159, 0.05, [140, 501, 103, 34]],
    ]) {
      const g = new T.PlaneGeometry(l, b)
        .rotateY((s * Math.PI) / 2)
        .rotateX(angle)
        .translate(...point(s * x, d, h))
      w.sticker(pack, g, uv)
    }
    // Верхние перья расходятся до крыла, нижние обходят кассету и тормоз.
    const x = s < 0 ? -0.086 : 0.067,
      end = s * 0.107
    tube(
      pipe(
        [
          [0, 0.333, 0.09],
          [s < 0 ? -0.078 : x, 0.337, 0.184],
          [s < 0 ? -0.078 : x, 0.344, 0.298],
          [x, 0.35, 0.406],
          [x, 0.356, 0.475],
          [end, 0.36, 0.53],
          [end, 0.378, 0.62],
        ],
        0.011,
        10,
      ),
    )
    tube(
      pipe(
        [
          [s * 0.013, 0.674, 0.169],
          [x, 0.639, 0.22],
          [x, 0.53, 0.39],
          [x, 0.483, 0.471],
          [end, 0.431, 0.543],
          [end, 0.378, 0.62],
        ],
        0.011,
        10,
      ),
    )
    tube(rod([s * 0.096, 0.378, 0.62], [s * 0.117, 0.378, 0.62], 0.017, 10))
    for (let i = 0; i < 8; i++) {
      const k = i * 0.033
      w.arrow(body, [x + s * 0.011, 0.613 - k * 0.643, 0.261 + k], s, 0.581)
    }
  }
  draw(
    body,
    pipe(
      [
        [0.105, 0.305, 0.64],
        [0.115, 0.331, 0.696],
        [0.118, 0.391, 0.675],
        [0.098, 0.39, 0.584],
        [0.092, 0.376, 0.511],
        [0.081, 0.36, 0.404],
        [0.043, 0.335, 0.16],
        [0.029, 0.365, 0.058],
      ],
      0.0036,
    ),
  )
  const leg = part('Kickstand', [-0.086, 0.329, 0.396], frame)
  draw(body, box([-0.074, 0.348, 0.396], [0.037, 0.05, 0.058]))
  draw(leg, rod([-0.086, 0.329, 0.396], [-0.162, 0.018, 0.338], 0.012, 10, 0.009))
  draw(leg, rod([-0.088, 0.327, 0.396], [-0.12, 0.197, 0.372], 0.016, 10, 0.013))
  draw(leg, box([-0.162, 0.009, 0.339], [0.033, 0.018, 0.068]))
  draw(leg, rod([-0.104, 0.329, 0.396], [-0.077, 0.329, 0.396], 0.009, 8), 0xadb4bc, metal)
  animation('Stand')(leg, 'rotation', [
    [0, rotation([1, 0, 0], -1.6)],
    [0.48, rotation([1, 0, 0], 0)],
  ])
  leg.setRotation(rotation([1, 0, 0], -1.6))
  w.flush()
  // Стандартный COLOR_0 glTF. У линейных компонентов диапазон 0…1,
  // ошибка округления до 16 бит меньше 0,000008 даже в тёмных материалах.
  for (const mesh of doc.getRoot().listMeshes()) {
    for (const primitive of mesh.listPrimitives()) {
      const color = primitive.getAttribute('COLOR_0')
      if (!color) continue
      const packed = Uint16Array.from(color.getArray(), (v) => Math.round(v * 65535))
      color.setArray(packed).setNormalized(true)
    }
  }
}
