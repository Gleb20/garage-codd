import * as T from 'three'
import { box, panel, rod, rotation, sides, tau } from '../moskvich/parts.mjs'

const black = 0x191b1d
const white = 0xe7e6df
const cylinder = (a, b, r, segments = 24, end = r) => rod([0, a, 0], [0, b, 0], r, segments, end)

// Размеры и форма по крупным планам и чертежу сходного корпуса AXIS.
// Поворот идёт по тёмному стыку над неподвижным белым стаканом.
function head(w, tip, lift, frames) {
  const camera = w.node('Camera', [0, 0.029, 0], tip)
  const fixed = (g, c = white) => w.paint(tip, w.shell, c, g)
  const part = (g, c = white, m = w.shell) => w.paint(camera, m, c, g)
  fixed(cylinder(-0.006, 0.031, 0.073), black)
  fixed(cylinder(0.029, 0.045, 0.081, 24, 0.092))
  fixed(cylinder(0.044, 0.156, 0.092))
  fixed(cylinder(0.079, 0.081, 0.093), 0x94948e)
  fixed(cylinder(0.155, 0.168, 0.086), 0x373a3c)
  for (const s of sides) {
    fixed(panel([s * 0.095, 0.066, 0], [0.073, 0.035, 0.039], 0.009, 0.002, 0, Math.PI / 2))
    fixed(box([s * 0.115, 0.067, 0], [0.002, 0.013, 0.055]), 0x515153)
    for (const y of [0.095, 0.141]) {
      fixed(rod([s * 0.055, y, 0.07], [s * 0.058, y, 0.076], 0.0045, 8), black)
    }
  }

  // Закруглённые щёки вилки, открытый паз и ось наклона.
  const arch = new T.Shape()
    .moveTo(-0.078, 0.148)
    .lineTo(0.078, 0.148)
    .absarc(0, 0.339, 0.078, 0, Math.PI)
    .closePath()
  part(panel([0, 0.231, 0], [0.087, 0.188, 0.174], 0.008, 0.003))
  for (const s of sides) {
    const cheek = new T.ExtrudeGeometry(arch, {
      depth: 0.034,
      curveSegments: 9,
      bevelSize: 0.011,
      bevelThickness: 0.011,
      bevelSegments: 3,
    })
    part(cheek.rotateY((s * Math.PI) / 2).translate(s * 0.046, 0, 0))
    for (const [y, z] of [
      [0.159, 0.041],
      [0.275, -0.07],
      [0.367, 0.048],
    ]) {
      part(rod([s * 0.088, y, z], [s * 0.092, y, z], 0.0047, 8), 0x414348)
    }
  }
  part(rod([-0.041, 0.363, 0], [0.041, 0.363, 0], 0.032, 18), 0x3e4141)
  part(panel([0, 0.414, 0], [0.062, 0.144, 0.071], 0.021))
  part(box([0, 0.45, 0], [0.074, 0.016, 0.115]), 0xc3c5c6)

  // Защитное стекло утоплено в тубус. Козырёк выступает над объективом.
  const barrel = (a, b, r, c, m) => part(rod([0, 0.502, a], [0, 0.502, b], r, 24), c, m)
  barrel(-0.126, 0.123, 0.047)
  barrel(-0.118, -0.114, 0.048, 0x73787b)
  barrel(0.112, 0.142, 0.05, black)
  barrel(0.141, 0.143, 0.039, 0x383c3c)
  barrel(0.142, 0.144, 0.031, 0x9ca9b3, w.glass)
  const hood = new T.CylinderGeometry(0.056, 0.056, 0.289, 16, 1, true, -Math.PI / 2, Math.PI)
  hood.rotateX(-Math.PI / 2).translate(0, 0.502, 0.022)
  part(hood)
  for (const s of sides) {
    part(box([s * 0.05, 0.503, -0.003], [0.012, 0.009, 0.216]))
    part(box([s * 0.05, 0.496, -0.003], [0.009, 0.006, 0.212]), 0x858783)
  }
  lift(
    camera,
    'rotation',
    frames.map(([t, f]) => [t, rotation([0, 1, 0], -3.48 * T.MathUtils.smoothstep(f, 0.35, 0.92))]),
  )
}

export function cameraMast(w) {
  const mast = w.node('Mast', [-0.768, 2.678, 6.919])
  const base = (g, c = black) => w.paint(mast, w.frame, c, g)
  base(cylinder(-0.004, 0.048, 0.123))
  base(cylinder(0.034, 0.296, 0.155, 32), 0x454241)
  base(cylinder(0.294, 0.298, 0.156, 32))
  base(cylinder(0.297, 0.301, 0.132), 0x494948)
  for (let i = 0; i < 10; i++) {
    const theta = (tau * i) / 10
    const bolt = (r) => [r * Math.sin(theta), 0.048, r * Math.cos(theta)]
    base(rod(bolt(0.151), bolt(0.157), 0.0045, 6), 0x8c8a83)
  }

  // На фото видны две верхние ступени. Шаг скрытых секций принят таким же.
  // Ход 2,59 м воспроизводит снятое положение, предел механизма неизвестен.
  const lift = w.animation('MastLift')
  const frames = Array.from({ length: 31 }, (_, i) => [
    i / 10,
    (1 - Math.cos((i * Math.PI) / 30)) / 2,
  ])
  let tip = mast
  for (let j = 0; j < 5; j++) {
    const offset = j ? 0.021 : 0.319
    tip = w.node('MastStage' + (j + 1), [0, offset, 0], tip)
    const r = 0.055 - j * 0.009
    w.paint(tip, w.frame, 0x343434, cylinder(-0.65, 0, r, 16))
    w.paint(tip, w.frame, black, cylinder(-0.018, 0.001, r + 0.006, 16))
    w.paint(tip, w.frame, 0x858582, cylinder(-0.015, -0.01, r + 0.007, 16))
    lift(
      tip,
      'translation',
      frames.map(([t, f]) => [t, [0, offset + 0.518 * f, 0]]),
    )
  }

  // Верхний конец закреплён под площадкой. Нижние витки уходят в кожух.
  const cable = w.node('MastCable', [0, 0.013, 0], tip)
  const path = Array.from({ length: 129 }, (_, i) => {
    const a = (i * tau) / 16 - 0.47
    const r = i ? 0.113 : 0.067
    const drop = (0.365 * i) / 16 + 0.114 * (1 - Math.exp(-i / 2))
    return new T.Vector3(r * Math.sin(a), -drop, r * Math.cos(a))
  })
  const spring = new T.TubeGeometry(new T.CatmullRomCurve3(path), 144, 0.007, 6)
  w.paint(cable, w.trim, 0x252731, spring)
  const scale = (f) => [1, 0.46 + 0.54 * f, 1]
  cable.setScale(scale(0))
  lift(
    cable,
    'scale',
    frames.map(([t, f]) => [t, scale(f)]),
  )
  head(w, tip, lift, frames)
}
