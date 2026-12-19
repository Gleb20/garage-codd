import { V, sides, box, rod, pipe, rotation } from './parts.mjs'
import { TorusGeometry } from 'three'

// Концы упоров связаны с кузовом и с дверью. Длина штока рассчитывается
// между этими точками в каждой из тех же 17 поз, что у Liftgate.
export function struts(w, track, time, angle) {
  for (const s of sides) {
    const base = [0.51 * s, 1.13, 1.781],
      end = [0.51 * s, 1.037, 1.983]
    const pivot = new V(...w.Lift.getTranslation())
    const n = w.node('Support' + (s < 0 ? 'L' : 'R'), base)
    const pos = [],
      scale = []
    for (let i = 0; i <= 16; i++) {
      const a = angle * (0.5 - 0.5 * Math.cos((i * Math.PI) / 16))
      const p = new V(...end)
        .sub(pivot)
        .applyAxisAngle(new V(1, 0, 0), a)
        .add(pivot)
        .sub(new V(...base))
      const t = (time * i) / 16
      pos.push([t, rotation([1, 0, 0], Math.atan2(p.z, p.y))])
      scale.push([t, [1, p.length(), 1]])
    }
    n.setRotation(pos[0][1]).setScale(scale[0][1])
    track(n, 'rotation', pos)
    track(n, 'scale', scale)
    w.paint(n, w.trim, 0x191c20, rod([0, 0, 0], [0, 0.58, 0], 0.013))
    w.paint(n, w.metal, 0xb2b8c5, rod([0, 0.58, 0], [0, 1, 0], 0.007))
    w.paint(w.Body, w.trim, 0x24282d, box(base, [0.072, 0.053, 0.041]))
  }
}

export function lighting(w) {
  const { paint, Body, glass, metal, trim } = w
  for (const s of sides) {
    const x = 0.646 * s,
      y = 0.603,
      z = -2.024
    // Проектор за защитной линзой, рёбра отражателя и световод в брови.
    const lamp = (g, c, m) => paint(Body, m, c, g.rotateY(-0.51 * s).translate(x, y, z))
    lamp(rod([0, 0, 0.023], [0, 0, -0.013], 0.051, 24), 0x14191c, trim)
    lamp(new TorusGeometry(0.044, 0.004, 6, 24).translate(0, 0, -0.015), 0xd6dce0, metal)
    lamp(rod([0, 0, -0.012], [0, 0, -0.019], 0.036, 24, 0.031), 0x536e87, glass)
    lamp(rod([0, 0, -0.019], [0, 0, -0.021], 0.019, 24), 0xb9cede, glass)
    for (let i = 0; i < 6; i++)
      lamp(box([s * 0.06, 0.035 - i * 0.014, -0.008], [0.014, 0.005, 0.01]), 0x939fa9, metal)
    const line = [
      [0.502, 0.825, -2.092],
      [0.54, 0.83, -2.068],
      [0.634, 0.847, -1.992],
      [0.722, 0.865, -1.894],
      [0.749, 0.843, -1.855],
      [0.746, 0.811, -1.869],
    ]
    paint(
      Body,
      glass,
      0xe5edf6,
      pipe(
        line.map(([x, y, z]) => [s * x, y, z]),
        0.007,
      ),
    )
    for (let j = 0; j < 3; j++)
      paint(
        Body,
        glass,
        0xe8ecf1,
        box([s * 0.743, 0.803 - 0.012 * j, -1.886], [0.012, 0.004, 0.016], 0, s * 0.67),
      )
    // Нижняя кромка окон и чёрный молдинг на пороге.
    paint(
      Body,
      metal,
      0xb6bac1,
      pipe(
        [
          [s * 0.756, 1.056, -0.767],
          [s * 0.756, 1.08, -0.24],
          [s * 0.752, 1.117, 0.29],
          [s * 0.738, 1.155, 0.73],
          [s * 0.7, 1.211, 1.155],
        ],
        0.004,
      ),
    )
    paint(Body, trim, 0x262a30, box([s * 0.842, 0.291, 0.037], [0.035, 0.036, 1.71]))
  }
}
