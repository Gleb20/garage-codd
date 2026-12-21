import { Bone, BufferGeometry, Float32BufferAttribute, Uint16BufferAttribute } from 'three'

export type Headwear = 'cap' | 'motorcycle' | 'bicycle' | 'tricorn'

// Сечения в миллиметрах в собственной системе сустава. Спереди угол 0.
// Последние три числа сдвигают центр и задают тон окантовки.
type Ring = [y: number, rx: number, rz: number, z?: number, tone?: number, x?: number]
type Loft = (
  joint: Bone,
  n: number,
  rings: Ring[],
  shape?: (angle: number, row: number) => number,
  map?: (x: number, y: number, z: number) => [number, number, number],
  tint?: (angle: number, row: number, tone: number) => number,
) => void

export function mannequin(hat: Headwear, fitHeadwear = headwear) {
  const bicycle = hat === 'bicycle'
  const bones: Bone[] = []
  function joint(name: string, parent?: Bone) {
    const bone = new Bone()
    bone.name = name
    bones.push(bone)
    parent?.add(bone)
    return bone
  }
  const positions: number[] = [],
    indices: number[] = [],
    joints: number[] = [],
    weights: number[] = [],
    tones: number[] = []
  const loft: Loft = (bone, n, rings, bend, map, tint) => {
    const start = positions.length / 3
    const id = bones.indexOf(bone)
    rings.forEach(([y, rx, rz, z = 0, tone = 1, x = 0], row) => {
      for (let j = 0; j < n; j++) {
        const a = (j * 2 * Math.PI) / n
        const px = x + rx * Math.sin(a),
          py = y + (bend?.(a, row) ?? 0),
          pz = z - rz * Math.cos(a)
        const [u, v, w] = map ? map(px, py, pz) : [px, py, pz]
        positions.push(u * 0.001, v * 0.001, w * 0.001)
        tones.push(tint?.(a, row, tone) ?? tone)
        joints.push(id, 0, 0, 0)
        weights.push(1, 0, 0, 0)
        if (row) {
          const l = start + (row - 1) * n + j,
            r = start + (row - 1) * n + ((j + 1) % n)
          indices.push(l, l + n, r, r, l + n, r + n)
        }
      }
    })
    const last = start + n * (rings.length - 1)
    for (let i = 1; i < n - 1; i++)
      indices.push(start, start + i, start + i + 1, last, last + i + 1, last + i)
  }
  const hips = joint('Hips')
  const chest = joint('Chest', hips)
  const head = joint('Head', chest)
  // Поло с короткими рукавами и воротником, как на фото велопатруля.
  loft(
    chest,
    16,
    bicycle
      ? [
          [-74, 91, 60, 6, 0.16],
          [-49, 140, 97, 6, 0.19],
          [-19, 162, 108, 0, 0.22],
          [35, 155, 106, 0, 0.17],
          [41, 164, 112, 0, 0.32],
          [59, 163, 111, 0, 0.4],
          [156, 142, 99, 0, 0.36],
          [267, 150, 106, -8, 0.34],
          [362, 182, 119, -12, 0.36],
          [421, 197, 108, -6, 0.35],
          [469, 201, 88, 0, 0.35],
          [495, 172, 78, 0, 0.35],
          [516, 104, 72, 0, 0.39],
          [530, 60, 55, 0, 0.25],
        ]
      : [
          [-80, 99, 66],
          [-64, 144, 99],
          [-21, 170, 113],
          [53, 166, 112],
          [151, 143, 99],
          [267, 152, 108, -8],
          [362, 185, 121, -12],
          [421, 198, 111, -6],
          [469, 204, 87],
          [495, 173, 79],
          [516, 103, 73],
          [530, 60, 55],
        ],
  )
  if (hat === 'motorcycle') {
    loft(
      chest,
      14,
      [
        [486, 91, 81, 0, 0.45],
        [502, 95, 82, 0, 0.38],
        [526, 83, 74, -6, 0.62],
        [536, 79, 72, -9, 0.32],
        [542, 68, 64, -12, 0.22],
        [565, 62, 61, -20, 0.32],
        [611, 60, 55, -48, 0.33],
      ],
      (a) => -12 * Math.cos(a),
    )
  } else
    loft(chest, 12, [
      [508, 72, 61],
      [533, 59, 53, -5, 0.68],
      [553, 55, 53, -13],
      [614, 51, 48, -36],
    ])
  if (bicycle) {
    loft(
      chest,
      10,
      [
        [497, 85, 79, -8, 0.18],
        [515, 86, 81, -7, 0.49],
        [550, 68, 61, -9, 0.22],
      ],
      (a) => -21 * Math.cos(a),
    )
    loft(
      chest,
      6,
      [
        [393, 6, 3, -107, 0.95, 98],
        [409, 15, 5, -103, 1.65, 98],
        [424, 6, 4, -98, 1.1, 98],
      ],
      undefined,
      (x, y, z) => [x, y, z + (x - 98) * 0.32],
    )
  }
  // Плоскость подбородка, сужение к вискам и вытянутый затылок. Без черт лица.
  if (hat !== 'motorcycle')
    loft(head, bicycle ? 16 : 18, [
      [-115, 31, 42, -42],
      [-105, 49, 60, -32],
      [-80, 66, 79, -16],
      [-49, 77, 91, -8],
      [-12, 85, 101],
      [34, 86, 103, 2],
      [68, 80, 97, 5],
      [97, 64, 78, 6],
      [116, 43, 51, 6],
      [123, 19, 23, 5],
    ])
  fitHeadwear(loft, head, hat)
  const limbs = ([-1, 1] as const).map((side) => {
    const tag = side < 0 ? 'Left' : 'Right'
    const arm = joint(tag + 'Shoulder', chest),
      elbow = joint(tag + 'Elbow', arm),
      hand = joint(tag + 'Hand', elbow)
    const hip = joint(tag + 'Hip', hips),
      knee = joint(tag + 'Knee', hip),
      foot = joint(tag + 'Foot', knee)
    // Продольная ось сегментов +Y. Скруглённые концы закрывают сгибы.
    loft(
      arm,
      12,
      bicycle
        ? [
            [-56, 26, 29, 0, 0.32],
            [-39, 56, 58, 0, 0.33],
            [11, 72, 70, 0, 0.35],
            [86, 64, 65, 0, 0.37],
            [139, 62, 65, 0, 0.25],
            [142, 56, 57, 0, 0.91],
            [180, 51, 53],
            [260, 42, 42],
            [296, 40, 40],
            [322, 19, 21],
          ]
        : [
            [-56, 26, 29],
            [-39, 56, 58],
            [11, 69, 67],
            [89, 60, 61],
            [170, 52, 55],
            [260, 44, 43],
            [296, 40, 40],
            [322, 19, 21],
          ],
    )
    loft(elbow, 10, [
      [-36, 22, 22],
      [-10, 43, 43],
      [55, 51, 49],
      [116, 48, 45],
      [230, 33, 32],
      [272, 31, 29, 0, bicycle ? 0.17 : 0.7],
      bicycle ? [286, 30, 27, 0, 0.29] : [296, 33, 29],
    ])
    if (bicycle) cyclingGlove(loft, hand, side)
    else {
      loft(hand, 10, [
        [-58, 19, 21],
        [-43, 34, 41],
        [-16, 40, 46],
        [24, 39, 43],
        [47, 34, 37],
        [56, 19, 23],
      ])
      loft(hand, 8, [
        [-26, 11, 14, 9, 1, -29 * side],
        [-4, 17, 20, 10, 1, -36 * side],
        [25, 14, 15, 0, 1, -34 * side],
        [38, 8, 7, -4, 1, -30 * side],
      ])
    }
    const trousers: Loft = (bone, n, rings) => {
      if (bicycle) for (const ring of rings) ring[4] = 0.24
      loft(bone, n, rings)
    }
    trousers(hip, 12, [
      [-67, 50, 58],
      [-33, 78, 87],
      bicycle ? [55, 82, 72, 20] : [55, 86, 91],
      bicycle ? [148, 77, 68, 16] : [148, 82, 84],
      [249, 70, 72],
      [365, 55, 59],
      [404, 49, 56],
      [433, 28, 31],
    ])
    trousers(knee, 10, [
      [-44, 26, 27],
      [-14, 51, 53],
      [51, 55, 55],
      [128, 57, 62],
      [223, 46, 49],
      [315, 33, 36],
      [381, 34, 34],
      [400, 22, 22],
    ])
    // Точка крепления под передней частью стопы.
    loft(
      foot,
      12,
      bicycle
        ? [
            [0, 41, 113, 35, 0.2],
            [14, 46, 125, 35, 0.48],
            [21, 45, 122, 36, 0.16],
            [46, 41, 104, 55, 0.23],
            [83, 39, 57, 90, 0.29],
            [99, 31, 39, 95, 0.12],
          ]
        : [
            [0, 44, 113, 35, 0.55],
            [14, 50, 125, 35, 0.65],
            [36, 50, 123, 36],
            [53, 46, 103, 55],
            [84, 41, 59, 90],
            [105, 32, 39, 95],
          ],
    )
    return { side, arm, elbow, hand, hip, knee, foot }
  })
  const geometry = new BufferGeometry()
  geometry.setIndex(indices)
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('skinIndex', new Uint16BufferAttribute(joints, 4))
  geometry.setAttribute('skinWeight', new Float32BufferAttribute(weights, 4))
  geometry.setAttribute('tone', new Float32BufferAttribute(tones, 1))
  geometry.computeVertexNormals()
  return { bones, geometry, hips, chest, head, limbs }
}

// Разворачиваем ладонь и четыре открытых кончика пальцев вокруг
// горизонтальной рукоятки. Угол сечения задаётся в градусах.
function cyclingGlove(loft: Loft, hand: Bone, side: number) {
  function around(x: number, degrees: number, radius: number): [number, number, number] {
    const a = (degrees * Math.PI) / 180
    return [x, Math.cos(a) * radius, -Math.sin(a) * radius]
  }
  loft(
    hand,
    8,
    [
      [-70, 24, 9, 29, 0.16],
      [-30, 40, 13, 30, 0.18],
      [12, 42, 12, 29, 0.34],
      [49, 39, 9, 27, 0.23],
    ],
    undefined,
    around,
  )
  for (let i = 0; i < 4; i++) {
    const x = (i - 1.5) * 18 * side
    loft(
      hand,
      6,
      [
        [30, 9.5, 9, 26, 0.32, x],
        [78, 10, 9, 26, 0.22, x],
        [115, 9, 8, 25, 0.86, x],
        [157 - i * 5, 7, 6, 23, 1, x],
      ],
      undefined,
      around,
    )
  }
  loft(
    hand,
    6,
    [
      [-154, 7, 6, 23, 1, -32 * side],
      [-122, 12, 9, 26, 0.82, -34 * side],
      [-82, 13, 11, 28, 0.26, -32 * side],
      [-40, 9, 10, 29, 0.29, -23 * side],
    ],
    undefined,
    around,
  )
}

export function headwear(loft: Loft, head: Bone, hat: Headwear) {
  switch (hat) {
    case 'cap':
      // Околыш, кант, наклонная тулья, гнутый козырёк и кокарда.
      loft(
        head,
        22,
        [
          [26, 88, 107, 0, 0.35],
          [31, 93, 110, 0, 0.46],
          [55, 95, 111, 0, 0.44],
          [59, 98, 114, 0, 1.65],
          [66, 103, 118, 0, 0.8],
          [100, 119, 135, -6, 0.83],
          [115, 116, 132, -6, 1.2],
          [121, 101, 118, -6],
          [129, 43, 52],
        ],
        (a, i) => Math.max(0, i - 3) * 3.1 * Math.cos(a),
      )
      loft(
        head,
        18,
        [
          [20, 84, 64, -95, 0.32],
          [24, 91, 73, -96, 0.41],
          [29, 90, 72, -96, 0.7],
          [36, 73, 54, -87, 0.44],
        ],
        (a) => -13 * Math.cos(a) - 11 * Math.sin(a) ** 2,
      )
      loft(head, 10, [
        [39, 6, 5, -111, 1.8],
        [56, 19, 7, -114, 2.1],
        [69, 13, 6, -115, 1.6],
        [77, 4, 4, -115, 2],
      ])
      break
    case 'motorcycle':
      // Нижняя дуга выступает вперёд и поднимается к затылку. Ряды
      // визора сходятся у шарниров, тёмная вставка заканчивается у виска.
      loft(
        head,
        28,
        [
          [-99, 77, 114, -30, 0.21],
          [-94, 91, 131, -22, 0.34],
          [-87, 96, 136, -21, 0.82],
          [-66, 107, 143, -18, 0.89],
          [-44, 111, 141, -16, 0.72],
          [-38, 111, 139, -14, 0.78],
          [-33, 113, 144, -16, 0.14],
          [-28, 115, 146, -16, 0.18],
          [18, 116, 140, -9, 0.25],
          [54, 113, 132, -4, 0.17],
          [59, 114, 134, -4, 0.87],
          [66, 113, 131, -2, 1.15],
          [82, 108, 124, 3, 0.94],
          [106, 95, 111, 8, 1],
          [129, 73, 88, 11, 1],
          [143, 51, 61, 12, 1],
          [151, 27, 32, 12, 1],
          [153, 11, 14, 12, 1],
        ],
        (a, row) => {
          const front = Math.max(0, Math.cos(a)),
            rear = Math.max(0, -Math.cos(a))
          if (row < 5) return (-25 * front + 32 * rear) * (1 - row * 0.115)
          if (row <= 7) return 28 * (1 - front) - 6 * rear
          if (row <= 11) return -12 * (1 - front)
          return 0
        },
        (x, y, z) => [x, y, z + Math.max(0, -y - 42) * 0.26 * Math.max(0, 1 - Math.abs(x) / 100)],
        (a, row, tone) => (row >= 6 && row <= 9 && Math.cos(a) < 0.16 ? 0.86 : tone),
      )
      for (const s of [-1, 1]) {
        // Шарниры с концентрическими окантовками.
        loft(
          head,
          12,
          [
            [108, 22, 22, 0, 0.26],
            [117, 22, 22, 0, 0.32],
            [120, 17, 17, 0, 0.69],
            [121, 13, 13, 0, 0.44],
            [122, 6, 6, 0, 0.95],
          ],
          undefined,
          (x, y, z) => [s * y, 20 - s * x, z - 7],
        )
      }
      loft(head, 8, [
        [-91, 27, 6, -143, 0.25],
        [-86, 33, 7, -146, 0.28],
        [-74, 32, 8, -150, 0.36],
        [-69, 23, 5, -150, 0.18],
      ])
      break
    case 'bicycle':
      loft(
        head,
        18,
        [
          [16, 94, 114, 5, 0.15],
          [42, 105, 129, 13, 0.25],
          [66, 104, 126, 14, 0.3],
          [73, 99, 116, 10, 0.16],
        ],
        (a) => 15 * Math.cos(a),
      )
      // Пять продольных дуг с открытыми прорезями. Сечения идут
      // вдоль Z от лба к затылку. С обоих концов заделка в обод.
      for (let i = -2; i <= 2; i++) {
        const d = i * i,
          x = i * 38,
          y = 139 - d * 9
        loft(
          head,
          6,
          [
            [-99 + 11 * d, 19, 17, -55, 0.3, x * 0.87],
            [-94 + 8 * d, 22, 18, -(92 - d * 5), 0.45, x],
            [-60 + 6 * d, 20, 17, -(y - 11), 0.29, x],
            [0, 17.5, 19, -y, 0.4, x],
            [64 - 5 * d, 18, 19, -(y - 15), 0.28, x],
            [108 - 10 * d, 22, 20, -(80 - d * 3), 0.4, x],
            [116 - 12 * d, 19, 16, -36, 0.19, x * 0.87],
          ],
          undefined,
          (x, y, z) => [x, -z, y],
        )
      }
      loft(
        head,
        12,
        [
          [40, 81, 43, -108, 0.19],
          [46, 88, 46, -109, 0.35],
          [55, 82, 38, -104, 0.2],
        ],
        (a) => -4 * Math.cos(a) - 13 * Math.sin(a) ** 2,
      )
      loft(head, 12, [
        [-23, 83, 47, -58, 0.12],
        [-9, 91, 57, -56, 0.07],
        [10, 88, 55, -55, 0.22],
      ])
      for (const s of [-1, 1]) {
        loft(head, 6, [
          [-104, 6, 8, -20, 0.22, s * 45],
          [-56, 6, 8, 3, 0.2, s * 79],
          [38, 6, 10, -36, 0.19, s * 87],
        ])
        loft(head, 6, [
          [-56, 6, 8, 3, 0.2, s * 79],
          [38, 6, 10, 49, 0.24, s * 81],
        ])
      }
      break
    case 'tricorn':
      loft(head, 18, [
        [17, 93, 110, 0, 0.35],
        [44, 102, 118, 0, 0.38],
        [57, 104, 121, 0, 1.4],
        [67, 100, 116, 0, 0.48],
        [116, 89, 103, 3, 0.65],
        [137, 60, 69, 4, 0.63],
        [143, 30, 36, 4, 0.49],
      ])
      // Три приподнятых поля с неравномерно истёртым краем.
      loft(
        head,
        48,
        [
          [17, 92, 111, 0, 0.3],
          [7, 141, 156, 0, 0.43],
          [17, 183, 197, 0, 0.67],
          [26, 186, 202, 0, 0.24],
          [36, 181, 198, 0, 1.99],
          [25, 172, 189, 0, 0.33],
          [28, 97, 116, 0, 0.31],
        ],
        (a, i) => {
          const lift = 0.5 - 0.5 * Math.cos(3 * a)
          const wear =
            5 * Math.sin(11 * a) + 4 * Math.cos(17 * a) - 18 * Math.max(0, Math.sin(7 * a)) ** 7
          return [0, 28, 99, 105, 107, 98, 6][i] * lift + (i >= 2 && i <= 5 ? wear : 0)
        },
      )
  }
}
