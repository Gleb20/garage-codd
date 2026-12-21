import { block, halfBlock, portalPostX, sectors } from './ring.ts'
import { batches } from './batches.js'
import { edge } from './roadbed.js'
import { random } from './surfaces.js'

const steel = '#9ea9b1',
  dark = '#4f5c66',
  light = '#c5cbcd',
  white = '#e7e6dc'

function rail({ rail: box }, path, side = 1) {
  let run = 0
  for (let i = 1; i < path.length; i++) {
    const [x, z] = path[i - 1],
      [u, v] = path[i]
    const len = Math.hypot(u - x, v - z),
      yaw = Math.atan2(u - x, v - z)
    const a = (x + u) * 0.5,
      b = (z + v) * 0.5
    box(a, 0.53, b, 0.076, 0.31, len + 0.025, steel, yaw)
    for (const y of [0.44, 0.61]) box(a, y, b, 0.13, 0.055, len + 0.028, light, yaw)
    for (; run < len; run += 3.8) {
      const X = x + ((u - x) * run) / len,
        Z = z + ((v - z) * run) / len
      box(X, 0.35, Z, 0.112, 0.7, 0.113, dark, yaw)
      box(X, 0.61, Z, 0.154, 0.095, 0.105, white, yaw)
      if (i === 1 || i % 3 === 0)
        box(X, 0.61, Z + 0.058, 0.13, 0.08, 0.016, side > 0 ? '#cc3921' : '#fff5cd', yaw)
    }
    run -= len
  }
}

function lightPole({ pole, box, lamp }, x, z, h, double, direction = -1) {
  pole(x, h * 0.5, z, 0.115, h, 0.115, steel)
  pole(x, 0.88, z, 0.156, 1.76, 0.156, dark)
  box(x + 0.146, 0.68, z, 0.02, 0.4, 0.12, dark)
  for (const d of double ? [-1, 1] : [direction]) {
    pole(x + d * 1.04, h + 0.32, z, 0.046, 2.28, 0.046, steel, -d * 1.24)
    box(x + d * 2.35, h + 0.64, z, 0.94, 0.13, 0.41, dark)
    lamp(x + d * 2.35, h + 0.56, z, 0.79, 0.041, 0.37, white)
  }
}

function portal({ box, pole, face }, m, z, k, bridge) {
  for (const x of [-37.6, -17, portalPostX]) {
    box(x, 0.34, z, 0.57, 0.68, 1.83, '#999d98')
    for (const d of [-1, 1]) pole(x, 3.98, z + 0.56 * d, 0.128, 7.96, 0.128, steel)
    for (let y = 1; y < 8; y++) box(x, y, z, 0.12, 0.08, 1.21, steel)
  }
  for (const d of [-1, 1]) {
    const span = portalPostX + 37.6
    for (const y of [6.82, 7.95])
      box(portalPostX - span / 2, y, z + d * 0.56, span, 0.117, 0.106, steel)
    for (let i = 0; i < 34; i++)
      box(
        -37.6 + (span / 34) * (i + 0.5),
        7.38,
        z + d * 0.56,
        0.08,
        1.75,
        0.08,
        steel,
        0,
        i % 2 ? 0.85 : -0.85,
      )
  }
  for (const [x, sign, dir] of [
    [-31, 0, -1],
    [-22.4, k % 2 ? 3 : 1, -1],
    [-11.2, 0, 1],
    [-2.8, k % 2 ? 1 : 3, 1],
  ]) {
    box(x, 7.39, z + 0.66 * dir, 7.54, 2.38, 0.13, dark)
    face(m.signs[sign], x, 7.39, z + 0.74 * dir, 7.52, 2.36, dir === 1 ? 0 : Math.PI)
    for (let j = -3; j <= 3; j += 2) box(x + j, 7.39, z + 0.565 * dir, 0.054, 2.33, 0.08, light)
    for (const d of [-1, 1]) {
      box(x + d * 2.8, 5.99, z, 0.51, 0.28, 0.8, '#465057')
      if (bridge) {
        box(x + d * 2.8, 6.45, z, 0.089, 0.8, 0.089, steel)
        box(x + d * 2.8, 6.81, z, 0.11, 0.11, 1.17, light)
      }
    }
  }
}

export function mainline(parent, m, { index: k, interchange, bridge }) {
  const b = batches(parent, m),
    { box, face, pole } = b
  box(-17, bridge ? 0.385 : 0.39, 0, 0.57, bridge ? 0.79 : 0.78, block, '#938f87')
  box(-17, 0.8, 0, 0.42, 0.058, block, '#d0cdc3')
  rail(
    b,
    [
      [-16.59, -halfBlock],
      [-16.59, halfBlock],
    ],
    -1,
  )
  const reach = interchange === 'paired' ? 66 : halfBlock
  rail(
    b,
    [
      [-36.76, -reach],
      [-36.76, reach],
    ],
    -1,
  )
  for (let z = -90; z < halfBlock; z += 36) {
    if (interchange && Math.abs(z) < 29) continue
    lightPole(b, -17, z, 11.5, true)
  }
  if (bridge) {
    for (const x of [-36.76, -16.59, 3.71]) {
      box(x, 0.015, 0, 0.225, 0.052, bridge.span, '#686d68')
    }
    for (const x of [-38.16, portalPostX]) {
      box(x, 0.086, -6, 0.62, 0.19, 0.62, '#8e928c')
      box(x, 0.201, -6, 0.48, 0.065, 0.48, dark)
      for (const a of [-0.175, 0.175])
        for (const d of [-0.175, 0.175]) box(x + a, 0.254, d - 6, 0.048, 0.072, 0.048, light)
      lightPole(b, x, -6, 9.3, false, x < 0 ? 1 : -1)
    }
    for (const x of [-37.6, -17, portalPostX]) {
      box(x, 0.048, 3, 0.68, 0.11, 2.1, '#686d68')
      for (const z of [2.44, 3.56]) box(x, 0.715, z, 0.393, 0.09, 0.392, dark)
    }
  }
  // Signs across the through lanes stay outside the bridge envelopes.
  if (!interchange) portal(b, m, 3, k, bridge)
  else {
    // Distance markers on the median. No exit signs on uninterrupted verges.
    pole(-17, 1.75, 41, 0.064, 2.1, 0.064, steel)
    for (const d of [-1, 1])
      face(m.km[k / 2], -17, 2.6, 41 + 0.08 * d, 0.94, 0.68, d === 1 ? 0 : Math.PI)
  }
  b.end()
}

function trees(b, m, r, x, z, h) {
  const leaf = m.trees[Math.floor(r() * m.trees.length)]
  for (const a of [0, 1.57]) b.face(leaf, x, h * 0.49, z, h * 0.93, h, a + r() * 0.4)
}

// This part is centred half a block beyond the crossing. It can be a
// wooded verge or a complete service junction with two one-way connectors.
export function roadside(parent, m, k, exit) {
  const b = batches(parent, m),
    { box, face, pole } = b,
    r = random(512 + k)
  if (!exit) {
    rail(b, [
      [3.71, -halfBlock],
      [3.71, halfBlock],
    ])
    for (let z = -66; z <= 66; z += 44) lightPole(b, 4.72, z, 10.6, false)
    for (let i = 0; i < 50; i++) {
      const z = 150 * (r() - 0.5),
        h = 7 + r() * 12
      trees(b, m, r, 11 + r() * 32, z, h)
      trees(b, m, r, 7 + r() * 4, z, 2 + r() * 4)
    }
    for (let i = 0; i < 21; i++) trees(b, m, r, 46 + r() * 29, (r() - 0.5) * 140, 10 + r() * 11)
  } else {
    // The painted gore leads to a crash cushion with directional chevrons.
    rail(b, [
      [3.71, -62],
      [3.71, 62],
    ])
    for (const side of [-1, 1]) {
      const flank = (from, to, offset) =>
        Array.from({ length: Math.abs(to - from) + 1 }, (_, i) => {
          const [x, z] = edge(from + Math.sign(to - from) * i, offset)
          return [x, z * side]
        })
      rail(b, [[3.71, halfBlock * side], [3.71, 91 * side], ...flank(88, 26, 3.16)])
      rail(b, flank(63, 26, -3.16), -1)
      box(4.44, 0.43, side * 62.23, 1.39, 0.86, 2.98, '#ebaa19')
      for (let j = 0; j < 3; j++) box(4.44, 0.4, side * (61.03 + j), 1.42, 0.71, 0.24, dark)
      for (const x of [4.1, 4.78])
        box(x, 0.45, side * 63.74, 0.19, 0.81, 0.03, '#25282b', 0, (x - 4.44) * 0.88)
      for (const x of [4.2, 4.68]) pole(x, 1.38, side * 62, 0.047, 1.64, 0.047, steel)
      face(m.nose, 4.44, 2.04, side * 62 + 0.06, 0.93, 1.62)
      box(4.44, 2.04, side * 62, 0.94, 1.63, 0.081, steel)
      for (let j = 0; j < 3; j++) {
        const [x, z] = edge(33 + j * 13, 4.16)
        lightPole(b, x, z * side, 7.3, false)
      }
      for (const t of [29, 33, 37, 41]) {
        const [x, z] = edge(t, -3.67)
        pole(x, 1, z * side, 0.044, 2.01, 0.044, steel)
        face(
          side === 1 ? m.bend : m.reverse,
          x,
          1.59,
          z * side + 0.06,
          1.27,
          0.64,
          side === 1 ? -0.26 : 0.35,
        )
      }
      for (let i = 0; i < 14; i++) {
        const z = side * (27 + r() * 39)
        trees(b, m, r, 57 + (sectors[k].station ? 6 : 16) * r(), z, 8 + r() * 10)
      }
    }
    // A cantilever on the approach and a confirmation sign after the fork.
    for (const d of [-1, 1]) pole(9.24, 3.55, 73 + 0.31 * d, 0.117, 7.1, 0.117, steel)
    for (const y of [5.91, 7.13]) box(5.65, y, 73, 7.48, 0.21, 0.65, steel)
    box(5.49, 6.54, 73.41, 6.94, 2.2, 0.15, dark)
    face(m.signs[2], 5.49, 6.54, 73.5, 6.9, 2.17)
    for (let i = 0; i < 55; i++) {
      const x = 8 + r() * 20,
        z = (r() - 0.5) * (101 - x * 1.35)
      trees(b, m, r, x, z, x < 11 ? 4 + r() * 4 : 9 + r() * 8)
    }
    pole(38, 1.55, -31, 0.054, 3.1, 0.054, steel)
    face(m.signs[0], 38, 2.72, -30.94, 3.5, 1.1)
  }
  b.end()
}
