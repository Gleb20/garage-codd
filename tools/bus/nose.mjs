import { anthracite as film } from './finish.mjs'
import * as T from 'three'
import { sides } from '../moskvich/parts.mjs'

// Сечения от стойки до стойки. В плане нос описан полуэллипсом.
// По высоте середина стекла отступает быстрее стоек, особенно под крышей.
const { lerp, smoothstep } = T.MathUtils
const rise = (y) => Math.max(0, y - 1.24) ** 2
const wing = (y) => 1.275 - 0.012 * smoothstep(y, 1.3, 3.2) - 0.018 * Math.max(0, y - 1.75) ** 2
const edge = (y) =>
  -6.841 + 0.043 * rise(y) + 0.2 * Math.max(0, y - 2.95) ** 2 + 0.75 * Math.max(0, 0.52 - y) ** 2
const center = (y) =>
  -7.2 + 0.075 * rise(y) + 0.67 * Math.max(0, 0.54 - y) ** 2 + 0.05 * Math.max(0, y - 3) ** 2

export function noseDepth(x, y) {
  return lerp(edge(y), center(y), Math.sqrt(Math.max(0, 1 - (x / wing(y)) ** 2)))
}

function section(a, y) {
  return new T.Vector3(wing(y) * Math.sin(a), y, lerp(edge(y), center(y), Math.cos(a)))
}

// Высоты границ в одной продольной плоскости. Два тонких шва
// лежат на той же поверхности и не перекрывают прозрачное стекло.
function heights(a) {
  const u = Math.sin(a)
  const belt = 0.737 + 0.155 * u ** 4,
    joint = 1.336 + 0.014 * u ** 4
  const top = 3.46 - 0.11 * u ** 4 - 0.156 * u ** 14
  return [
    0.183 + 0.06 * u ** 8,
    0.574,
    belt - 0.008,
    belt + 0.008,
    0.968 + 0.109 * u ** 4 + 0.114 * u ** 18 + 0.112 * u ** 72,
    joint - 0.005,
    joint + 0.005,
    1.642 + 0.045 * u * u,
    top,
    top + 0.036,
  ]
}

function roof(a, t) {
  const y = heights(a).at(-1)
  const u = Math.sin(a),
    x = 1.253 * u
  const h = 3.469 + Math.sqrt(Math.max(0, 0.219 ** 2 - Math.max(0, Math.abs(x) - 1.034) ** 2))
  const p = section(a, y)
  const handle = section(a, y + 0.001)
    .sub(p)
    .normalize()
    .multiplyScalar(0.124)
  const q = new T.Vector3(x, h, -6.22)
  return p
    .clone()
    .multiplyScalar((1 - t) ** 3)
    .addScaledVector(p.add(handle), 3 * t * (1 - t) ** 2)
    .addScaledVector(new T.Vector3(x, h, -6.407), 3 * t * t * (1 - t))
    .addScaledVector(q, t ** 3)
}

// Общая касательная по обе стороны каждого шва, в том числе у крыши.
// Усреднение нормалей внутри каждой сетки оставляло излом в отражении.
function grid(rows, surface, bounds) {
  const g = new T.PlaneGeometry(1, 1, 48, rows)
  const { position, normal } = g.attributes
  const e = 0.0001
  for (let i = 0; i < position.count; i++) {
    const a = -Math.PI * position.getX(i)
    const t = lerp(...bounds(a), 0.5 + position.getY(i))
    const across = surface(a + e, t).sub(surface(a - e, t))
    const up = surface(a, t + e).sub(surface(a, t - e))
    position.setXYZ(i, ...surface(a, t))
    normal.setXYZ(i, ...up.cross(across).normalize())
    // В конце скругления крыша касается вертикальной стенки.
    if (across.lengthSq() < 1e-18) normal.setXYZ(i, Math.sign(a), 0, 0)
  }
  return g
}

export function nose(w, body, glass) {
  const black = 0x090d11
  const strip = (k, n) => grid(n, section, (a) => heights(a).slice(k, k + 2))
  w.skin(body, strip(0, 3), 0, 0.751)
  w.paint(body, w.satin, film, strip(1, 2))
  w.paint(body, w.frame, black, strip(2, 1))
  w.paint(body, w.satin, film, strip(3, 3))
  w.paint(body, w.gloss, black, strip(4, 3))
  w.paint(body, w.trim, 0x2d3034, strip(5, 1))
  w.paint(body, w.gloss, black, strip(6, 3))
  w.paint(glass, w.screen, 0xffffff, strip(7, 16))
  w.paint(body, w.gloss, black, strip(8, 1))
  w.paint(
    body,
    w.shell,
    film,
    grid(10, roof, () => [0, 1]),
  )
  for (const s of sides) {
    // От касательной на углу до проёма двери, выше проёма до крыши.
    const a = (s * Math.PI) / 2
    function pillar(n, point, far, x) {
      const g = new T.PlaneGeometry(1, 1, 1, n)
      const p = g.attributes.position
      for (let j = 0; j < p.count; j++) {
        const f = 0.5 + p.getY(j)
        const v = point(f)
        v.lerp(new T.Vector3(s * x, v.y, far), 0.5 + p.getX(j))
        p.setXYZ(j, ...v)
      }
      g.computeVertexNormals()
      return g
    }
    const sill = pillar(9, (f) => section(a, lerp(0.243, 0.892, f)), -6.715, 1.275)
    const p = sill.attributes.position
    for (let i = 1; i < p.count; i += 2) {
      const frac = (i - 1) / (p.count - 2)
      p.setY(i, lerp(0.892, 0.183, frac))
    }
    sill.computeVertexNormals()
    w.skin(body, sill, s)
    // Тёмная лента от наружного угла фары уходит в нижний клин окна.
    const inset = pillar(2, (f) => section(a, lerp(0.657, 0.886, f)), -6.715, 1.275)
    const v = inset.attributes.position
    for (let i = 0; i < v.count; i++) {
      v.setX(i, v.getX(i) + s * 0.002)
      if (i % 2) v.setY(i, lerp(0.804, 0.899, (v.getY(i) - 0.657) / 0.229))
    }
    inset.computeVertexNormals()
    w.paint(body, w.gloss, black, inset)
    const post = pillar(18, (f) => section(a, lerp(0.892, 2.911, f)), -6.715, 1.275)
    w.paint(body, w.satin, film, post)
    const end = heights(a).at(-1)
    w.paint(
      body,
      w.gloss,
      black,
      pillar(5, (f) => section(a, lerp(2.911, end, f)), -6.22, 1.26),
    )
    w.paint(
      body,
      w.shell,
      film,
      pillar(10, (f) => roof(a, f), -6.219, 1.26),
    )
  }
}
