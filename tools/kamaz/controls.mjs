import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js'
import * as T from 'three'

// Граничные вершины Black_Plastic исходного КамАЗа. На обшивке и
// на верхней полке под стеклом у общей кромки разные нормали.
export function closeDoorTrim(geom, fixed) {
  function lining([a, b], [c, d], [e, f, g, h, i]) {
    return [b, d, a, a, d, c, c, d, g, c, g, f, c, f, e, d, i, h, d, h, g]
  }
  function sill([a, b, c], [d, e, f, g], [h, i, j]) {
    // У трёх точек на месте задней стенки ниши теперь только верхняя грань.
    for (const k of [h, i, j]) geom.attributes.normal.setXYZ(k, 0, 1, 0)
    return [a, b, d, b, e, d, b, f, e, b, c, h, b, h, i, b, i, f, f, i, j, f, j, g]
  }
  // Ряды идут от ветрового стекла к задней стенке кабины.
  fixed.push(
    ...lining([9737, 9720], [9732, 9725], [9731, 9747, 9749, 9751, 9726]),
    ...sill([9697, 9688, 9687], [9704, 9686, 9685, 9684], [9665, 9664, 9663]),
    ...lining([10022, 10042], [10027, 10037], [10028, 10030, 10032, 10034, 10036]).reverse(),
    ...sill([9992, 9991, 9990], [9981, 9999, 10000, 10001], [9919, 9920, 9922]).reverse(),
  )
}

// Сечения в миллиметрах, против часовой стрелки со стороны конца.
// На границах цветов соседние детали разделяют одно кольцо без заглушек.
function skin(rows, start = false, end = false) {
  const count = rows[0].length
  const indices = []
  const last = (rows.length - 1) * count
  for (let i = 0; i < last; i += count) {
    for (let j = 0; j < count; j++) {
      const a = i + j,
        b = i + ((j + 1) % count)
      indices.push(a, b, a + count, b, b + count, a + count)
    }
  }
  for (let j = 1; j < count - 1; j++) {
    if (start) indices.push(0, j + 1, j)
    if (end) indices.push(last, last + j, last + j + 1)
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(rows.flat(2), 3))
  g.setIndex(indices)
  return toCreasedNormals(g, Math.PI / 3).scale(0.001, 0.001, 0.001)
}

function gearLever(add) {
  function ring(x, y, z, rx, rz, slope = 0, fold = 0) {
    return Array.from({ length: 10 }, (_, i) => {
      const a = (i * Math.PI) / 5
      const u = x + rx * Math.cos(a),
        v = z - rz * Math.sin(a)
      // Плоскость тоннеля поднимается на 143,55 мм за 235,76 мм.
      // У левой кромки учтён переход в боковую фаску.
      const bevel = Math.max(0, -336.4 - u)
      return [u, y + slope * (v - z - bevel * 1.65) + fold * Math.sin(3 * a), v]
    })
  }
  const foot = ring(-305, 1622, -2927, 42, 46, 0.609)
  add(
    skin(
      [ring(-305, 1606, -2927, 48, 55, 0.609), ring(-305, 1618, -2927, 48, 55, 0.609), foot],
      true,
    ),
    0x242931,
  )
  // Манжета и две смещённые складки сужаются к наклонному стержню.
  const neck = ring(-328, 1761, -2930, 23, 22)
  const pleat = ring(-315, 1672, -2927, 44, 40, 0.34, 9)
  const crease = ring(-326, 1697, -2925, 28, 29, 0.19, -4)
  const cuff = ring(-324, 1708, -2929, 37, 35, 0.14, 4)
  add(skin([foot, pleat, crease]), 0x232932)
  add(skin([crease, cuff]), 0x141920)
  add(skin([cuff, ring(-328, 1731, -2929, 23, 23, 0.09, -3), neck]), 0x20262d)
  const collar = ring(-329, 1767, -2930, 23, 22)
  add(skin([neck, collar]), 0x5b646c)
  const grip = ring(-336, 1852, -2932, 22, 22)
  add(
    skin([collar, ring(-330, 1771, -2930, 18, 18), ring(-334, 1830, -2931, 18, 18), grip]),
    0x292f36,
  )
  const cap = ring(-338, 1921, -2931, 18, 18)
  add(
    skin([
      grip,
      ring(-338, 1875, -2942, 34, 47),
      ring(-338, 1894, -2944, 36, 51),
      ring(-338, 1912, -2942, 31, 43),
      cap,
    ]),
    0x20262d,
  )
  add(skin([cap], false, true), 0x2a3036)
}

function doorPull(add, side) {
  // Скоба под поясом окна. Пара точек каждого сечения задаёт
  // внутренний и внешний контур изгиба, между опорами остаётся просвет.
  const outline = [
    [1, 0.62],
    [0.68, 1],
    [-0.68, 1],
    [-1, 0.62],
    [-1, -0.62],
    [-0.68, -1],
    [0.68, -1],
    [1, -0.62],
  ]
  const turn = [
    [-9, -84, -9, -138, 24],
    [28, -84, 38, -137, 24],
    [40, -79, 66, -132, 23],
    [46, -66, 78, -114, 21],
  ]
  const path = [
    ...turn,
    [51, 0, 85, 0, 17],
    ...turn
      .slice()
      .reverse()
      .map(([a, b, c, d, h]) => [a, -b, c, -d, h]),
  ]
  // Локальная ось X смотрит наружу, в левой двери разворачиваем рамку.
  const place = (g, offset, y, z, tint) =>
    add(g.rotateY(side < 0 ? Math.PI : 0).translate(-0.041 + side * offset, y, z), tint)
  const rows = path.map(([a, b, c, d, h]) =>
    outline.map(([u, v]) => {
      const t = (1 - u) / 2
      return [-a - (c - a) * t, v * h, b + (d - b) * t]
    }),
  )
  place(skin(rows, true, true), 0.953, 2.002, -2.91, 0x353c44)
  for (const s of [-1, 1]) {
    // Заглушки повторяют наклон лицевой плоскости скобы.
    const plug = (depth, r) =>
      Array.from({ length: 6 }, (_, i) => {
        const a = (i * Math.PI) / 3,
          z = s * 100 + Math.cos(a) * r
        return [-depth + (Math.abs(z) * 7) / 114, r * Math.sin(a), z]
      })
    place(skin([plug(83, 10), plug(86.5, 9)], true, true), 0.953, 2.002, -2.91, 0x15191e)
  }

  // Ниже скобы — отдельная рамка с утопленным дном и язычком замка.
  const lock = (g, tint) => place(g, 0.972, 1.91, -2.871, tint)
  const frame = (depth, w, h) =>
    outline.map(([u, v]) => [-depth, v * h, Math.sign(u) * (Math.abs(u) === 1 ? w : w - 8)])
  const inner = frame(22, 59, 23)
  lock(skin([frame(-8, 72, 32), frame(18, 72, 32), frame(22, 68, 29), inner], true), 0x282e36)
  lock(skin([inner, frame(7, 56, 20)], false, true), 0x0d1116)
  // Поперечные сечения короткой рукоятки идут от передней кромки к шарниру.
  const blade = (z, d, h) => [
    [-d - 4, -6 - h, z * side],
    [-d + 4, -6 - h, z * side],
    [-d + 4, -6 + h, z * side],
    [-d - 4, -6 + h, z * side],
  ]
  const latch = [blade(-49, 18, 5), blade(-16, 21, 6), blade(27, 17, 7), blade(47, 10, 13)]
  if (side < 0) latch.reverse()
  lock(skin(latch, true, true), 0x292e36)
  const stud = new T.ConeGeometry(0.005, 0.003, 8, 1, true).rotateZ(Math.PI / 2)
  lock(stud.translate(-0.008, 0.011, 0), 0x878e98)
}

export function cabinControls(add) {
  gearLever(add)
  for (const side of [-1, 1]) doorPull(add, side)
}
