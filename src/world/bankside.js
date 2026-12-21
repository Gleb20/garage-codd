import * as T from 'three'
import { batches } from './batches.js'
import { bankWidth, bankLimit, berth, bridge, promenade } from './river.ts'
import { ground } from './ring.ts'
import { masonry, stone, paving, iron, lawn, trim, gold } from './quay.js'

const { waterY, y: top } = bridge
const lower = waterY + berth.deck
const granite = 0xb6aca1,
  coping = 0xddd4c6,
  joint = 0x71665e,
  metal = 0x202c32
const start = berth.x - 5,
  end = berth.x + 5
const terrace = (x) => 2.96 * T.MathUtils.smoothstep(Math.min(x - 70, 166 - x), 0, 12)

// За кромкой воды оставляем четыре проступи и нижний проход.
// У устоя стена доходит до продольного шва моста.
function section(x, d) {
  if (x >= promenade.start) {
    const edge = bankWidth(x, d)
    const t = (x - promenade.start) / promenade.length
    const relief = T.MathUtils.smoothstep(Math.sin(3 * Math.PI * t) ** 2, 0, 0.64)
    const level = top - relief * (d < 0 ? 2.45 : 1.04)
    return { x, edge, wall: edge + 4.15, d, level }
  }
  const edge = bankWidth(x, d)
  const distance = Math.max(bridge.minX - x, x - bridge.maxX)
  // За разворотом катера верхняя линия постепенно выпрямляется.
  // В перспективе изгибы bankWidth перестают обрывать силуэт стены.
  const fade = T.MathUtils.smoothstep(Math.max(-160 - x, x - 176), 0, 74)
  const wall = T.MathUtils.lerp(edge + 3 + 1.15 * T.MathUtils.smoothstep(distance, 0, 9), 26, fade)
  const relief =
    T.MathUtils.smoothstep(distance, 0, 18) *
    T.MathUtils.smoothstep(Math.min(176 - x, x + 160), 0, 24)
  const level =
    top - (d < 0 ? 2.45 : 1.04 * T.MathUtils.smoothstep(Math.abs(x - 48), 8, 26)) * relief
  return { x, edge, wall, d, level }
}

function shore({ quad }, a, b, far) {
  const { d } = a
  function band(left, right, color, kind = 0, ...uv) {
    const v = (p, fn) => {
      const [z, y] = fn(p)
      return [p.x, y, d * z]
    }
    quad(v(a, left), v(b, left), v(b, right), v(a, right), color, kind, ...uv)
  }
  const edge = (z, y) => (p) => [p.edge + z, y]
  const wall = (z, y) => (p) => [p.wall + z, y]
  const upper = (z, y) => (p) => [p.wall + z, p.level + y]
  if (far) {
    band(edge(0, waterY - 0.52), edge(0, lower - 0.64), joint, stone)
    band(edge(0, lower - 0.64), edge(1.36, lower), coping, paving)
    band(edge(1.36, lower), wall(0, lower), granite, paving)
    band(wall(0, lower), upper(0.33, 0), granite, stone)
    if (Math.abs(a.x) < 264)
      band(upper(0.34, 0), upper(0.34, 1.08), metal, iron, a.x / 2.48, 0, (b.x - a.x) / 2.48, 1)
  } else {
    band(edge(0, waterY - 0.52), edge(0, lower - 0.64), joint, stone)
    for (let i = 0; i < 4; i++) {
      const y = lower - (4 - i) * 0.16,
        z = i * 0.34
      band(edge(z, y), edge(z + 0.34, y), coping, paving)
      band(edge(z + 0.34, y), edge(z + 0.34, y + 0.16), granite, stone)
    }
    band(edge(1.36, lower), wall(-0.12, lower), 0xc8bcb0, paving, 0, 2, 1, 1)
    band(wall(-0.12, lower), wall(-0.12, lower + 0.36), joint, stone)
    band(wall(-0.12, lower + 0.36), wall(0, lower + 0.42), coping)
    // Ось V хранит положение между цоколем и тенью верхнего пояса.
    band(wall(0, lower + 0.42), upper(0.33, -0.57), d > 0 ? 0xb6aba2 : 0xcac1b2, stone, 0, 2, 1, 1)
    band(upper(0.33, -0.57), upper(0.33, -0.38), joint)
    band(upper(0.33, -0.38), upper(0.08, -0.32), coping)
    band(upper(0.08, -0.32), upper(0.08, -0.08), granite)
    band(upper(0.08, -0.08), upper(0.18, 0), coping)
    band(upper(0.18, 0), upper(0.33, 0), coping)
    // Полотно с чугунными кольцами. Стыки секций сохраняют фазу на поворотах.
    band(upper(0.34, 0), upper(0.34, 1.08), metal, iron, a.x / 2.48, 0, (b.x - a.x) / 2.48, 1)
    band(upper(0.29, 1.08), upper(0.39, 1.08), 0x6a716c)
  }
  // Низкая ограда оставляет выходы к ступеням и к причалу.
  if (!far && d > 0 && Math.abs(a.x - berth.x) > 8 && Math.abs(((a.x + 240) % 24) - 12) > 3) {
    band(
      edge(1.48, lower),
      edge(1.48, lower + 0.86),
      0x445556,
      iron,
      a.x / 2,
      0,
      (b.x - a.x) / 2,
      1,
    )
  }
  if (!far && d < 0) {
    const lip = (p) => [29.55, top + terrace(p.x)]
    band(upper(0.33, 0), upper(2.36, 0), granite, paving)
    band(upper(2.36, 0), lip, 0x697642, lawn, a.x / 14, 0, (b.x - a.x) / 14, 1)
    band(lip, (p) => [bankLimit, top + terrace(p.x)], coping)
    band(
      (p) => [bankLimit, top + terrace(p.x)],
      () => [bankLimit, ground.y - 0.02],
      granite,
      stone,
    )
  } else {
    band(upper(0.33, 0), () => [bankLimit, top], 0xb0a99e, paving)
    band(
      () => [bankLimit, top],
      () => [bankLimit, ground.y - 0.02],
      joint,
    )
  }
}

// По краям сохранённого спуска пирса — два открытых гранитных марша.
// Средние 2,30 м принадлежат только существующей лестнице с поручнями.
function stairs({ quad, wall, box }) {
  const rise = (top - lower) / 36
  const sill = lower - 0.115
  wall(berth.x - 1.15, 16, berth.x + 1.15, 16, waterY - 0.4, sill, granite, stone)
  quad([46.85, sill, 16], [49.15, sill, 16], [49.15, sill, 17.02], [46.85, sill, 17.02], joint)
  for (const side of [-1, 1]) {
    const x = berth.x + 5 * side,
      inner = berth.x + 1.15 * side
    const strip = (z, y, Z, Y, c, kind) =>
      quad([inner, y, z], [x, y, z], [x, Y, Z], [inner, Y, Z], c, kind)
    strip(16, waterY - 0.5, 16, lower, granite, stone)
    strip(16, lower, 17.02, lower, coping, paving)
    wall(inner, 16, inner, 17.02, sill, lower, granite)
    for (let flight = 0; flight < 3; flight++) {
      const z = 17.02 + flight * 4.11,
        base = lower + flight * 12 * rise
      for (let i = 0; i < 12; i++) {
        const front = z + i * 0.27,
          y = base + i * rise
        strip(front, y, front, y + rise, granite, stone)
        strip(front, y + rise, front + 0.27, y + rise, coping, paving)
      }
      const y = base + 12 * rise
      strip(z + 3.24, y, flight === 2 ? bankLimit : z + 4.11, y, 0xcac1b7, paving)
      const rail = x - 0.16 * side
      quad(
        [rail, base, z],
        [rail, y, z + 3.24],
        [rail, y + 1, z + 3.24],
        [rail, base + 1, z],
        metal,
        iron,
        0,
        0,
        1.5,
        1,
      )
      wall(
        rail,
        z + 3.24,
        rail,
        flight === 2 ? bankLimit : z + 4.11,
        y,
        y + 1,
        metal,
        iron,
        0,
        0,
        flight === 2 ? 0.62 : 0.35,
        1,
      )
    }
    wall(x, 16, x, 20.47, waterY - 0.45, lower, granite, stone)
    wall(x, 20.47, x, bankLimit, lower, top, granite, stone)
    // Закрываем щёку со стороны нижней аллеи, до примыкания к стене.
    for (let i = 0; i < 12; i++)
      wall(
        x,
        17.02 + i * 0.27,
        x,
        17.02 + (i + 1) * 0.27,
        lower,
        lower + (i + 1) * rise,
        granite,
        stone,
      )
    wall(x, 20.26, x, 20.47, lower, lower + 12 * rise, granite, stone)
    box(x, 20.49, 0.4, 0.43, lower, top + 0.15, granite, stone)
    box(x, 20.49, 0.5, 0.5, top + 0.15, top + 0.26, coping, trim)
    box(x, 20.49, 0.21, 0.23, top + 0.26, top + 1.16, metal)
  }
}

// Литой цоколь, сужающийся ствол, головка с навершием.
// Сердцевины ламп используют существующие экземпляры и ореолы плиты.
function lantern({ quad }, batch, x, z, level) {
  function ring(y, r, Y, R, c) {
    function vertex(i, h, radius) {
      const a = (i * Math.PI) / 2
      return [x + Math.cos(a) * radius, h + level, z + Math.sin(a) * radius]
    }
    for (let i = 0; i < 4; i++)
      quad(vertex(i, y, r), vertex(i + 1, y, r), vertex(i + 1, Y, R), vertex(i, Y, R), c)
  }
  ring(-0.1, 0.26, 0.59, 0.185, metal)
  ring(0.59, 0.185, 0.75, 0.094, 0x56605b)
  ring(0.75, 0.094, 4.27, 0.063, metal)
  ring(4.27, 0.078, 4.48, 0.286, metal)
  ring(4.48, 0.286, 4.54, 0.286, 0x8b7348)
  batch.lamp(x, 4.84 + level, z, 0.37, 0.61, 0.37, 0xf5ebcf, Math.PI / 4)
  for (const sign of [-1, 1]) {
    const side = z + sign * 0.262
    quad(
      [x - 0.025, level + 4.54, side],
      [x + 0.025, level + 4.54, side],
      [x + 0.025, level + 5.14, side],
      [x - 0.025, level + 5.14, side],
      metal,
    )
  }
  ring(5.14, 0.36, 5.21, 0.36, metal)
  ring(5.21, 0.36, 5.45, 0.063, metal)
  ring(5.45, 0.065, 5.63, 0.022, 0x82734c)
}

export function bankside(parent, m, material, lamps) {
  const mesh = masonry(parent, material, 'Набережные')
  const batch = batches(parent, m, lamps)
  const extent = ground.size / 2
  for (const d of [-1, 1]) {
    const runs = [
      [-extent, bridge.minX],
      ...(d > 0
        ? [
            [bridge.maxX, start],
            [end, promenade.start],
          ]
        : [[bridge.maxX, promenade.start]]),
    ]
    for (const [from, to] of runs) {
      for (let x = from; x < to;) {
        const far = x < -160 || x >= 176
        const next = Math.min(to, x + (far ? 8 : x % 2 === 1 ? 1 : 2))
        shore(mesh, section(x, d), section(next, d), far)
        x = next
      }
    }
    for (let x = -150; x <= 174; x += 12) {
      if (x <= bridge.maxX && x >= bridge.minX) continue
      const { wall, level } = section(x, d)
      lantern(mesh, batch, x, d * (wall + 0.82), level)
      mesh.box(x, d * (wall + 0.34), 0.28, 0.32, level - 0.025, level + 1.13, 0x534846)
      mesh.box(x, d * (wall + 0.34), 0.34, 0.38, level + 1.13, level + 1.22, metal)
      // Небольшие светильники под карнизом и вертикальный шов у пилона.
      const y = level - 1.11
      mesh.box(x, d * (wall + 0.05), 0.76, 0.49, y - 0.12, y + 0.09, metal)
      mesh.wall(
        x - 0.3,
        d * (wall - 0.201),
        x + 0.3,
        d * (wall - 0.201),
        y - 0.086,
        y + 0.028,
        0xa7a694,
        gold,
      )
    }
    for (const x of [bridge.minX, bridge.maxX, -160, 176]) {
      const { wall, edge } = section(x, d)
      mesh.wall(x, d * (wall - 0.12), x, d * (wall + 0.34), lower, top, granite, stone)
      mesh.wall(x, d * edge, x, d * (edge + 1.36), waterY - 0.16, lower, granite, stone)
      mesh.box(x, d * (wall + 0.34), 0.22, 0.25, top, top + 1.13, metal)
    }
    // На дальних пролётах достаточно силуэта ствола и того же светового ядра.
    for (const direction of [-1, 1])
      for (let i = 1; i <= 5; i++) {
        const x = direction < 0 ? -150 - 12 * i : 174 + 12 * i
        if (x >= promenade.start) continue
        const z = d * (section(x, d).wall + 0.82)
        mesh.wall(x, z - 0.095, x, z + 0.095, top, 4.7, metal)
        mesh.wall(x - 0.095, z, x + 0.095, z, top, 4.7, metal)
        batch.lamp(x, 4.84, z, 0.37, 0.61, 0.37, 0xf5ebcf, Math.PI / 4)
      }
    const trees =
      d > 0
        ? [-131, -104, -84, -68, -53, 21, 31, 64, 78, 101, 125, 155]
        : [-141, -109, -93, -66, -49, 23, 39, 62, 81, 96, 100, 124, 129, 149, 164]
    for (const [i, x] of trees.entries()) {
      const hill = d < 0
      const z = hill ? 29.72 : section(x, d).wall + 3.5
      const h = hill ? 6 + (i % 3) : 7.25 + ((i * 5) % 4)
      for (const a of [0.31, 1.88])
        batch.face(
          m.trees[i % 2],
          x,
          h * 0.49 + (hill ? terrace(x) : section(x, d).level) - 0.14,
          d * z,
          h * 0.74,
          h,
          a + i * 0.42,
          i % 2 ? 0xbfc6a2 : 0xdbdda9,
        )
    }
  }
  stairs(mesh)
  mesh.finish()
  batch.end()
}

// Повторяем только жилую часть. Участок с настоящим спуском, пирсом,
// опорами и вырезом в стене под МКАД остаётся единственным.
export function riverWalk(parent, m, material, lamps) {
  const mesh = masonry(parent, material, 'Центральная набережная')
  const batch = batches(parent, m, lamps)
  const { start, length } = promenade
  for (const d of [-1, 1]) {
    for (let x = start; x < start + length; x += 4) {
      shore(mesh, section(x, d), section(x + 4, d), false)
    }
    for (let x = start + 6; x < start + length; x += 12) {
      const { wall, level } = section(x, d)
      lantern(mesh, batch, x, d * (wall + 0.82), level)
      mesh.box(x, d * (wall + 0.34), 0.28, 0.32, level - 0.025, level + 1.13, 0x534846)
      mesh.box(x, d * (wall + 0.05), 0.76, 0.49, level - 1.23, level - 1.02, metal)
      if ((x + d) % 5 === 0) continue
      const t = x + 4 + 1.5 * Math.sin(x)
      const h = 7.6 + 1.4 * Math.cos(x * d * 0.87)
      const levelY = d > 0 ? level : 0
      for (const a of [0.31, 1.88])
        batch.face(
          m.trees[Math.floor(x / 12) % 2],
          t,
          levelY + h * 0.49 - 0.1,
          d * (d < 0 ? 29.72 : wall + 3.9),
          h * 0.74,
          h,
          a + x * 0.23,
          0xc1cfa1,
        )
    }
  }
  mesh.finish()
  batch.end()
}
