import { seats } from './seats.mjs'
import { floorPanels, section } from './body.mjs'
import { box, rod, pipe, panel, sides } from '../moskvich/parts.mjs'
import { LatheGeometry, Vector2, TorusGeometry } from 'three'

const steel = 0x9ca6ab,
  black = 0x242b31,
  red = 0xc62d21,
  yellow = 0xf5ab16,
  cream = 0xe6e5dd
export function tools(w) {
  // Белая внутренняя облицовка и потолочные светильники с собственным свечением.
  const lining = w.surface('Insulated walls', 0.7, 0, 0x64625d)
  const dark = w.surface('Rubber mat', 0.81, 0, 0x171b23)
  const light = w.surface('Work lights', 0.24, 0.05, 0xfff4da)
  const part = (n, c, g, m = c === steel ? w.metal : c === cream ? lining : dark) =>
    w.paint(n, m, c, g)
  const block = (n, c, p, d, ...r) => part(n, c, box(p, d, ...r))
  const bar = (n, c, p, q, r, k = 10, b = r) => part(n, c, rod(p, q, r, k, b))
  const room = w.node('Interior')
  // Порог, пол с нишей ступеней и два отделения.
  for (const [x, z, width, length] of floorPanels)
    block(room, steel, [x, 1.235, z], [width, 0.075, length])
  for (let i = 0; i < 3; i++) {
    const x = 1.071 - i * 0.186,
      y = 0.713 + i * 0.188
    block(room, steel, [x, y, -0.72], [0.192, 0.04, 0.814])
    block(room, steel, [x - 0.09, y + 0.09, -0.72], [0.026, 0.184, 0.814])
    for (let j = 0; j < 4; j++)
      block(room, black, [x + 0.029 * j - 0.035, y + 0.021, -0.72], [0.008, 0.005, 0.766])
  }
  for (const z of [-1.12, -0.327]) block(room, black, [0.855, 0.916, z], [0.578, 0.608, 0.023])
  for (const z of [-1.259, 0.934]) {
    // Скосы перегородок повторяют нижнюю грань крыши, под обивкой потолка.
    part(
      room,
      cream,
      section(
        [
          [-1.167, 1.2725],
          [-1.167, 3.245],
          [-1.045, 3.367],
          [1.045, 3.367],
          [1.167, 3.245],
          [1.167, 1.2725],
        ],
        z - 0.023,
        0.046,
      ),
    )
    block(room, steel, [0.498, 2.14, z + 0.028], [0.716, 1.729, 0.017])
    block(room, cream, [0.498, 2.14, z + 0.042], [0.669, 1.672, 0.018])
    block(room, black, [0.71, 2.142, z + 0.066], [0.143, 0.031, 0.032])
  }
  for (const x of [-1.209, 1.125]) {
    for (const [a, b, c, d] of x < 0
      ? [
          [-1.224, -0.74, 1.27, 3.234],
          [-0.034, 1.035, 1.27, 3.234],
          [1.035, 2.63, 1.4335, 3.234],
          [2.63, 2.68, 1.27, 3.234],
          [-0.74, -0.034, 1.27, 2.29],
          [-0.74, -0.034, 2.722, 3.234],
          [2.68, 3.59, 2.123, 3.234],
        ]
      : [
          [-0.297, 1.035, 1.27, 3.234],
          [1.035, 1.523, 1.4335, 3.234],
          [1.523, 3.59, 2.153, 3.234],
        ]) {
      block(room, cream, [x, (c + d) / 2, (a + b) / 2], [0.016, d - c, b - a])
    }
    for (const z of [-0.978, 0.885, 2.098, 3.538])
      block(room, steel, [x - 0.021 * Math.sign(x), 2.735, z], [0.034, 0.996, 0.028])
  }
  for (const z of [-0.72, 0.472, 1.665, 2.949]) {
    block(room, steel, [-0.04, 3.356, z], [2.07, 0.031, 0.046])
    part(room, cream, box([0.181, 3.318, z], [0.324, 0.03, 0.127]), light)
  }
  block(room, cream, [-0.035, 3.491, -0.388], [0.729, 0.108, 0.882])
  block(room, steel, [-0.035, 3.554, -0.388], [0.638, 0.03, 0.782])
  for (let i = 0; i < 10; i++)
    block(room, black, [-0.035, 3.571, -0.73 + 0.04 * i], [0.517, 0.009, 0.017])
  // Салон поста, 4 кресла попарно напротив друг друга.
  const desk = w.node('Desk')
  seats(w, desk)
  // Светлая рама вокруг бокового окна, нижняя направляющая и ручки.
  for (const z of [-0.746, -0.028]) block(room, 0xcac5b9, [-1.179, 2.505, z], [0.065, 0.514, 0.046])
  for (const y of [2.274, 2.737]) block(room, 0xcac5b9, [-1.179, y, -0.387], [0.065, 0.051, 0.672])
  block(room, steel, [-1.158, 2.318, -0.387], [0.046, 0.012, 0.661])
  for (const z of [-0.614, -0.16]) block(room, black, [-1.135, 2.321, z], [0.023, 0.022, 0.052])
  // Потолочные накладки вдоль скосов, скрывают зелёную изнанку листа.
  for (const s of sides) {
    block(
      room,
      cream,
      [-0.04 + s * 1.092, 3.307, 1.174],
      [0.249, 0.013, 4.817],
      0,
      0,
      (-s * Math.PI) / 4,
    )
    for (const z of [-1.226, 0.902])
      block(room, steel, [-0.04 + s * 1.155, 2.254, z], [0.054, 1.958, 0.038])
    for (const z of [-0.72, 0.472, 1.665, 2.949])
      block(
        room,
        steel,
        [-0.04 + s * 1.084, 3.288, z],
        [0.216, 0.026, 0.046],
        0,
        0,
        (-s * Math.PI) / 4,
      )
  }
  part(
    desk,
    cream,
    panel([-0.618, 1.956, -0.254], [1.054, 0.592, 0.052], 0.046, 0.009, Math.PI / 2),
  )
  bar(desk, steel, [-0.178, 1.27, -0.254], [-0.178, 1.942, -0.254], 0.033)
  bar(desk, black, [-1.04, 1.967, -0.27], [-1.04, 2.173, -0.27], 0.022)
  block(desk, black, [-1.04, 2.16, -0.275], [0.034, 0.235, 0.355])
  block(desk, black, [-0.804, 1.998, -0.267], [0.142, 0.022, 0.357])
  w.details.face(
    desk,
    [268, 177, 236, 92],
    [-0.804, 2.01, -0.267],
    [0.345, 0.13],
    -Math.PI / 2,
    Math.PI / 2,
  )
  block(desk, 0x888781, [-1.181, 2.107, -0.278], [0.041, 0.152, 0.489])
  block(desk, black, [-1.111, 2.109, -0.278], [0.109, 0.061, 0.113])
  for (const z of [-0.062, -0.494]) {
    block(desk, cream, [-1.149, 2.096, z], [0.032, 0.073, 0.064])
    block(desk, black, [-1.125, 2.093, z], [0.028, 0.04, 0.038])
    part(
      desk,
      black,
      pipe(
        [
          [-1.11, 2.093, z],
          [-1.087, 2.012, z],
          [-1.07, 1.99, -0.267],
          [-1.061, 2.103, -0.279],
        ],
        0.0045,
        5,
      ),
    )
  }
  for (const z of [-0.492, -0.016])
    bar(desk, steel, [-0.251, 1.981, z], [-0.251, 1.985, z], 0.007, 8)
  block(room, cream, [0.925, 2.146, 0.681], [0.382, 1.735, 0.41])
  block(room, black, [0.834, 2.223, 0.466], [0.032, 0.164, 0.035])
  // Накладки и контактные полосы, поручни и плинтус.
  for (const x of [-1.184, 1.102]) {
    block(room, steel, [x, 3.153, 1.662], [0.027, 0.049, 3.862])
    for (const [a, b, y] of [
      [-0.269, 1.035, 1.32],
      [1.035, 2.63, 1.458],
      [2.63, 3.593, 1.32],
    ])
      block(room, steel, [x, y, (a + b) / 2], [0.027, 0.049, b - a])
  }
  for (const z of [1.017, 3.554]) {
    block(room, steel, [-0.04, 3.19, z], [2.322, 0.043, 0.037])
    for (const x of [-1.174, 1.095]) block(room, steel, [x, 2.239, z], [0.036, 1.928, 0.022])
  }
  part(desk, black, panel([-0.716, 1.999, -0.032], [0.074, 0.047, 0.034], 0.02, 0.007, Math.PI / 2))
  part(
    desk,
    black,
    pipe(
      [
        [-0.705, 2, -0.032],
        [-0.929, 2.005, -0.047],
        [-1.054, 2.004, -0.16],
        [-1.057, 2.115, -0.19],
      ],
      0.005,
    ),
  )
  // Щиток управления и петли видны со стороны грузового отсека.
  block(room, 0xe1dfd7, [-0.109, 2.595, 1.012], [0.336, 0.45, 0.11])
  block(room, black, [-0.109, 2.657, 1.076], [0.139, 0.15, 0.02])
  block(room, 0x507689, [-0.109, 2.685, 1.087], [0.104, 0.057, 0.006])
  for (const y of [1.522, 2.783]) block(room, steel, [0.144, y, 1.002], [0.123, 0.059, 0.028])
  for (const x of [-0.21, -0.104, -0.013])
    bar(room, black, [x, 2.387, 1.022], [x, 2.306, 1.022], 0.016, 6)
  // Полки, барабаны кабеля и ящик для инструмента по левой стене.
  const kit = w.node('Rack')
  for (const x of [-1.117, -0.568])
    for (const z of [1.053, 2.531]) {
      const base = x < -0.75 ? 1.4335 : 1.275
      block(kit, steel, [x, (base + 2.612) / 2, z], [0.036, 2.612 - base, 0.036])
    }
  for (const y of [1.594, 2.052, 2.522]) {
    block(kit, steel, [-0.844, y, 1.787], [0.617, 0.033, 1.577])
    block(kit, black, [-0.844, y + 0.021, 1.787], [0.605, 0.009, 1.546])
    w.details.face(
      kit,
      [4, 411, 248, 98],
      [-0.844, y + 0.026, 1.787],
      [1.541, 0.601],
      -Math.PI / 2,
      Math.PI / 2,
    )
    block(kit, steel, [-0.567, y + 0.079, 1.789], [0.021, 0.02, 1.484])
  }
  for (const z of [1.32, 1.77, 2.22]) {
    for (const x of [-0.928, -0.654])
      bar(kit, black, [x, 2.252, z], [x + 0.017, 2.252, z], 0.18, 14)
    // Смежные витки между щеками имеют общий контур, без 12 заглушек.
    for (let i = 0; i < 6; i++) {
      const coil = rod(
        [-0.911 + 0.044 * i, 2.252, z],
        [-0.911 + 0.044 * (i + 1), 2.252, z],
        0.139,
        14,
      )
      coil.setIndex(Array.from(coil.index.array.slice(0, 14 * 6)))
      part(kit, i % 2 ? 0x392f2a : 0x584634, coil)
    }
    bar(kit, steel, [-0.95, 2.252, z], [-0.562, 2.252, z], 0.044)
  }
  block(kit, 0x263e83, [-0.844, 1.784, 1.837], [0.516, 0.301, 0.974])
  block(kit, 0x405889, [-0.844, 1.956, 1.837], [0.533, 0.049, 1.007])
  for (const z of [1.503, 2.176]) block(kit, yellow, [-0.844, 1.807, z], [0.541, 0.367, 0.024])
  // Штанги с проушинами в транспортном положении.
  const draw = w.node('TowBars')
  for (const [x, y, z] of [
    [-0.242, 1.35, 3.471],
    [-0.084, 1.35, 3.341],
    [-0.175, 1.485, 3.41],
  ]) {
    bar(draw, black, [x, y, 1.168], [x, y, z], 0.061, 12)
    for (const dz of [1.36, z - 0.297]) bar(draw, steel, [x, y, dz], [x, y, dz + 0.069], 0.067)
    part(draw, black, new TorusGeometry(0.075, 0.023, 6, 14).translate(x, y, z + 0.064))
  }
  // Конусы, домкрат, воздушный ресивер и двигатель.
  for (const z of [1.241, 1.616]) {
    const x = 0.373
    // Вложенные круглые основания. Внешние кольца без внутренних дисков.
    const rings = [new Vector2(0, 1.275)]
    for (let j = 0; j < 4; j++) {
      const y = 1.275 + j * 0.04475
      rings.push(new Vector2(0.17, y), new Vector2(0.159, y + 0.04475))
    }
    rings.push(new Vector2(0.143, 1.454))
    part(kit, 0xc38d3a, new LatheGeometry(rings, 14).translate(x, 0, z))
    // У полос один профиль. Внизу примыкают к стопке, вверху закрыты крышкой.
    for (let j = 0; j < 5; j++) {
      const band = rod(
        [x, 1.454 + j * 0.129, z],
        [x, 1.454 + (j + 1) * 0.129, z],
        0.143 - 0.021 * j,
        14,
        0.143 - 0.021 * (j + 1),
      )
      const [side, top] = band.groups
      const indices = Array.from(band.index.array)
      const cap = j === 4 ? top : null
      band.setIndex(
        indices
          .slice(0, side.count)
          .concat(cap ? indices.slice(cap.start, cap.start + cap.count) : []),
      )
      part(kit, j % 2 ? 0xe2dfd3 : 0xd19a48, band)
    }
  }
  const air = w.node('Compressor')
  bar(air, yellow, [0.878, 1.683, 1.637], [0.878, 1.683, 2.034], 0.131, 20)
  for (const z of [1.647, 2.023]) {
    bar(
      air,
      yellow,
      [0.878, 1.683, z],
      [0.878, 1.683, z + (z < 1.8 ? -0.061 : 0.061)],
      0.131,
      16,
      0.077,
    )
    bar(air, black, [0.951, 1.533, z], [0.997, 1.533, z], 0.048)
  }
  block(air, black, [0.888, 1.831, 1.848], [0.24, 0.043, 0.384])
  bar(air, steel, [0.875, 1.927, 1.727], [0.875, 1.927, 1.975], 0.085, 14)
  for (const z of [1.703, 1.991]) {
    block(air, black, [0.877, 1.947, z], [0.209, 0.154, 0.09])
    for (let j = 0; j < 5; j++)
      block(air, steel, [0.877, 1.908 + j * 0.024, z], [0.218, 0.009, 0.103])
  }
  bar(air, black, [0.892, 1.863, 1.851], [1.046, 1.863, 1.851], 0.052, 16)
  bar(air, cream, [1.043, 1.863, 1.851], [1.056, 1.863, 1.851], 0.041, 16)
  block(air, black, [1.058, 1.878, 1.842], [0.004, 0.032, 0.006], 0.54)
  part(
    air,
    black,
    pipe(
      [
        [0.939, 1.883, 1.666],
        [1.06, 1.794, 1.653],
        [1.06, 1.719, 2],
        [0.938, 1.915, 1.999],
      ],
      0.013,
    ),
  )
  block(air, steel, [0.904, 1.46, 1.834], [0.472, 0.053, 0.606])
  // Кран, штуцер, прорези кожуха, защитная скоба и деления шкалы.
  for (let i = 0; i < 13; i++) {
    const a = -2.43 + i * 0.38
    block(
      air,
      black,
      [1.058, 1.863 + 0.033 * Math.cos(a), 1.851 + 0.033 * Math.sin(a)],
      [0.004, 0.008, 0.003],
      a,
    )
  }
  bar(air, 0xbe8835, [0.958, 1.775, 1.957], [1.093, 1.775, 1.957], 0.026, 6)
  bar(air, steel, [1.087, 1.775, 1.957], [1.122, 1.775, 1.957], 0.015)
  block(air, red, [1.059, 1.805, 1.957], [0.093, 0.01, 0.021])
  part(
    air,
    black,
    pipe(
      [
        [0.904, 1.747, 2.035],
        [0.89, 2.057, 2.071],
        [0.89, 2.091, 1.891],
        [0.89, 2.054, 1.616],
        [0.912, 1.725, 1.651],
      ],
      0.013,
    ),
  )
  for (let i = 0; i < 8; i++)
    bar(
      air,
      0x47535c,
      [0.874, 1.927, 1.749 + i * 0.026],
      [0.874, 1.927, 1.761 + i * 0.026],
      0.093,
      12,
    )
  const jack = w.node('Jack')
  for (const x of [0.525, 0.683]) {
    block(jack, black, [x, 1.367, 2.72], [0.054, 0.105, 0.574])
    for (const z of [2.521, 2.941])
      bar(jack, black, [x - 0.04, 1.329, z], [x + 0.04, 1.329, z], 0.046)
  }
  block(jack, yellow, [0.6, 1.443, 2.765], [0.138, 0.06, 0.372], -0.22)
  bar(jack, black, [0.601, 1.395, 2.61], [0.601, 2.151, 2.364], 0.019)
  // Рамный генератор. Марка и скрытые стороны по фотографиям не определены.
  block(room, black, [-0.474, 1.726, 3.082], [0.042, 0.857, 0.878])
  const gen = w.node('Generator')
  block(gen, steel, [-0.836, 1.339, 3.077], [0.624, 0.077, 0.801])
  for (const x of [-1.064, -0.6]) {
    for (const z of [2.777, 3.374]) bar(gen, black, [x, 1.38, z], [x, 1.986, z], 0.024)
    for (const y of [1.405, 1.986]) bar(gen, black, [x, y, 2.774], [x, y, 3.38], 0.023)
  }
  for (const z of [2.78, 3.374]) bar(gen, black, [-1.064, 1.986, z], [-0.599, 1.986, z], 0.024)
  part(gen, red, panel([-0.834, 1.899, 3.078], [0.553, 0.156, 0.429], 0.039, 0.009, 0, Math.PI / 2))
  bar(gen, black, [-0.834, 1.969, 3.064], [-0.834, 2.009, 3.064], 0.062, 14)
  bar(gen, steel, [-1.013, 1.628, 3.191], [-0.614, 1.628, 3.191], 0.158, 18)
  bar(gen, red, [-1.037, 1.628, 3.191], [-1.009, 1.628, 3.191], 0.144, 18)
  for (let i = 0; i < 9; i++)
    block(
      gen,
      black,
      [-1.04, 1.628 + (i - 4) * 0.024, 3.191],
      [0.009, 0.013, 0.193 - Math.abs(i - 4) * 0.014],
    )
  block(gen, black, [-0.796, 1.61, 2.919], [0.428, 0.299, 0.212])
  for (const y of [1.558, 1.698])
    bar(gen, 0x2466ae, [-1.034, y, 2.91], [-1.007, y, 2.91], 0.057, 14)
  for (const y of [1.558, 1.698]) {
    bar(gen, black, [-1.044, y, 2.91], [-1.033, y, 2.91], 0.044, 16)
    for (const dz of [-0.016, 0.016])
      bar(gen, steel, [-1.049, y, 2.91 + dz], [-1.042, y, 2.91 + dz], 0.006, 8)
  }
  for (let i = 0; i < 5; i++)
    block(gen, steel, [-1.02, 1.541 + i * 0.039, 3.04], [0.041, 0.018, 0.049])
  block(gen, black, [-1.063, 1.881, 3.128], [0.041, 0.094, 0.344])
  for (const z of [3.027, 3.081, 3.135])
    block(gen, z === 3.027 ? red : cream, [-1.087, 1.882, z], [0.02, 0.049, 0.036])
  bar(gen, steel, [-1.087, 1.881, 3.239], [-1.094, 1.881, 3.239], 0.038, 12)
  block(gen, black, [-1.097, 1.884, 3.241], [0.008, 0.052, 0.006], 0.58)
  part(
    gen,
    black,
    pipe(
      [
        [-0.911, 1.699, 2.852],
        [-0.789, 1.718, 2.796],
        [-0.711, 1.542, 2.875],
        [-0.703, 1.451, 3.169],
      ],
      0.015,
    ),
  )
  const extinguish = w.node('Extinguishers')
  for (const z of [2.938, 3.215]) {
    bar(extinguish, red, [0.929, 1.294, z], [0.929, 1.722, z], 0.106, 16)
    bar(extinguish, red, [0.929, 1.721, z], [0.929, 1.774, z], 0.106, 14, 0.04)
    bar(extinguish, cream, [0.929, 1.446, z], [0.929, 1.618, z], 0.107, 16)
    for (let j = 0; j < 5; j++)
      block(
        extinguish,
        j === 0 ? red : black,
        [1.038, 1.58 - j * 0.022, z],
        [0.009, 0.01, 0.083 - j * 0.008],
      )
    bar(extinguish, steel, [0.929, 1.77, z], [0.929, 1.819, z], 0.024)
    block(extinguish, black, [0.937, 1.805, z], [0.059, 0.061, 0.16])
    part(
      extinguish,
      black,
      pipe(
        [
          [0.919, 1.811, z],
          [1.045, 1.771, z + 0.082],
          [1.053, 1.387, z + 0.072],
        ],
        0.012,
      ),
    )
  }
  for (const s of sides) {
    const x = s * 0.868 - 0.04
    const bins = w.node(s > 0 ? 'Cables' : 'Recovery')
    block(bins, black, [x, 0.865, 3.09], [0.032, 0.48, 0.907])
    for (const z of [2.67, 3.522])
      block(bins, black, [x + s * 0.141, 0.863, z], [0.321, 0.512, 0.031])
    for (const y of [0.611, 1.121])
      block(bins, steel, [x + s * 0.141, y, 3.09], [0.316, 0.026, 0.909])
    for (let i = 0; i < 6; i++)
      part(
        bins,
        s > 0 ? 0xc5712d : 0xddad46,
        new TorusGeometry(0.146, 0.019, 5, 16)
          .rotateY(Math.PI / 2)
          .translate(x + s * (0.034 + 0.034 * i), 0.838, 3.097),
      )
    block(bins, black, [x + s * 0.186, 0.835, 3.095], [0.128, 0.074, 0.342])
  }
  for (const [x, z] of [
    [1, 0.275],
    [-1.092, -0.802],
    [-1.092, -0.255],
  ]) {
    const v = w.node(x > 0 ? 'Tank' : 'Supply' + (z < -0.5 ? 'A' : 'B'))
    block(v, black, [x, 0.941, z], [0.209, 0.494, 0.428])
    bar(v, steel, [x, 1.016, z], [x + 0.145 * Math.sign(x), 1.016, z], 0.065, 12)
    bar(
      v,
      black,
      [x + 0.139 * Math.sign(x), 1.016, z],
      [x + 0.171 * Math.sign(x), 1.016, z],
      0.069,
      12,
    )
  }
}
