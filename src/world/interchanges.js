import * as T from 'three'
import { batches } from './batches.js'

// Horizontal alignments in section coordinates. A section is 216 m along Z.
// The outer exits descend to grade beyond the urban foreground. No meshes
// or markings are moved independently when the section wraps.
const layouts = {
  stack: {
    spans: [
      [10.8, 9.15, (x) => -9.5 - 11.7 * Math.tanh((x - 5) / 41), '#537989'],
      [10.3, 17.05, (x) => -5 + 16 * Math.tanh((x + 17) / 38), '#497083'],
    ],
    loop: [-131, -2, 67],
  },
  paired: {
    spans: [-6.5, 6.5].map((d) => [
      10.1,
      9.35,
      (x) => d - 0.6 + 9.4 * Math.tanh((x + 2) / 48),
      '#738484',
    ]),
    feeders: true,
  },
  arch: {
    spans: [[13.4, 9.15, (x) => 1 + 16 * Math.tanh((x - 39) / 48), '#366586']],
    loop: [-123, -14, 59],
  },
}

function flyover(width, height, z) {
  const end = 88 + (height - 0.16) / 0.06
  const stations = [-44, 23]
  for (let sign of [-1, 1]) {
    for (let x = 0; x < end; x += x < 78 ? 4 : x < 129 ? 8 : 16) stations.push(x * sign)
    stations.push(sign * end)
  }
  return [...new Set(stations)]
    .sort((a, b) => a - b)
    .map((x) => {
      const d = Math.max(0, Math.abs(x) - 72)
      const drop = 0.06 * (d < 32 ? (d * d) / 64 : d - 16)
      return [x, z(x), width, height - drop]
    })
}

function connector(cx, cz, r) {
  const line = []
  // Tightest part of the 180° loop passes beneath the two through decks.
  // The arms climb away from the underpass at a gradual 5% grade.
  const y = (s) => 0.22 + 0.05 * (s < 32 ? (s * s) / 64 : s - 16)
  const half = (Math.PI * r) / 2
  for (let i = 11; i > 0; i--)
    line.push([cx - i * 13, cz - r, 7.45, Math.max(0.16, y(half) - i * 0.49)])
  for (let i = -20; i <= 20; i++) {
    const a = (i * Math.PI) / 40
    line.push([cx + r * Math.cos(a), cz + r * Math.sin(a), 7.45, y(Math.abs(a * r))])
  }
  for (let i = 1; i <= 11; i++)
    line.push([cx - i * 13, cz + r, 7.45, Math.max(0.16, y(half) - i * 0.49)])
  return line
}

// Local station, unit tangent and offset. All lateral details use the same
// frame as the asphalt, so the parapets follow the curve without open joints.
function frames(line) {
  let s = 0
  return line.map(([x, z, width, h], i) => {
    const a = line[Math.max(i - 1, 0)],
      b = line[Math.min(i + 1, line.length - 1)]
    s += Math.hypot(x - a[0], z - a[1])
    const dx = b[0] - a[0],
      dz = b[1] - a[1],
      l = Math.hypot(dx, dz)
    return { x, z, h, s, tx: dx / l, tz: dz / l, r: width * 0.5 }
  })
}
function point(p, side, y) {
  return [p.x - p.tz * side, p.h + y, p.z + p.tx * side]
}
function station(path, s) {
  let a = 0,
    b = path.length - 1
  while (b - a > 1) {
    const i = (a + b) >> 1
    if (path[i].s < s) a = i
    else b = i
  }
  const p = path[a],
    q = path[b],
    f = (s - p.s) / (q.s - p.s)
  const at = (k) => p[k] + (q[k] - p[k]) * f
  const tx = at('tx'),
    tz = at('tz'),
    d = Math.hypot(tx, tz)
  return { x: at('x'), z: at('z'), h: at('h'), r: p.r, s, tx: tx / d, tz: tz / d }
}

// One indexed draw for all continuous sections, including arch ribs, kerbs,
// lane paint, steel flanges and the faceted tops of the concrete piers.
function structure(parent, m) {
  const xyz = [],
    rgb = [],
    idx = []
  const palette = new Map()
  function vertex(v, color) {
    if (!palette.has(color)) palette.set(color, new T.Color(color).toArray())
    xyz.push(...v)
    rgb.push(...palette.get(color))
  }
  function strip(path, a, b, color) {
    let n = xyz.length / 3
    for (let i = 0; i < path.length; i++) {
      const p = path[i]
      vertex(a(p), color)
      vertex(b(p), color)
      if (i) idx.push(n - 2, n - 1, n, n, n - 1, n + 1)
      n += 2
    }
  }
  function ribbon(path, l, y, r, h, color) {
    strip(
      path,
      (p) => point(p, l, y),
      (p) => point(p, r, h),
      color,
    )
  }
  function finish() {
    const geo = new T.BufferGeometry()
    geo.setIndex(idx)
    geo.setAttribute('position', new T.Float32BufferAttribute(xyz, 3))
    geo.setAttribute('color', new T.Float32BufferAttribute(rgb, 3))
    geo.computeVertexNormals()
    geo.computeBoundingSphere()
    if (!m.flyovers) {
      const mat = m.solid.clone()
      mat.vertexColors = true
      mat.side = T.DoubleSide
      mat.onBeforeCompile = m.solid.onBeforeCompile
      mat.customProgramCacheKey = m.solid.customProgramCacheKey.bind(m.solid)
      m.flyovers = mat
    }
    const mesh = new T.Mesh(geo, m.flyovers)
    mesh.name = 'Путепровод'
    // Ground and vehicle shadows use the returned alignments. Rendering the
    // whole bridge again into the 12 m vehicle shadow map causes popping.
    parent.add(mesh)
  }
  return { ribbon, strip, finish }
}

const zinc = '#a3adb2',
  steel = '#727d81',
  concrete = '#a7a69f',
  lip = '#cacbc5',
  soffit = '#6b7173'
const pavement = '#4a4b4c',
  paint = '#e2e1d8',
  coal = '#363f44'
function placed(batch, p, u, y, w, h, d, c, rot = 0) {
  batch.box(...point(p, u, y), w, h, d, c, -Math.atan2(p.tz, p.tx), rot)
}

function deck(shape, batch, path, accent, ramp, openSide) {
  const { ribbon, strip } = shape
  const r = path[0].r,
    L = path.at(-1).s
  const depth = ramp ? 1.34 : 2.08
  ribbon(path, -r, 0, r, 0, pavement)
  // Wide centre box with cantilevered flanks and a darker return underneath.
  ribbon(path, r - 0.95, -depth, -r + 0.95, -depth, soffit)
  for (const d of [-1, 1]) {
    const edge = (x, y) => (p) => point(p, d * (r - x), y)
    function band(x, y, x1, y1, color) {
      strip(path, edge(x, y), edge(x1, y1), color)
    }
    band(0.95, -depth, 0.8, -depth + 0.11, coal)
    band(0.8, -depth + 0.11, 0.8, -depth + 0.24, accent)
    band(0.8, -depth + 0.24, 1.05, -0.56, accent)
    band(1.05, -0.56, 0, -0.43, soffit)
    band(0, -0.43, 0, -0.09, concrete)
    band(0, -0.09, 0, 0, lip)
    // Leave the outer barrier open where a collector meets this span.
    const stretches =
      d === openSide ? [path.filter((p) => p.x <= -180), path.filter((p) => p.x >= -122)] : [path]
    for (const run of stretches) {
      const curb = (x, y, x1, y1, color) => strip(run, edge(x, y), edge(x1, y1), color)
      curb(0, 0, 0.03, 0.35, '#9b9e9d')
      curb(0.03, 0.35, 0.37, 0.35, lip)
      curb(0.37, 0.35, 0.5, 0, concrete)
      curb(0.54, 0, 0.66, 0, '#383d40')
      curb(0.83, 0.013, 0.98, 0.013, paint)
      // Corrugated safety rail, cap rail and galvanised stanchions.
      curb(0.3, 0.48, 0.3, 0.71, steel)
      curb(0.3, 0.71, 0.22, 0.77, zinc)
      curb(0.15, 1.08, 0.15, 1.18, zinc)
      curb(0.15, 1.18, 0.25, 1.18, lip)
    }
    for (let s = 1.5; s < L; s += 3) {
      const p = station(path, s)
      if (d === openSide && p.x <= -122 && p.x >= -180) continue
      if (Math.abs(p.x) > 152 && Math.floor(s) % 2) continue
      placed(batch, p, d * (r - 0.19), 0.73, 0.086, 0.81, 0.11, steel)
      if (Math.abs(p.x) < 83 && (s - 1.5) % 15 === 0)
        placed(batch, p, d * (r - 0.1), 0.6, 0.14, 0.12, 0.08, d < 0 ? '#d57f3e' : '#f6e8cd')
    }
    if (!ramp) {
      // Long strip flanges and shadow seams between adjacent girders.
      for (const u of [0.31, 0.65]) {
        const a = d * (r - 0.95) * u
        ribbon(path, a - 0.1, -depth - 0.073, a + 0.1, -depth - 0.073, '#525e63')
        ribbon(path, a + 0.1, -depth - 0.073, a + 0.1, -depth, '#848b8d')
      }
    }
  }
  // 3.5 m lanes with independent 4 m dashes and solid shoulder lines.
  const lanes = ramp ? 1 : r > 6 ? 3 : 2
  for (let j = 1; j < lanes; j++) {
    const u = (j - lanes / 2) * 3.5
    for (let s = 3; s < L - 4; s += 12) {
      const dash = [station(path, s), station(path, s + 2), station(path, s + 4)]
      ribbon(dash, u - 0.077, 0.017, u + 0.077, 0.017, paint)
    }
  }
  const near = path.filter((p) => Math.abs(p.x) < 122)
  for (let s = near[0].s + 2; s < near.at(-1).s; s += ramp ? 8 : 5.5) {
    const p = station(path, s)
    if (p.h < depth + 0.8) continue
    placed(batch, p, 0, -depth - 0.073, 0.17, 0.14, 2 * r - 1.75, '#525f65')
    if (!ramp) {
      for (const d of [-1, 1]) {
        placed(batch, p, d * (r - 0.86), -depth * 0.55, 0.11, depth - 0.53, 0.51, '#55727c')
        placed(batch, p, d * (r - 0.47), -0.49, 0.11, 0.21, 1.04, '#747f83')
      }
    }
  }
  // The approaches end on graded retaining walls instead of unsupported
  // cut ends. Their ballast shoulders meet the surrounding grass at -0.17 m.
  for (const d of [-1, 1]) {
    const approach = path.filter((p) => (ramp ? p.h <= 3.35 : Math.abs(p.x) >= 151))
    const walls = ramp
      ? [approach]
      : [approach.filter((p) => p.x < 0), approach.filter((p) => p.x > 0)]
    for (const run of walls) {
      if (run.length < 2) continue
      strip(
        run,
        (p) => point(p, d * (r - 0.74), -0.28),
        (p) => point(p, d * (r - 0.7), -0.19 - p.h),
        '#878980',
      )
      strip(
        run,
        (p) => point(p, d * (r - 0.69), -0.21),
        (p) => point(p, d * (r - 0.74), -0.28),
        soffit,
      )
    }
  }
}

// Precast shafts with a flared widened head, steel shoes, joint cover and
// transverse bearing shelf. No pier stands on either carriageway.
function pier(shape, batch, p, ramp) {
  const depth = ramp ? 1.34 : 2.08
  const top = p.h - depth - 0.19
  if (top < 1.6) return
  const shaft = ramp ? 1.64 : 2.2
  const cap = 2 * p.r - 1.3,
    h = Math.min(1.65, top * 0.38)
  const base = top - h
  placed(batch, p, 0, -p.h + 0.17, 2.77, 0.67, shaft + 1.12, '#858983')
  placed(batch, p, 0, -p.h + base / 2, 1.76, base, shaft, concrete)
  placed(batch, p, 0, -p.h + base - 0.22, 1.8, 0.09, shaft + 0.028, '#858986')
  const rows = [
    [base - 0.04, shaft / 2],
    [base + 0.25 * h, shaft * 0.62],
    [top - 0.52, cap * 0.48],
    [top, cap * 0.5],
  ]
  const vertex = (row, u, v) => {
    const q = point(p, u * row[1], row[0] - p.h)
    return [q[0] + v * p.tx, q[1], q[2] + v * p.tz]
  }
  for (const d of [-1, 1]) {
    shape.strip(
      rows,
      (q) => vertex(q, -1, d * 0.89),
      (q) => vertex(q, 1, d * 0.89),
      concrete,
    )
    shape.strip(
      rows,
      (q) => vertex(q, d, -0.89),
      (q) => vertex(q, d, 0.89),
      '#999b95',
    )
    placed(batch, p, d * cap * 0.26, -depth - 0.096, 1.16, 0.19, 1.26, coal)
    placed(batch, p, d * cap * 0.26, -depth - 0.168, 1.39, 0.062, 1.53, '#646b6b')
    placed(batch, p, d * shaft * 0.32, -p.h + base * 0.49, 1.77, base * 0.89, 0.086, '#8e928f')
  }
  placed(batch, p, 0, -p.h + top - 0.28, 1.91, 0.54, cap, '#acaca4')
  placed(batch, p, 0, -p.h + top - 0.06, 1.96, 0.102, cap + 0.07, lip)
  placed(batch, p, 0, 0.018, 0.062, 0.032, 2 * p.r - 0.97, coal)
}

function lamp(batch, p, side) {
  const u = (p.r - 0.28) * side
  const [x, y, z] = point(p, u, 0)
  batch.pole(x, y + 3.73, z, 0.087, 7.44, 0.087, zinc)
  batch.pole(x, y + 0.9, z, 0.121, 1.8, 0.121, steel)
  placed(batch, p, u - side * 0.88, 7.34, 0.075, 0.079, 1.8, zinc)
  placed(batch, p, u - side * 1.72, 7.32, 0.37, 0.13, 0.93, coal)
  batch.lamp(
    ...point(p, u - side * 1.72, 7.234),
    0.29,
    0.051,
    0.77,
    '#fff6de',
    -Math.atan2(p.tz, p.tx),
  )
}

function arch(shape, batch, path) {
  const span = path.filter((p) => p.x >= -44 && p.x <= 23)
  const start = span[0].s,
    L = span.at(-1).s - start
  const curve = Array.from({ length: 33 }, (_, i) => station(path, start + (L * i) / 32))
  function lift(p) {
    const t = (p.s - start) / L
    return 49 * t * (1 - t)
  }
  for (const d of [-1, 1]) {
    function edge(w, y) {
      return (p) => point(p, d * (p.r - 0.37 + w), lift(p) + y)
    }
    shape.strip(curve, edge(-0.32, 0), edge(-0.32, 0.84), '#32597a')
    shape.strip(curve, edge(0.32, 0), edge(0.32, 0.84), '#346d91')
    shape.strip(curve, edge(-0.32, 0.84), edge(0.32, 0.84), '#5889a8')
    shape.strip(curve, edge(-0.32, 0), edge(0.32, 0), '#243f56')
    for (let i = 2; i < 32; i += 2) {
      const p = curve[i],
        h = lift(p)
      placed(batch, p, d * (p.r - 0.37), h * 0.5, 0.094, h, 0.091, steel)
      placed(batch, p, d * (p.r - 0.37), h - 0.23, 0.22, 0.52, 0.21, '#3f6984')
      placed(batch, p, d * (p.r - 0.37), 0.68, 0.22, 0.91, 0.21, '#3f6984')
    }
  }
  for (let i = 8; i <= 24; i += 4) {
    const p = curve[i]
    placed(batch, p, 0, lift(p) + 0.36, 0.41, 0.42, p.r * 2 - 0.55, '#3c627e')
  }
}

// Two direct connectors on the far carriageway. Start tangentially in
// the outside lane, climb on a curve and match the approach grade at the
// merge. The openings in both crash barriers are part of the alignment.
function feeder(shape, batch, side, span) {
  const [, height, axis] = span
  const road = []
  const end = axis(-184) + side * 2.15
  for (let i = 0; i <= 56; i++) {
    const t = i / 56,
      u = 1 - t
    const x = -34.15 * u * u * (1 + 2 * t) - 3 * 92 * t * t * u - 184 * t * t * t
    const z =
      side * (107 * u ** 3 + 147 * t * u * u + 3 * (side * end + 12) * t * t * u) + end * t ** 3
    const deck = height - 0.06 * Math.max(0, -x - 88)
    const blend = Math.min(1, Math.max(0, (i - 8) / 36))
    const y = 0.025 + deck * blend * blend * (3 - 2 * blend)
    road.push([x, z, 6.18, y])
  }
  const path = frames(road)
  shape.ribbon(path, -3.09, 0, 3.09, 0, pavement)
  for (const d of [-1, 1]) {
    const inner = d === side
    const run = path.slice(inner ? 14 : 3, inner ? 45 : 55)
    const at = (w, h) => (p) => point(p, w * d, h)
    shape.strip(run, at(2.26, 0.025), at(2.43, 0.025), paint)
    shape.strip(run, at(2.98, 0.02), at(2.98, 0.76), concrete)
    shape.strip(run, at(2.98, 0.76), at(2.77, 0.76), lip)
    shape.strip(run, at(2.8, 0.87), at(2.8, 1.02), zinc)
    shape.strip(run, at(3.07, 0), at(2.56, -1.13), steel)
    shape.strip(run, at(2.56, -1.13), at(2.48, -1.3), coal)
    for (const p of run) placed(batch, p, d * 2.84, 0.85, 0.1, 0.34, 0.094, steel)
    for (const p of run.filter((p, i) => !inner && i % 8 === 5 && p.x > -116)) lamp(batch, p, d)
  }
  shape.ribbon(path, -2.5, -1.29, 2.5, -1.29, soffit)
  for (const p of path.filter((p, i) => i % 6 === 0 && p.x > -135)) pier(shape, batch, p, true)
  return road.filter((p) => p[3] > 1.45)
}

/** Return one [x,z,width,asphalt height] polyline per continuous alignment. */
export function interchange(parent, m, { index, interchange: kind }) {
  const plan = layouts[kind]
  if (!plan) return []
  const group = new T.Group()
  group.name = 'Развязка ' + (index / 2 + 1)
  parent.add(group)
  const batch = batches(group, m),
    shape = structure(group, m)
  const lines = plan.spans.map(([w, h, z]) => flyover(w, h, z))
  if (plan.loop) lines.push(connector(...plan.loop))
  lines.forEach((line, i) => {
    const path = frames(line),
      ramp = i === plan.spans.length
    const accent = ramp ? '#797f80' : plan.spans[i][3]
    deck(shape, batch, path, accent, ramp, plan.feeders ? (i ? 1 : -1) : 0)
    if (ramp) {
      for (let s = 9; s < path.at(-1).s; s += 26) {
        const p = station(path, s)
        if (p.h > 3.1) pier(shape, batch, p, true)
        if (Math.abs(p.z) > 39 && p.x > -162) lamp(batch, p, -1)
      }
    } else {
      for (const x of [-144, -112, -84, -44, 23, 54, 86, 118, 144]) {
        const p = path.find((a) => a.x >= x)
        pier(shape, batch, p, false)
      }
      for (let x = -146; x <= 147; x += 27) {
        if (plan.feeders && x < -120) continue
        if (
          (kind === 'stack' && i === 0 && x > -52 && x < 18) ||
          (kind === 'arch' && x > -48 && x < 28)
        )
          continue
        const p = path.find((a) => a.x >= x)
        lamp(batch, p, kind === 'paired' && i === 1 ? 1 : -1)
      }
      if (kind === 'arch') arch(shape, batch, path)
    }
  })
  if (plan.feeders)
    for (const d of [-1, 1]) lines.push(feeder(shape, batch, d, plan.spans[d === 1 ? 1 : 0]))
  shape.finish()
  batch.end()
  return lines
}
