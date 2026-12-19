import { nose } from './nose.mjs'
import { anthracite as grey } from './finish.mjs'
import * as T from 'three'
import { box, panel, pipe, rod, rotation, sides } from '../moskvich/parts.mjs'
const black = 0x141820,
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
    low = front ? 0.865 : 2.22
  const slab = box([1.254, (low + 0.185) / 2, z], [0.044, low - 0.185, 0.942]).toNonIndexed()
  w.skin(leaf, slab, 1)
  slab.translate(-1.221, 0, -z + 0.125)
  // На обратной стороне полотна обивка, уплотнение и тяга замка.
  mark(box([1.217, (low + 0.185) / 2, z], [0.026, low - 0.187, 0.924]), 0x363942, w.trim)
  mark(box([1.199, 0.37, z], [0.017, 0.237, 0.892]), 0x23252b, w.trim)
  for (const h of [0.31, 0.439, low - 0.086])
    mark(box([1.197, h, z], [0.019, 0.021, 0.9]), 0x61646d, w.trim)
  mark(box([1.201, 0.79, z + 0.239], [0.015, 0.113, 0.095]), 0x1f242a, w.frame)
  mark(rod([1.184, 0.79, z + 0.239], [1.206, 0.79, z + 0.239], 0.029, 12), 0xcd2731)
  if (front) {
    // Глянцевая диагональ и нижняя кромка окна движутся с дверью.
    mark(box([1.252, 1.882, z], [0.021, 2.035, 0.934]), 0xffffff, w.cab)
    for (const y of [2.068, 2.88]) mark(box([1.25, y, z], [0.056, 0.063, 0.95]))
    const skirt = new T.Shape(
      [
        [0.471, 0.803],
        [-0.471, 1.205],
        [-0.471, 1.285],
        [0.471, 0.888],
      ].map(([x, y]) => new T.Vector2(x, y)),
    )
    mark(new T.ShapeGeometry(skirt).rotateY(Math.PI / 2).translate(1.281, 0, z), 0x090d11, w.gloss)
    for (const dir of sides)
      mark(box([1.272, 1.89, z + dir * 0.426], [0.015, 2.04, 0.082]), 0x090d11, w.gloss)
    mark(box([1.208, 1.52, z], [0.029, 0.026, 0.87]))
  } else {
    mark(box([1.285, 0.658, z], [0.02, 0.108, 0.243]))
    mark(box([1.298, 0.658, z], [0.011, 0.036, 0.152]), 0xffa32d, w.glass)
    mark(box([1.278, 1.419, z], [0.004, 0.012, 0.932]))
    mark(box([1.248, 2.818, z], [0.018, 1.198, 0.927]), 0xffffff, w.tint)
    for (const y of [2.223, 3.396]) mark(box([1.25, y, z], [0.057, 0.039, 0.951]))
  }
  for (const sign of sides)
    mark(box([1.241, (top + 0.18) / 2, z + sign * 0.462], [0.064, top - 0.18, 0.032]))
  mark(panel([1.283, 0.935, z + 0.241], [0.264, 0.138, 0.021], 0.064, 0, 0, Math.PI / 2))
  mark(rod([1.291, 0.935, z + 0.233], [1.302, 0.935, z + 0.233], 0.044, 16), 0x202126)
  mark(box([1.298, 0.935, z + 0.168], [0.014, 0.09, 0.028]), 0xc92529)
  const foot = 0.314,
    cap = top - 0.119
  w.paint(pivot, w.metal, 0x44484c, rod([0, foot, 0], [0, cap, 0], 0.028, 14))
  for (const y of [0.425, top - 0.263]) {
    w.paint(pivot, w.metal, 0x767d82, rod([0, y, 0], [0.058, y, -0.535], 0.023, 10))
    w.paint(
      pivot,
      w.metal,
      0x48494a,
      rod([0.058, y - 0.048, -0.535], [0.058, y + 0.048, -0.535], 0.036, 12),
    )
  }
  // Подшипники вала и кронштейны закреплены в стойке, не вращаются.
  for (const y of [foot, cap]) {
    w.paint(w.body, w.trim, black, box([1.165, y, z + 0.468], [0.12, 0.134, 0.122]))
    w.paint(
      w.body,
      w.metal,
      0x75797c,
      rod([1.163, y - 0.031, z + 0.41], [1.163, y + 0.031, z + 0.41], 0.052, 14),
    )
  }
  const maxY = front ? 1.43 : 2.2
  const stair = w.node(name + 'Stairs')
  w.paint(stair, w.trim, black, box([0.691, 0.181, z], [1.015, 0.049, 0.971]))
  w.paint(stair, w.trim, 0x373b41, box([0.232, 0.814, z], [0.055, 1.302, 0.959]))
  w.paint(stair, w.metal, 0x858990, box([0.695, 0.53, z - 0.461], [0.881, 0.102, 0.049]))
  w.paint(
    stair,
    w.metal,
    silver,
    rod([1.098, 0.81, z - 0.396], [1.098, 0.81, z - 0.509], 0.023, 12),
  )
  w.paint(stair, w.trim, black, box([0.314, 1.78, z - 0.497], [0.092, 0.69, 0.067]))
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
    if (j)
      w.paint(stair, w.trim, 0x3e4148, box([1.18 - j * 0.186, h - 0.121, z], [0.018, 0.244, 0.946]))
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

function rearSurface(lo, hi) {
  const g = new T.PlaneGeometry(2.55, hi - lo, 32, 8)
  const p = g.attributes.position
  for (let j = 0; j < p.count; j++) {
    const u = p.getX(j) / 1.275,
      y = p.getY(j) + (hi + lo) / 2
    const inset = 0.088 * u * u + 0.276 * Math.pow(u, 10)
    const crown = Math.max(0, y - 3.32) ** 2
    const z = 6.701 - inset - 0.95 * crown
    p.setXYZ(j, u * (1.275 - 0.056 * Math.max(0, y - 2.25) ** 2), y, z)
  }
  g.computeVertexNormals()
  return g
}

// Нижняя кромка поднимается перед выносным блоком. Та же линия у
// щитов днища и юбки, полоса оклейки остаётся на общей высоте.
function rearSlope(g) {
  const p = g.attributes.position
  for (let j = 0; j < p.count; j++) {
    const y = p.getY(j),
      z = p.getZ(j)
    if (y < 0.58 && z > 5.28)
      p.setY(j, y + (0.226 * T.MathUtils.clamp((z - 5.28) / 1.06, 0, 1) * (0.58 - y)) / 0.397)
  }
  return g
}

export function coach(w) {
  const b = w.body
  const add = (g, c = grey, m = w.shell) => w.paint(b, m, c, rearSlope(g))
  const glass = w.node('Windscreen')
  for (const s of sides) {
    const at = (y, z, dy, dz, c = black, m = w.frame, x = 1.245, d = 0.052) =>
      add(box([s * x, y, z], [d, dy, dz]), c, m)
    const span = (lo, hi, bottom, top) => {
      if (hi <= lo) return
      const g = box([s * 1.249, (bottom + top) / 2, (lo + hi) / 2], [0.052, top - bottom, hi - lo])
      w.skin(b, rearSlope(g), s)
    }
    // Развёртка нижней юбки следует реальным дугам арок.
    const cuts =
      s > 0
        ? [
            [-6.72, -5.75],
            [0.29, 1.26],
          ]
        : []
    let start = s > 0 ? -6.72 : -5.465
    const bays = [
      ...cuts.map((a) => [...a, true]),
      ...w.axles.map((z) => [z - 0.601, z + 0.601, false]),
    ].sort((a, b) => a[0] - b[0])
    if (s < 0) {
      span(-6.716, -5.465, 0.183, 1.493)
      at(2.2, -6.09, 1.428, 1.26, 0xffffff, w.cab, 1.251, 0.015)
    }
    for (const [lo, hi, gap] of bays) {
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
        // Тёмная обечайка доходит до самой кромки юбки. Внутренний
        // щит закрывает проём со стороны рамы и не заходит в спарку.
        const liner = new T.CylinderGeometry(0.593, 0.593, 0.748, 36, 1, true, 0, Math.PI)
          .rotateZ(Math.PI / 2)
          .translate(s * 0.891, 0.51, z)
        add(liner, 0x191c23, w.trim)
        const shield = new T.Shape()
        shield.moveTo(-0.598, 0.19)
        shield.lineTo(-0.598, 0.51)
        shield.absarc(0, 0.51, 0.598, Math.PI, 0, true)
        shield.lineTo(0.598, 0.19)
        const cover = new T.ExtrudeGeometry(shield, {
          depth: 0.027,
          bevelEnabled: false,
          curveSegments: 18,
        })
        add(cover.rotateY(Math.PI / 2).translate(s * 0.505 - 0.0135, 0, z), 0x212329, w.trim)
        add(rod([s * 0.42, 0.51, z], [s * 1.03, 0.51, z], 0.111, 16), 0x353942, w.metal)
        for (const d of sides) {
          add(box([s * 0.894, 0.348, z + d * 0.582], [0.74, 0.349, 0.029]), black, w.trim)
          for (const y of [0.278, 0.452])
            add(box([s * 0.907, y, z + d * 0.564], [0.656, 0.019, 0.016]), 0x363a41, w.trim)
        }
        // Тонкая резиновая кромка закрывает торец листа вокруг шины.
        add(
          new T.TorusGeometry(0.599, 0.012, 6, 36, Math.PI)
            .rotateY(Math.PI / 2)
            .translate(s * 1.256, 0.51, z),
          black,
          w.trim,
        )
      }
      start = hi
    }
    span(start, 5.28, 0.183, 2.22)
    span(5.28, 6.341, 0.183, 2.22)
    for (const [a, d] of s > 0
      ? [
          [-5.75, 0.29],
          [1.26, 6.32],
        ]
      : [[-6.8, 6.32]])
      at(1.42, (a + d) / 2, 0.012, d - a, black, w.frame, 1.276, 0.004)
    for (const z of [-5.169, -3.69, -2.16, -0.68, 1.417, 2.885, 4.356, 6.18])
      at(0.809, z, 1.215, 0.008, black, w.trim, 1.276, 0.004)
    for (const z of [-5.296, -3.02, -1.38, 1.49, 2.885, 4.64, 5.91]) {
      at(0.721, z, 0.097, 0.225, black, w.trim, 1.28, 0.018)
      at(0.72, z, 0.034, 0.122, 0xff9218, w.glass, 1.293, 0.015)
    }
    for (const y of [0.46, 1.403]) {
      at(y, 5.955, 0.067, 0.083, 0x26272a, w.frame, 1.278, 0.012)
    }
    add(rod([s * 1.272, 0.986, 4.553], [s * 1.288, 0.986, 4.553], 0.091, 18), black, w.frame)
    add(rod([s * 1.287, 0.986, 4.553], [s * 1.29, 0.986, 4.553], 0.084, 18), grey, w.shell)
    // Откидная решётка в тёмной нише над задним свесом.
    const vent = new T.Shape()
    vent.moveTo(-5.96, 0.795)
    vent.lineTo(-5.96, 1.245)
    vent.lineTo(-4.84, 1.245)
    vent.lineTo(-4.704, 1.091)
    vent.lineTo(-4.824, 0.975)
    vent.lineTo(-5.793, 0.975)
    vent.lineTo(-5.793, 0.913)
    vent.lineTo(-4.846, 0.913)
    vent.lineTo(-4.714, 0.788)
    vent.lineTo(-4.839, 0.678)
    vent.lineTo(-5.765, 0.678)
    vent.closePath()
    add(new T.ShapeGeometry(vent).rotateY(Math.PI / 2).translate(s * 1.277, 0, 0), 0x0d1114, w.trim)
    for (const y of [0.735, 0.79, 0.845, 1.045, 1.102, 1.159, 1.216]) {
      at(y, 5.348, 0.016, 1.018, 0x353942, w.frame, 1.28, 0.006)
    }
    at(0.945, 5.334, 0.041, 0.88, 0x51bc33, w.satin, 1.279, 0.006)
    at(1.563, 5.881, 0.347, 0.134, 0x36393a, w.satin, 1.278, 0.005)
    at(1.58, 5.879, 0.287, 0.104, 0x222326, w.frame, 1.281, 0.006)
    for (const [l, h] of [
      [s < 0 ? -5.465 : -5.75, -4.76],
      [-4.76, -2.37],
      [-2.37, 0.29],
      [0.29, 2.52],
      [2.52, 4.62],
      [4.62, 6.34],
    ]) {
      const start = s > 0 && l === 0.29 ? 1.26 : l
      at(2.859, (start + h) / 2, 1.278, h - start, 0xffffff, w.tint, 1.248, 0.012)
      if (start !== l) at(2.858, start, 1.276, 0.025)
      at(2.85, l, 1.304, 0.014, 0x0d1114, w.gloss)
    }
    const backEdge = s < 0 ? -5.465 : -5.75
    at(3.18, (-6.22 + backEdge) / 2, 0.546, 6.22 + backEdge, 0x090d11, w.gloss, 1.245, 0.039)
    // Непрерывная рамка кабины закрывает торцы стекла и нижнюю грань козырька.
    at(2.91, (-6.715 + backEdge) / 2, 0.048, 6.715 + backEdge, 0x0b0e11, w.gloss, 1.248, 0.052)
    if (s < 0) {
      at(2.184, -5.482, 1.448, 0.073, 0x090d11, w.gloss, 1.254, 0.047)
      at(1.487, -6.091, 0.055, 1.246, 0x090d11, w.gloss, 1.256, 0.047)
    }
    if (s > 0)
      for (let j = 0; j < 7; j++)
        at(
          3.267,
          -6.458 + j * 0.062,
          0.167 - 0.0026 * (6 - j) ** 2,
          0.03,
          0x040608,
          w.trim,
          1.267,
          0.012,
        )
    at(3.47, 0.06, 0.049, 12.56, black, w.frame, 1.226, 0.075)
    if (s < 0) at(2.223, 0.437, 0.023, 11.804)
    else {
      at(2.223, -2.73, 0.031, 6.03)
      at(2.223, 3.793, 0.031, 5.058)
      at(3.463, 0.775, 0.082, 0.975)
    }
    at(2.825, 6.274, 1.265, 0.167, grey, w.satin, 1.247, 0.05)
    // Нижний клин поднимается от маски через вход к острию серебристой дуги.
    const tip = -5.53
    function sash(lo, hi, n, start, end, x, material, tint) {
      const g = new T.PlaneGeometry(1, 1, 1, n)
      const p = g.attributes.position
      for (let j = 0; j < p.count; j++) {
        const y = T.MathUtils.lerp(lo, hi, 0.5 + p.getY(j))
        p.setXYZ(j, s * x, y, T.MathUtils.lerp(start(y), end(y), 0.5 + p.getX(j)))
      }
      g.computeVertexNormals()
      add(g, tint, material)
    }
    const edgeLine = (y) => {
      const t = T.MathUtils.clamp((y - 1.38) / 2.09, 0, 1)
      return tip + 1.01 * (1 - (1 - t) ** 1.26)
    }
    const lower = s < 0 ? -6.718 : -5.75,
      base = s < 0 ? 0.803 : 1.205
    sash(
      base,
      1.38,
      4,
      () => lower,
      (y) => T.MathUtils.lerp(lower + 0.002, tip, (y - base) / (1.38 - base)),
      1.28,
      w.gloss,
      0x090d11,
    )
    sash(1.38, 1.493, 4, () => lower, edgeLine, 1.28, w.gloss, 0x090d11)
    sash(1.493, 2.226, 12, () => backEdge, edgeLine, 1.28, w.gloss, 0x090d11)
    sash(
      1.386,
      3.469,
      32,
      edgeLine,
      (y) => edgeLine(y) + 0.315 * ((y - 1.38) / 2.089) ** 0.82,
      1.284,
      w.metal,
      silver,
    )
    if (s < 0) at(2.011, -6.09, 0.042, 1.26, 0x101115, w.gloss, 1.267, 0.028)
    // Продолжение дуги на скруглении крыши.
    const lip = new T.PlaneGeometry(1, 1, 1, 12)
    const coords = lip.attributes.position
    for (let i = 0; i < coords.count; i++) {
      const a = (0.5 + coords.getY(i)) * 1.57
      coords.setXYZ(
        i,
        s * (1.034 + 0.221 * Math.cos(a) + 0.029 * Math.max(0, 1 - 6 * a)),
        3.469 + 0.221 * Math.sin(a),
        edgeLine(3.469) + 0.315 * (0.5 + coords.getX(i)) - 0.064 * Math.sin(a),
      )
    }
    lip.computeVertexNormals()
    add(lip, silver, w.metal)
    for (const y of [2.222, 3.469]) {
      const corner = new T.Shape()
      const direction = y > 3 ? -1 : 1
      corner.moveTo(-6.196, y)
      corner.lineTo(-5.864, y)
      corner.quadraticCurveTo(-6.196, y, -6.196, y + 0.352 * direction)
      add(
        new T.ShapeGeometry(corner, 12).rotateY(Math.PI / 2).translate(s * 1.275, 0, 0),
        grey,
        w.satin,
      )
    }
    const roof = new T.CylinderGeometry(0.219, 0.219, 12.56, 12, 1, true, 0, Math.PI / 2)
      .rotateX(-Math.PI / 2)
      .rotateZ(s < 0 ? Math.PI / 2 : 0)
    add(roof.translate(1.034 * s, 3.469, 0.06))
    add(
      new T.CircleGeometry(0.22, 16, s > 0 ? 0 : Math.PI / 2, Math.PI / 2).translate(
        1.034 * s,
        3.469,
        6.338,
      ),
    )
    add(panel([s * 1.123, 3.512, 6.227], [0.194, 0.263, 0.218], 0.089, 0.015))
    at(3.531, 0.06, 0.088, 12.56, grey, w.shell, 1.159, 0.163)
    const lipBack = new T.PlaneGeometry(1, 1, 1, 24)
    const ends = lipBack.attributes.position
    const tailEdge = (y) => 6.337 - 0.95 * Math.max(0, y - 3.32) ** 2
    for (let i = 0; i < ends.count; i++) {
      const y = 0.183 + 3.507 * (0.5 + ends.getY(i))
      ends.setXYZ(
        i,
        s * (1.271 - 0.056 * Math.max(0, y - 2.25) ** 2),
        y,
        ends.getX(i) < 0 ? 6.146 : tailEdge(y),
      )
    }
    lipBack.computeVertexNormals()
    add(lipBack)
    add(
      pipe(
        Array.from({ length: 13 }, (_, i) => {
          const y = 1.3 + i * 0.193
          return [s * (1.272 - 0.056 * Math.max(0, y - 2.25) ** 2), y, tailEdge(y) + 0.002]
        }),
        0.031,
      ),
    )
  }
  // Закрываем днище секциями между арками. Не пересекаем траекторию
  // колёс и лестницы сплошными продольными панелями.
  add(box([-0.14, 0.363, -0.78], [0.684, 0.283, 12.09]), 0x22262d, w.trim)
  for (const s of sides) {
    const panels =
      s > 0
        ? [
            [-5.74, -5.052],
            [-3.848, 0.282],
            [1.268, 1.548],
            [2.752, 3.018],
            [4.222, 5.28],
            [5.28, 6.34],
          ]
        : [
            [-6.835, -5.052],
            [-3.848, 1.548],
            [2.752, 3.018],
            [4.222, 5.28],
            [5.28, 6.34],
          ]
    for (const [a, b] of panels) {
      add(box([s * 0.719, 0.255, (a + b) / 2], [1.04, 0.123, b - a]), 0x1f222a, w.trim)
      for (const z of [a + 0.047, b - 0.047])
        add(box([s * 0.707, 0.233, z], [1.05, 0.085, 0.043]), 0x353840, w.metal)
    }
  }
  for (const z of [-6.845, 6.423])
    add(box([0, 0.239, z], [z < 0 ? 2.16 : 2.42, 0.09, 0.234]), 0x22242a, w.trim)
  add(box([0, 3.606, 0.06], [2.096, 0.163, 12.56]))
  add(panel([0, 3.762, 0.45], [1.67, 0.217, 4.897], 0.106, 0.013), 0xaaabae)
  for (let j = 0; j < 13; j++) add(box([0, 3.874, 1.23 + j * 0.096], [1.41, 0.016, 0.047]), black)
  nose(w, b, glass)
  w.skin(b, rearSurface(0.409, 0.584), 0, 0.91)
  add(rearSurface(0.584, 3.69), 0x11151a, w.gloss)
  const cap = new T.PlaneGeometry(2.4, 0.51, 32, 6)
  const pos = cap.attributes.position
  for (let i = 0; i < pos.count; i++) {
    const u = pos.getX(i) / 1.2,
      t = pos.getY(i) / 0.51 + 0.5
    const z = 6.571 - 0.088 * u * u - 0.276 * u ** 10
    pos.setXYZ(
      i,
      1.16 * u,
      3.69 + 0.043 * (1 - u * u) * Math.sin(t * Math.PI),
      z * (1 - t) + 6.19 * t,
    )
  }
  cap.computeVertexNormals()
  add(cap, grey)
  add(panel([0, 3.585, 6.314], [2.331, 0.164, 0.361], 0.073, 0.012), grey)
  door(w, true, -6.235)
  door(w, false, 0.775)
}
