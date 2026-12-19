import { details } from './details.mjs'
import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { workshop, rod, pipe, box, rotation, sides } from '../moskvich/parts.mjs'
import { maps } from './maps.mjs'
import { wheels } from './wheels.mjs'
import { islands } from './islands.mjs'
import { cases } from './cases.mjs'

export async function motoModel(doc, scene, buffer, emit, source, body) {
  const w = workshop(doc, scene, buffer, emit)
  const { node, paint, metal, trim, surface } = w
  await maps(w, source)
  const frame = (w.frame = node('Frame'))
  frame.addChild(body)
  const axis = [0, 1, Math.tan((28 * Math.PI) / 180)]
  const steer = (w.steer = node('SteeringWheel', [0, 1.176, -0.237], frame).setExtras({
    axis,
    ratio: 1,
  }))
  const fork = node('Fork', [0, -0.8467, -0.5285], steer)
  const screen = node('Cockpit', undefined, frame)
  const engine = node('Engine', undefined, frame)
  const beacon = (w.beam = node('Beam', undefined, frame))
  const lens = surface('Solar glass', 0.085, 0.11)
    .setBaseColorFactor([0.38, 0.49, 0.53, 0.24])
    .setAlphaMode('BLEND')
  const drl = surface('Daylight', 0.2, 0.1, 0xadc3d3)
  const amber = surface('Amber', 0.18, 0.19)
  const silver = surface('Fairing', 0.265, 0.58)
  const all = islands(source)
  const batches = new Map()
  function decal(n, g, m) {
    if (!batches.has(n)) batches.set(n, new Map())
    const l = batches.get(n)
    if (!l.has(m)) l.set(m, [])
    l.get(m).push(g.toNonIndexed())
  }
  // Индексы принадлежат только проверенной паре moto.gltf / moto.bin с сайта.
  for (const [i, set] of all.entries())
    for (const [j, g] of set.entries()) {
      g.translate(-0.0025, 0.002, 0.0155).scale(2.118, 2.118, 2.118)
      const at = (target, m = trim, c = 0x202126) => paint(target, m, c, g)
      if (i === 1 && [1, 6].includes(j)) decal(j === 1 ? body : engine, g, w.details)
      if (i === 2) at(body, w.glass, 0xaa0710)
      if (i === 3) {
        if (j >= 14 && j <= 17) g.translate(0.024, j === 17 ? -0.009 : 0, 0.065)
        if (j < 10) at(steer, trim, 0x212327)
        else if (j >= 14 && j <= 17) at(beacon)
        else if (j === 26 || j === 24 || (j >= 42 && j <= 74)) continue
        else at(j === 28 || j === 35 ? engine : body, trim, j === 28 ? 0x393a3b : 0x202124)
      }
      if (i === 6) decal(j === 2 || j === 3 ? beacon : body, g, w.details)
      if (i === 8 && j === 0) decal(screen, g, w.details)
      if (i === 9) at(body, drl, 0xeaf7ff)
      if (i === 10 || i === 12 || i === 24 || i === 20 || (i >= 21 && i <= 23))
        at(i === 20 ? beacon : i === 24 ? screen : body, lens, 0xffffff)
      if (i === 11 && j < 2) at(steer, trim, 0xda2818)
      if (i === 13) decal(screen, g, w.mark)
      if (i === 14) decal(body, g, w.head)
      if (i === 16) decal(body, g, w.seat)
      if (i === 17) at(body, w.lime, 0x51bc33)
      if (i === 18) {
        // Пять граней печати свёрнуты в линию UV. Под ними остаётся зелёный обтекатель.
        const uv = g.attributes.uv,
          keep = []
        for (let k = 0; k < g.index.count; k += 3) {
          const [a, b, c] = g.index.array.subarray(k, k + 3)
          const u = uv.getX(a),
            v = uv.getY(a)
          if (
            Math.abs((uv.getX(b) - u) * (uv.getY(c) - v) - (uv.getX(c) - u) * (uv.getY(b) - v)) >
            1e-14
          )
            keep.push(a, b, c)
        }
        decal(body, g.setIndex(keep), w.print)
      }
      if (i === 19) g.translate(0.024, 0, 0.065)
      if (i === 19) at(beacon, amber, 0xff7610)
      if (i === 25) {
        if (
          j < 2 ||
          (j >= 38 && j <= 41) ||
          j === 50 ||
          (j >= 55 && j <= 62) ||
          (j >= 69 && j <= 112 && j !== 108) ||
          j === 120 ||
          j === 132 ||
          (j >= 133 && j <= 184)
        )
          continue
        // Дуга остаётся внутри стенок. Выступающие лапки огибают задние
        // углы кофров со стороны фонаря и не выходят в объём груза.
        if (j === 35) {
          const points = g.attributes.position
          for (let k = 0; k < points.count; k++) {
            const x = points.getX(k),
              z = points.getZ(k)
            if (Math.abs(x) > 0.18)
              points.setX(k, x - Math.sign(x) * 0.02 * Math.min(1, (Math.abs(x) - 0.18) / 0.023))
            if (z > 0.94 && z < 1.02 && points.getY(k) < 0.86)
              points.setZ(k, z + 0.048 * Math.min(1, Math.max(0, (Math.abs(x) - 0.2) / 0.024)))
          }
          g.computeVertexNormals()
        }
        if (j >= 31 && j <= 34) g.scale(0.94, 1, 1)
        if (j === 37) {
          g.computeBoundingBox()
          g.translate(0, 1.043 - g.boundingBox.max.y, 0)
        }
        if (j === 185) {
          at(body, w.lime, 0x51bc33)
          continue
        }
        const target =
          j <= 21
            ? steer
            : j === 67
              ? screen
              : j === 23 || j === 24
                ? beacon
                : j >= 116 && j <= 127
                  ? engine
                  : body
        const black = [
          6, 23, 24, 42, 48, 49, 51, 52, 53, 54, 63, 64, 67, 113, 114, 115, 128, 129, 130, 131,
        ].includes(j)
        at(
          target,
          j === 108 ? silver : black ? trim : metal,
          black
            ? 0x27292b
            : j === 7 || j === 8
              ? 0xc2d4d7
              : j === 121 || j === 122
                ? 0x9f7960
                : 0xc2c3c4,
        )
      }
      if (i === 26) at(body)
    }
  // Верхнее ребро таблички ближе к колесу. Собственная UV с единственной надписью.
  const plate = new T.PlaneGeometry(0.184, 0.114).rotateX(-0.568).translate(-0.001, 0.76, 1.14)
  const uv = plate.attributes.uv
  for (let k = 0; k < uv.count; k++) uv.setY(k, 1 - uv.getY(k))
  decal(body, plate, w.label)
  for (const [n, list] of batches) {
    if (!n.getMesh()) n.setMesh(doc.createMesh(n.getName() + 'Parts'))
    for (const [m, gs] of list) emit(n.getMesh(), mergeGeometries(gs), m)
  }
  wheels(w)
  mechanics(w, engine, fork)
  details(w, engine)
  cases(w, all)
  const rotationClip = w.animation('Steering')
  rotationClip(
    steer,
    'rotation',
    [0, 0.115, 0, -0.115, 0].map((a, i) => [i * 0.48, rotation(axis, a)]),
  )
  warnings(w)
  w.flush()
  // Исходник руля и детали мастерской размечены в общих метрах.
  const offset = new T.Vector3(...steer.getTranslation()),
    v = new T.Vector3()
  for (const p of steer.getMesh().listPrimitives()) {
    const a = p.getAttribute('POSITION')
    const positions = new T.BufferAttribute(a.getArray(), 3)
    for (let i = 0; i < a.getCount(); i++)
      v.fromBufferAttribute(positions, i)
        .sub(offset)
        .toArray(a.getArray(), i * 3)
  }
}

function mechanics(w, engine, fork) {
  const { node, frame, steer, paint, metal, trim } = w
  const stand = node('Stand', [0, 0.275, 0.232], frame)
  const arm = node('Swingarm', [0, 0.417, 0.146], frame)
  const dark = (n, g) => paint(n, trim, 0x26272a, g)
  const steel = (n, g) => paint(n, metal, 0xa9aeb3, g)
  for (const s of sides) {
    const x = s * 0.097
    // Перья и пыльники. Подвижный стакан задан относительно передней оси.
    const line = (y) => [x, y, -0.7655 + (y - 0.3293) * 0.532]
    steel(steer, rod(line(0.49), line(1.122), 0.026, 16))
    dark(steer, rod(line(0.7), line(1.103), 0.034, 16))
    steel(steer, rod(line(0.944), line(0.982), 0.039, 16))
    dark(fork, rod([x, 0, 0], [x, 0.29, 0.154], 0.036, 16))
    steel(fork, rod([x, 0.27, 0.144], [x, 0.293, 0.156], 0.038, 16))
    steel(fork, rod([x, 0, 0], [s * 0.14, 0, 0], 0.021, 10))
    dark(fork, box([s * 0.092, 0.187, 0.055], [0.025, 0.284, 0.088], 0.395))
    paint(fork, w.glass, 0xff8a0d, box([s * 0.106, 0.213, 0.071], [0.005, 0.091, 0.028], 0.395))
    for (const [y, z] of [
      [0.804, 0.714],
      [0.874, 0.907],
    ])
      steel(frame, rod([s * 0.19, y, z], [s * 0.23, y, z], 0.008, 10))
    dark(arm, box([s * 0.132, -0.048, 0.31], [0.052, 0.094, 0.625], 0.153))
    steel(arm, box([s * 0.16, -0.094, 0.61], [0.014, 0.045, 0.086], 0.15))
    steel(arm, rod([x, -0.096, 0.6195], [s * 0.17, -0.096, 0.6195], 0.017, 8))
    dark(stand, rod([x, 0, 0], [s * 0.149, -0.263, 0.043], 0.014))
    dark(stand, box([s * 0.149, -0.269, 0.043], [0.056, 0.012, 0.077]))
    dark(frame, rod([x, 0.275, 0.232], [x, 0.43, 0.134], 0.019))
    dark(
      frame,
      pipe(
        [
          [s * 0.094, 0.807, -0.287],
          [s * 0.19, 0.609, -0.079],
          [s * 0.148, 0.382, 0.11],
          [s * 0.129, 0.536, 0.363],
        ],
        0.018,
      ),
    )
    steel(
      engine,
      pipe(
        [
          [s * 0.049, 0.482, -0.247],
          [s * 0.065, 0.353, -0.298],
          [s * 0.058, 0.258, -0.22],
          [s * 0.047, 0.237, 0.148],
          [0.11, 0.37, 0.407],
        ],
        0.023,
        10,
      ),
    )
    dark(
      frame,
      pipe(
        [
          [x, 0.356, -0.75],
          [s * 0.115, 0.722, -0.5],
          [s * 0.119, 0.951, -0.403],
          [s * 0.278, 1.15, -0.27],
        ],
        0.005,
      ),
    )
    for (let i = 0; i < 6; i++)
      dark(engine, box([s * 0.073, 0.612 + i * 0.026, -0.143], [0.162, 0.009, 0.19], -0.25))
  }
  for (const y of [0.976, 1.098])
    steel(
      steer,
      rod(
        [-0.102, y, -0.7655 + (y - 0.3293) * 0.532],
        [0.102, y, -0.7655 + (y - 0.3293) * 0.532],
        0.031,
        10,
      ),
    )
  steel(steer, rod([0, 1.09, -0.36], [0, 1.152, -0.26], 0.036, 12))
  dark(stand, rod([-0.13, -0.171, 0.028], [0.13, -0.171, 0.028], 0.013))
  for (const y of [-0.106, 0.094])
    dark(arm, box([-0.09, y - 0.048, 0.31], [0.013, 0.014, 0.63], 0.154))
  // Скруглённая дуга переднего крыла с завальцованными кромками.
  const fender = new T.LatheGeometry(
    [
      [-0.069, 0.333],
      [-0.068, 0.35],
      [-0.054, 0.369],
      [0, 0.38],
      [0.054, 0.369],
      [0.068, 0.35],
      [0.069, 0.333],
    ].map(([x, r]) => new T.Vector2(r, x)),
    40,
    0.41,
    2.12,
  )
    .rotateZ(-Math.PI / 2)
    .rotateX(Math.PI)
  dark(fork, fender)
  dark(engine, box([0.164, 0.588, 0.702], [0.154, 0.148, 0.176], -0.51))
  steel(engine, rod([0.11, 0.567, 0.756], [0.194, 0.749, 0.719], 0.014, 10))
  steel(engine, rod([0.176, 0.65, 0.76], [0.197, 0.665, 0.781], 0.016, 6))
  steel(engine, rod([0.13, 0.377, 0.398], [0.173, 0.636, 0.784], 0.056, 16, 0.077))
  dark(engine, rod([0.173, 0.636, 0.784], [0.181, 0.675, 0.858], 0.077, 16, 0.058))
  steel(engine, rod([0.181, 0.675, 0.858], [0.184, 0.684, 0.875], 0.036, 16))
  dark(engine, rod([0.184, 0.684, 0.875], [0.185, 0.686, 0.879], 0.027, 16))
}

function warnings(w) {
  const clip = w.animation('Beacons')
  for (const s of sides) {
    const flash = w.node(s < 0 ? 'BeaconLeft' : 'BeaconRight', undefined, w.beam)
    const hot = w.surface('Strobe', 0.15, 0, 0xffae28).setEmissiveFactor([1, 0.49, 0.01])
    w.paint(flash, hot, 0xffcc66, box([s * 0.222, 0.888, -0.656], [0.101, 0.042, 0.012]))
    w.paint(flash, hot, 0xffcc66, rod([0.219, 1.556, 1.054], [0.219, 1.589, 1.054], 0.048, 20))
    flash.setScale([0.0001, 0.0001, 0.0001])
    clip(
      flash,
      'scale',
      Array.from({ length: 21 }, (_, i) => [
        i * 0.04,
        Array(3).fill([1, 2, 5, 6].includes(i - (s > 0 ? 10 : 0)) ? 1 : 0.0001),
      ]),
      'STEP',
    )
  }
}
