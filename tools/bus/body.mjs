import * as T from 'three'
import { box, panel, pipe, rod, rotation, sides } from '../moskvich/parts.mjs'
const black = 0x141820,
  grey = 0x929193,
  silver = 0xd6d9db

// Два равных рычага на общем вертикальном валу. Обратный угол
// на полотне оставляет стекло параллельным борту во всём диапазоне.
function door(w, front, z) {
  const name = front ? 'Entry' : 'Middle',
    pivot = w.node(name + 'Shaft', [1.163, 0, z + 0.41])
  const leaf = w.node(name, [0.058, 0, -0.535], pivot)
  const clip = w.animation(name + 'Door')
  for (const [part, k] of [
    [pivot, -1],
    [leaf, 1],
  ]) {
    clip(
      part,
      'rotation',
      Array.from({ length: 25 }, (_, j) => [
        j / 15,
        rotation([0, 1, 0], k * 2.52 * (0.5 - 0.5 * Math.cos((Math.PI * j) / 24))),
      ]),
    )
  }
  const mark = (g, c = black, m = w.frame) =>
    w.paint(leaf, m, c, g.translate(-1.221, 0, -z + 0.125))
  const top = front ? 2.91 : 3.415,
    low = front ? 1.01 : 2.22
  const slab = box([1.254, (low + 0.185) / 2, z], [0.044, low - 0.185, 0.942]).toNonIndexed()
  w.skin(leaf, slab, 1)
  slab.translate(-1.221, 0, -z + 0.125)
  if (front) {
    mark(box([1.252, 1.96, z], [0.021, 1.9, 0.934]), 0xffffff, w.pane)
    for (const y of [1.01, 1.99, 2.88]) mark(box([1.25, y, z], [0.056, 0.063, 0.95]))
    mark(box([1.28, 1.08, z], [0.009, 0.095, 0.934], -0.185))
    mark(box([1.208, 1.52, z], [0.029, 0.026, 0.87]))
  } else {
    mark(box([1.278, 1.419, z], [0.004, 0.012, 0.932]))
    mark(box([1.248, 2.818, z], [0.018, 1.198, 0.927]), 0xffffff, w.tint)
    for (const y of [2.223, 3.396]) mark(box([1.25, y, z], [0.057, 0.039, 0.951]))
  }
  for (const sign of sides)
    mark(box([1.241, (top + 0.18) / 2, z + sign * 0.462], [0.064, top - 0.18, 0.032]))
  mark(panel([1.283, 0.91, z + 0.188], [0.237, 0.119, 0.021], 0.049, 0, 0, Math.PI / 2))
  mark(rod([1.29, 0.91, z + 0.158], [1.303, 0.91, z + 0.158], 0.041, 16), 0xcd2731)
  w.paint(pivot, w.metal, 0x44484c, rod([0, 0.36, 0], [0, top - 0.18, 0], 0.028, 14))
  for (const y of [0.425, top - 0.263]) {
    w.paint(pivot, w.metal, 0x767d82, rod([0, y, 0], [0.058, y, -0.535], 0.023, 10))
    w.paint(
      pivot,
      w.metal,
      0x48494a,
      rod([0.058, y - 0.048, -0.535], [0.058, y + 0.048, -0.535], 0.036, 12),
    )
  }
  const maxY = front ? 1.43 : 2.2
  const stair = w.node(name + 'Stairs')
  for (const dir of sides)
    w.paint(
      stair,
      w.trim,
      0x353942,
      box([0.83, (0.22 + maxY) / 2, z + 0.49 * dir], [0.85, maxY - 0.22, 0.026]),
    )
  for (let j = 0; j < 5; j++) {
    const h = 0.29 + j * 0.242
    w.paint(stair, w.trim, 0x48484b, box([1.095 - j * 0.186, h - 0.085, z], [0.192, 0.17, 0.956]))
    w.paint(stair, w.metal, silver, box([1.179 - j * 0.186, h, z], [0.045, 0.013, 0.94]))
    w.paint(stair, w.strip, 0xffe6bd, box([1.192 - j * 0.186, h - 0.044, z], [0.006, 0.014, 0.61]))
    for (let i = 0; i < 4; i++)
      w.paint(
        stair,
        w.trim,
        0x27272c,
        box([1.045 - j * 0.186 + i * 0.03, h + 0.002, z], [0.007, 0.003, 0.935]),
      )
  }
  w.paint(
    stair,
    w.metal,
    silver,
    pipe(
      [
        [1.098, 0.81, z - 0.396],
        [1.034, 1.16, z - 0.396],
        [0.372, 1.77, z - 0.396],
        [0.317, 2.02, z - 0.396],
        [0.317, 2.08, z - 0.483],
      ],
      0.019,
    ),
  )
}

// Лобовая поверхность с непрерывной короной, подворотом по углам и наклоном верха.
function endSurface(back, lo, hi) {
  const g = new T.PlaneGeometry(2.55, hi - lo, 32, 8)
  const p = g.attributes.position
  for (let j = 0; j < p.count; j++) {
    const u = p.getX(j) / 1.275,
      y = p.getY(j) + (hi + lo) / 2
    const inset = 0.088 * u * u + 0.276 * Math.pow(u, 10)
    const crown = Math.max(0, y - 3.32) ** 2
    const z = back
      ? 6.701 - inset - 0.95 * crown
      : -7.2 + inset + 0.037 * Math.max(0, y - 1.11) ** 2 + 0.73 * crown
    p.setXYZ(j, u * (1.275 - 0.056 * Math.max(0, y - 2.25) ** 2), y, z)
  }
  if (!back) g.scale(-1, 1, 1)
  g.computeVertexNormals()
  return g
}
export function coach(w) {
  const b = w.body
  const add = (g, c = grey, m = w.shell) => w.paint(b, m, c, g)
  const glass = w.node('Windscreen')
  for (const s of sides) {
    const at = (y, z, dy, dz, c = black, m = w.frame, x = 1.245, d = 0.052) =>
      add(box([s * x, y, z], [d, dy, dz]), c, m)
    const span = (lo, hi, bottom, top) => {
      if (hi <= lo) return
      const g = box([s * 1.249, (bottom + top) / 2, (lo + hi) / 2], [0.052, top - bottom, hi - lo])
      w.skin(b, g, s)
    }
    // Развёртка нижней юбки следует реальным дугам арок.
    const cuts =
      s > 0
        ? [
            [-6.72, -5.75],
            [0.29, 1.26],
          ]
        : []
    let start = -6.842
    const bays = [
      ...cuts.map((a) => [...a, true]),
      ...w.axles.map((z) => [z - 0.601, z + 0.601, false]),
    ].sort((a, b) => a[0] - b[0])
    for (const [lo, hi, gap] of bays) {
      if (s < 0 && start === -6.842) {
        span(start, -5.465, 0.183, 1.493)
        at(1.855, -6.153, 0.732, 1.377, 0xffffff, w.pane, 1.251, 0.015)
        start = -5.465
      }
      span(start, lo, 0.183, 2.22)
      if (!gap) {
        const shape = new T.Shape()
        shape.moveTo(-0.601, 0.183)
        shape.lineTo(-0.601, 0.51)
        shape.absarc(0, 0.51, 0.601, Math.PI, 0, true)
        shape.lineTo(0.601, 0.183)
        shape.lineTo(0.601, 2.22)
        shape.lineTo(-0.601, 2.22)
        const g = new T.ExtrudeGeometry(shape, {
          depth: 0.052,
          bevelEnabled: false,
          curveSegments: 18,
        }).rotateY(Math.PI / 2)
        const z = (hi + lo) / 2
        g.translate(s === 1 ? 1.223 : -1.275, 0, z)
        w.skin(b, g, s)
        add(
          new T.TorusGeometry(0.61, 0.014, 5, 32, Math.PI)
            .rotateY(Math.PI / 2)
            .translate(1.276 * s, 0.51, z),
          black,
          w.trim,
        )
        const well = new T.CylinderGeometry(0.612, 0.612, 0.58, 32, 1, true, 0, Math.PI).rotateZ(
          Math.PI / 2,
        )
        add(box([1.184 * s, 1.12, z], [0.072, 0.139, 1.175]), black, w.trim)
        add(rod([s * 0.499, 0.51, z], [s * 0.525, 0.51, z], 0.508, 32), black, w.trim)
        for (const d of sides)
          add(box([0.877 * s, 0.426, z + 0.578 * d], [0.645, 0.492, 0.039]), black, w.trim)
        add(well.translate(0.934 * s, 0.51, z), 0x212329, w.trim)
      }
      start = hi
    }
    span(start, 6.341, 0.183, 2.22)
    for (const [a, d] of s > 0
      ? [
          [-5.75, 0.29],
          [1.26, 6.32],
        ]
      : [[-6.8, 6.32]])
      at(1.42, (a + d) / 2, 0.014, d - a, black, w.frame, 1.276, 0.004)
    for (const z of [-5.169, -3.69, -2.16, -0.68, 1.417, 2.885, 4.356, 6.18])
      at(0.809, z, 1.215, 0.008, black, w.trim, 1.276, 0.004)
    for (const z of [-5.296, -3.02, -1.38, 1.49, 2.885, 4.64, 5.91]) {
      at(0.721, z, 0.097, 0.225, black, w.trim, 1.28, 0.018)
      at(0.72, z, 0.034, 0.122, 0xff9218, w.glass, 1.293, 0.015)
    }
    for (let i = 0; i < 5; i++) {
      const length = i === 2 ? 0.35 : 1.569
      at(1.21 - i * 0.102, 5.95 - length / 2, 0.095, length, 0x21242a, w.frame, 1.282, 0.018)
      at(1.23 - i * 0.102, 5.95 - length / 2, 0.012, length, 0x515763, w.shell, 1.293, 0.019)
    }
    for (const [l, h] of [
      [-5.743, -4.76],
      [-4.76, -2.37],
      [-2.37, 0.29],
      [0.29, 2.52],
      [2.52, 4.62],
      [4.62, 6.34],
    ]) {
      const start = s > 0 && l === 0.29 ? 1.26 : l
      at(
        2.859,
        (start + h) / 2,
        1.278,
        h - start,
        0xffffff,
        l < -4.8 ? w.pane : w.tint,
        1.248,
        0.012,
      )
      if (start !== l) at(2.858, start, 1.276, 0.025)
      at(2.85, l, 1.304, 0.028, 0x272932, w.shell)
      at(2.85, l, 1.276, 0.005, 0x898d94, w.shell, 1.273, 0.004)
    }
    if (s < 0) at(2.563, -6.299, 0.72, 1.163, 0xffffff, w.pane, 1.251, 0.015)
    at(3.21, -6.296, 0.594, 1.151)
    for (let j = 0; j < 7; j++)
      at(3.242, -6.512 + j * 0.061, 0.157, 0.027, 0x040608, w.trim, 1.277, 0.011)
    at(3.495, -0.25, 0.04, 13.18, black, w.frame, 1.226, 0.063)
    if (s < 0) at(2.223, 0.423, 0.031, 11.826)
    else {
      at(2.223, -2.61, 0.031, 5.78)
      at(2.223, 3.793, 0.031, 5.058)
      at(3.463, 0.775, 0.082, 0.975)
    }
    at(2.825, 6.218, 1.265, 0.279, grey, w.shell, 1.247, 0.05)
    // Серповидная алюминиевая стойка над передней осью.
    const blade = new T.Shape(
      [
        [-5.75, 1.995],
        [-5.76, 2.33],
        [-5.12, 3.54],
        [-4.789, 3.54],
        [-5.209, 2.798],
      ].map(([a, y]) => new T.Vector2(-a, y)),
    )
    add(new T.ShapeGeometry(blade).rotateY(Math.PI / 2).translate(s * 1.28, 0, 0), silver, w.metal)
    const roof = new T.CylinderGeometry(0.219, 0.219, 13.18, 12, 1, true, 0, Math.PI / 2)
      .rotateX(-Math.PI / 2)
      .rotateZ(s < 0 ? Math.PI / 2 : 0)
    add(roof.translate(1.034 * s, 3.469, -0.25))
    for (const z of [-6.839, 6.338])
      add(
        new T.CircleGeometry(0.22, 16, s > 0 ? 0 : Math.PI / 2, Math.PI / 2).translate(
          1.034 * s,
          3.469,
          z,
        ),
      )
    for (const z of [-6.735, 6.227]) {
      add(panel([s * 1.123, 3.512, z], [0.194, 0.263, 0.218], 0.089, 0.015), z < 0 ? black : grey)
    }
    at(3.531, -0.25, 0.088, 13.18, grey, w.shell, 1.159, 0.163)
    for (const z of [-6.83, 6.34]) {
      const edge = z < 0
      const g = new T.PlaneGeometry(0.53, 3.507, 1, 30)
      const p = g.attributes.position
      for (let i = 0; i < p.count; i++) {
        const y = p.getY(i) + 1.9365,
          t = p.getX(i) < 0 ? 0 : 1,
          c = Math.max(0, y - 3.32) ** 2
        const end = edge ? -6.836 + 0.037 * Math.max(0, y - 1.11) ** 2 + 0.73 * c : 6.337 - 0.95 * c
        p.setXYZ(
          i,
          s * (1.271 - 0.056 * Math.max(0, y - 2.25) ** 2),
          y,
          t ? end : z + (edge ? 1 : -1) * 0.194,
        )
      }
      g.computeVertexNormals()
      if (edge) {
        // Проём входа ограничен узкой передней стойкой.
        for (let i = 0; i < p.count; i += 2) p.setZ(i, Math.max(-6.721, p.getZ(i + 1) + 0.038))
        g.computeVertexNormals()
      }
      add(g, edge ? black : grey)
      add(
        pipe(
          Array.from({ length: 13 }, (_, i) => {
            const y = 1.3 + i * 0.193
            return [
              s * (1.272 - 0.056 * Math.max(0, y - 2.25) ** 2),
              y,
              edge
                ? -6.818 + 0.037 * (y - 1.11) ** 2 + 0.73 * Math.max(0, y - 3.32) ** 2
                : 6.339 - 0.95 * Math.max(0, y - 3.32) ** 2,
            ]
          }),
          0.031,
        ),
        edge ? black : grey,
      )
    }
  }
  for (const y of [0.39, 0.53, 0.694]) {
    add(box([-0.466, y, -0.18], [1.29, 0.105, 11.3]), 0x26292d, w.trim)
    for (const z of [-2.782, 3.486])
      add(box([0.655, y, z], [0.945, 0.106, 5.37 - (z > 0 ? 1 : 0)]), 0x26292d, w.trim)
  }
  add(box([0, 3.606, -0.25], [2.096, 0.163, 13.18]))
  add(panel([0, 3.762, 0.45], [1.67, 0.217, 4.897], 0.106, 0.013), 0xaaabae)
  for (let j = 0; j < 13; j++) add(box([0, 3.874, 1.23 + j * 0.096], [1.41, 0.016, 0.047]), black)
  for (const back of [false, true]) {
    const face = (lo, hi) => endSurface(back, lo, hi)
    w.skin(b, face(0.183, 0.584), 0, 0.751)
    if (back) add(face(0.584, 3.69), 0x31343b, w.frame)
    else {
      add(face(0.584, 0.93), grey)
      add(face(0.93, 1.372), black, w.frame)
      w.paint(glass, w.pane, 0xffffff, face(1.372, 3.399))
      add(face(3.399, 3.69), black, w.frame)
    }
    const cap = new T.PlaneGeometry(2.4, 0.51, 32, 6)
    const pos = cap.attributes.position
    for (let i = 0; i < pos.count; i++) {
      const u = pos.getX(i) / 1.2,
        t = pos.getY(i) / 0.51 + 0.5
      const z = back
        ? 6.571 - 0.088 * u * u - 0.276 * u ** 10
        : -6.854 + 0.088 * u * u + 0.276 * u ** 10
      pos.setXYZ(
        i,
        1.16 * u,
        3.69 + 0.043 * (1 - u * u) * Math.sin(t * Math.PI),
        z * (1 - t) + (back ? 6.19 : -6.392) * t,
      )
    }
    cap.computeVertexNormals()
    add(cap, back ? grey : black)
    add(
      panel([0, 3.585, back ? 6.314 : -6.611], [2.331, 0.164, 0.361], 0.073, 0.012),
      back ? grey : black,
    )
  }
  door(w, true, -6.235)
  door(w, false, 0.775)
}
