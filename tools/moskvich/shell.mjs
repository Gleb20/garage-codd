import * as T from 'three'
import { V } from './parts.mjs'

// Контур острова с молнией на листе Zelenka. Срез в UV сохраняет
// и выпуклость крыла, и непрерывность печати при закрытой створке.
export const outline = [
  [608, 331],
  [611, 316],
  [622, 303],
  [638, 299],
  [789, 292],
  [807, 295],
  [821, 305],
  [828, 322],
  [829, 379],
  [823, 394],
  [810, 405],
  [794, 409],
  [747, 410],
  [636, 388],
  [619, 381],
  [609, 366],
]
const middle = (a, b, t) => ({
  p: a.p.clone().lerp(b.p, t),
  n: a.n.clone().lerp(b.n, t).normalize(),
  uv: a.uv.clone().lerp(b.uv, t),
})
function split(poly, distance) {
  const pos = [],
    neg = []
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i],
      b = poly[(i + 1) % poly.length],
      d = distance(a),
      e = distance(b)
    if (d >= 0) pos.push(a)
    if (d <= 0) neg.push(a)
    if (d * e < 0) {
      const v = middle(a, b, d / (d - e))
      pos.push(v)
      neg.push(v)
    }
  }
  return [pos, neg]
}
function wing(poly, save) {
  let face = poly
  for (const [i, [x, y]] of outline.entries()) {
    if (!face.length) break
    const [u, v] = outline[(i + 1) % outline.length]
    const [inside, outside] = split(
      face,
      ({ uv }) => (uv.y * 1024 - y) * (u - x) - (uv.x * 1024 - x) * (v - y),
    )
    save('Body', outside)
    face = inside
  }
  save('Charge', face)
}

// Делим рёбра крупных панелей, оставляя швы и граничные кромки на месте.
// Общая середина на смежных треугольниках повторяет касательные обоих концов.
function refine(tris) {
  const edges = new Map()
  const key = (p) =>
    p
      .toArray()
      .map((x) => Math.round(x * 1e5))
      .join(',')
  function edge(a, b) {
    const u = key(a.p),
      v = key(b.p)
    return u < v ? u + '|' + v : v + '|' + u
  }
  for (const tri of tris)
    for (let i = 0; i < 3; i++) {
      const a = tri[i],
        b = tri[(i + 1) % 3]
      if (a.p.distanceTo(b.p) < 0.116) continue
      const k = edge(a, b)
      if (!edges.has(k)) edges.set(k, [])
      const delta = b.p.clone().sub(a.p)
      const offset = a.n
        .clone()
        .multiplyScalar(-a.n.dot(delta))
        .addScaledVector(b.n, b.n.dot(delta))
        .multiplyScalar(0.125)
      edges.get(k).push(offset.clampLength(0, 0.0045))
    }
  const refined = []
  for (const tri of tris) {
    const m = tri.map((a, i) => {
      const b = tri[(i + 1) % 3],
        pair = edges.get(edge(a, b))
      if (pair?.length !== 2) return
      const v = middle(a, b, 0.5)
      if (pair[0].distanceTo(pair[1]) < 0.0005)
        v.p.addScaledVector(pair[0], 0.5).addScaledVector(pair[1], 0.5)
      return v
    })
    if (m.every(Boolean)) {
      refined.push([tri[0], m[0], m[2]], [tri[1], m[1], m[0]], [tri[2], m[2], m[1]], m)
    } else if (m.some(Boolean)) {
      const i = m.findIndex((v, i) => v && !m[(i + 2) % 3])
      const a = tri[i],
        b = tri[(i + 1) % 3],
        c = tri[(i + 2) % 3],
        d = m[i],
        e = m[(i + 1) % 3]
      refined.push([a, d, c])
      if (e) refined.push([b, e, d], [d, e, c])
      else refined.push([d, b, c])
    } else refined.push(tri)
  }
  return refined
}

// В исходнике часть однотонных кромок развёрнута в точку или отрезок.
// Проецируем в плоскости грани у прежнего образца цвета. Так у normal
// остаётся определённый базис даже на узких фасках.
function edgeUV([a, b, c]) {
  const u = b.uv.clone().sub(a.uv),
    v = c.uv.clone().sub(a.uv)
  if (Math.abs(u.cross(v)) > 1e-12) return
  const ab = b.p.clone().sub(a.p),
    ac = c.p.clone().sub(a.p)
  const scale = 0.5 / (1024 * Math.max(ab.length(), ac.length(), 1e-6))
  const origin = a.uv
    .clone()
    .add(b.uv)
    .add(c.uv)
    .multiplyScalar(1 / 3)
  const x = ab.length() * scale
  const y = ac.dot(ab.normalize()) * scale
  const h = ac.cross(ab).length() * scale
  return [origin, origin.clone().add(new T.Vector2(x, 0)), origin.clone().add(new T.Vector2(y, h))]
}

export function shell(w, geom, mat, id) {
  const { position, normal, uv } = geom.attributes
  const vertices = Array.from({ length: position.count }, (_, i) => ({
    p: new V().fromBufferAttribute(position, i),
    n: new V().fromBufferAttribute(normal, i),
    uv: uv ? new T.Vector2().fromBufferAttribute(uv, i) : new T.Vector2(),
  }))
  const batches = new Map()
  function save(name, poly) {
    if (poly.length < 3) return
    if (!batches.has(name)) batches.set(name, [])
    for (let j = 2; j < poly.length; j++) batches.get(name).push([poly[0], poly[j - 1], poly[j]])
  }
  const idx = geom.index.array
  for (let i = 0; i < idx.length; i += 3) {
    const tri = [vertices[idx[i]], vertices[idx[i + 1]], vertices[idx[i + 2]]]
    const { x, y, z } = tri.reduce((q, v) => q.add(v.p), new V()).multiplyScalar(1 / 3)
    const ax = Math.abs(x)
    // Удаляем остатки старых тормозов, полку и обод с подушкой. Колонка остаётся.
    if (id === 14 && ax > 0.7) continue
    if (id === 1 && z > 1.22 && y > 1.071 && y < 1.122 && ax < 0.68) continue
    if (
      id === 1 &&
      tri.every(
        ({ p }) =>
          p.distanceTo(w.center) < 0.19 && Math.abs(w.axis.dot(p.clone().sub(w.center))) < 0.0418,
      )
    )
      continue
    if (id === 2) continue
    if (
      id === 9 &&
      x < -0.76 &&
      z < -0.78 &&
      z > -1.36 &&
      tri.every(({ uv }) => uv.x > 0.55 && uv.x < 0.9 && uv.y > 0.24 && uv.y < 0.47)
    ) {
      wing(tri, save)
      continue
    }
    if (id === 17 && ax < 0.596 && y > 1) {
      save('Lift', tri)
      continue
    }
    if (y > 1.623) {
      save('Beam', tri)
      continue
    }
    if (id === 26 || (id === 27 && z < 0)) {
      save('Windows', tri)
      continue
    }
    if (
      id === 27 ||
      id === 25 ||
      id === 11 ||
      id === 13 ||
      (id === 12 && ax < 0.3 && z > 1.9) ||
      (id === 9 && z > 1.58 && y > 1.41) ||
      ([7, 16, 18].includes(id) && y > 1.47 && z > 1.7) ||
      (id === 7 && z > 1.96 && y > 1.15 && ax < 0.3)
    ) {
      save('Lift', tri)
      continue
    }
    if ([1, 4].includes(id) && z > 1.53 && ax < 0.53 && y > 1.112 && y < 1.465) {
      save('Lift', tri)
      continue
    }
    if (z > 1.87 && y > 0.657 && y < 1.21 && ax < 0.69) {
      const [right, rest] = split(tri, (v) => v.p.x - 0.595)
      const [left, door] = split(rest, (v) => -v.p.x - 0.595)
      save('Lift', door)
      save('Body', left)
      save('Body', right)
      continue
    }
    save('Body', tri)
  }
  for (const [name, tris] of batches) {
    const n = w[name],
      g = new T.BufferGeometry(),
      p = [],
      norm = [],
      tex = []
    const origin = new V(...n.getTranslation())
    for (const tri of id === 9 && name === 'Body' ? refine(tris) : tris) {
      const patch = id === 9 ? edgeUV(tri) : null
      for (const [i, v] of tri.entries()) {
        p.push(...v.p.clone().sub(origin).toArray())
        norm.push(...v.n.toArray())
        tex.push(...(patch?.[i] ?? v.uv).toArray())
        if (name === 'Charge') w.skin.push(v)
      }
    }
    for (const [k, a, size] of [
      ['position', p, 3],
      ['normal', norm, 3],
      ['uv', tex, 2],
    ])
      g.setAttribute(k, new T.Float32BufferAttribute(a, size))
    w.emit(n.getMesh(), g, mat)
  }
}
