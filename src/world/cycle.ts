import { sectors } from './ring.ts'

export const cycleStation = sectors.find((p) => p.station)!.station!
const origin = cycleStation.cycle

// Периодический кубический B-сплайн в X,Z от площадки. Первые и
// последние узлы коллинеарны, поэтому остановка лежит на прямой.
const knots = [
  [0, 0],
  [0, -14],
  [0, -28],
  [14, -46],
  [13, -70],
  [31, -85],
  [56, -79],
  [76, -81],
  [91, -60],
  [85, -37],
  [60, -23],
  [55, 0],
  [72, 19],
  [83, 42],
  [65, 62],
  [44, 58],
  [27, 44],
  [4, 43],
  [0, 28],
  [0, 14],
]
function sample(t: number) {
  const i = Math.floor(t),
    u = t - i,
    v = 1 - u,
    n = knots.length
  const a = knots[(i + n - 1) % n],
    b = knots[i % n],
    c = knots[(i + 1) % n],
    d = knots[(i + 2) % n]
  const axis = (k: number) =>
    (v ** 3 * a[k] +
      (4 - 6 * u * u + 3 * u ** 3) * b[k] +
      (4 - 6 * v * v + 3 * v ** 3) * c[k] +
      u ** 3 * d[k]) /
    6
  const slope = (k: number) =>
    (v * v * (b[k] - a[k]) + (1 + 2 * u * v) * (c[k] - b[k]) + u * u * (d[k] - c[k])) / 2
  const dx = slope(0),
    dz = slope(1),
    len = Math.hypot(dx, dz)
  return { x: origin.x + axis(0), s: origin.s - axis(1), y: origin.y, dx: dx / len, dz: dz / len }
}
const steps = 256
function arcTable() {
  const table = new Float64Array(steps * knots.length + 1)
  let last = sample(0)
  for (let i = 1; i < table.length; i++) {
    const p = sample(i / steps)
    table[i] = table[i - 1] + Math.hypot(p.x - last.x, p.s - last.s)
    last = p
  }
  return table
}
const arc = arcTable()
export const cycleLength = arc[arc.length - 1]

// distance — пройденные метры по дуге. s — координата на МКАД,
// в обратной части парка она убывает. (dx,dz) — единичная касательная.
export function cyclePoint(distance: number) {
  const d = distance - cycleLength * Math.floor(distance / cycleLength)
  let lo = 0,
    hi = arc.length - 1
  while (hi - lo > 1) {
    const mid = (hi + lo) >> 1
    if (arc[mid] <= d) lo = mid
    else hi = mid
  }
  return sample((lo + (d - arc[lo]) / (arc[hi] - arc[lo])) / steps)
}
