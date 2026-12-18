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
) => void

export function mannequin(hat: Headwear) {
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
  const loft: Loft = (bone, n, rings, bend) => {
    const start = positions.length / 3
    const id = bones.indexOf(bone)
    rings.forEach(([y, rx, rz, z = 0, tone = 1, x = 0], row) => {
      for (let j = 0; j < n; j++) {
        const a = (j * 2 * Math.PI) / n
        positions.push(
          (x + rx * Math.sin(a)) * 0.001,
          (y + (bend?.(a, row) ?? 0)) * 0.001,
          (z - rz * Math.cos(a)) * 0.001,
        )
        tones.push(tone)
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
  loft(chest, 16, [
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
  ])
  loft(chest, 12, [
    [508, 72, 61],
    [533, 59, 53, -5, 0.68],
    [553, 55, 53, -13],
    [614, 51, 48, -36],
  ])
  // Плоскость подбородка, сужение к вискам и вытянутый затылок. Без черт лица.
  loft(head, 18, [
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
  headwear(loft, head, hat)
  const limbs = ([-1, 1] as const).map((side) => {
    const tag = side < 0 ? 'Left' : 'Right'
    const arm = joint(tag + 'Shoulder', chest),
      elbow = joint(tag + 'Elbow', arm),
      hand = joint(tag + 'Hand', elbow)
    const hip = joint(tag + 'Hip', hips),
      knee = joint(tag + 'Knee', hip),
      foot = joint(tag + 'Foot', knee)
    // Продольная ось сегментов +Y. Скруглённые концы закрывают сгибы.
    loft(arm, 12, [
      [-56, 26, 29],
      [-39, 56, 58],
      [11, 69, 67],
      [89, 60, 61],
      [170, 52, 55],
      [260, 44, 43],
      [296, 40, 40],
      [322, 19, 21],
    ])
    loft(elbow, 10, [
      [-36, 22, 22],
      [-10, 43, 43],
      [55, 51, 49],
      [116, 48, 45],
      [230, 33, 32],
      [272, 31, 29, 0, 0.7],
      [296, 33, 29],
    ])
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
    loft(hip, 12, [
      [-67, 50, 58],
      [-33, 78, 87],
      [55, 86, 91],
      [148, 82, 84],
      [249, 70, 72],
      [365, 55, 59],
      [404, 49, 56],
      [433, 28, 31],
    ])
    loft(knee, 10, [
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
    loft(foot, 12, [
      [0, 44, 113, 35, 0.55],
      [14, 50, 125, 35, 0.65],
      [36, 50, 123, 36],
      [53, 46, 103, 55],
      [84, 41, 59, 90],
      [105, 32, 39, 95],
    ])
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

function headwear(loft: Loft, head: Bone, hat: Headwear) {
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
      loft(
        head,
        22,
        [
          [-106, 78, 105, -26, 0.34],
          [-91, 95, 126, -23, 0.63],
          [-53, 109, 137, -16],
          [-27, 114, 132, -13, 0.82],
          [-21, 112, 127, -9, 0.19],
          [52, 110, 119, -4, 0.2],
          [60, 112, 125, -5, 1.5],
          [98, 98, 109, 4],
          [126, 73, 82, 9],
          [143, 44, 50, 11],
          [149, 17, 20, 11],
        ],
        (a, i) => (i < 6 ? -Math.cos(a) * (i < 4 ? 12 : 5) : 0),
      )
      for (const s of [-1, 1])
        loft(head, 10, [
          [-9, 6, 12, 0, 0.3, s * 110],
          [0, 9, 20, 0, 0.5, s * 111],
          [19, 9, 20, 0, 0.6, s * 111],
          [28, 6, 12, 0, 0.3, s * 110],
        ])
      break
    case 'bicycle':
      loft(
        head,
        20,
        [
          [21, 89, 108, 5, 0.25],
          [40, 99, 125, 13, 0.44],
          [71, 96, 123, 13, 0.42],
          [112, 70, 83, 9, 0.35],
          [135, 32, 38, 5, 0.31],
        ],
        (a) => 17 * Math.cos(a),
      )
      // Пять отдельных рёбер над утопленной тёмной подложкой.
      for (let i = -2; i <= 2; i++) {
        const y = 147 - i * i * 11
        loft(
          head,
          10,
          [
            [40, 8, 105 - 6 * i * i, 17, 0.46, 40 * i],
            [65, 18, 143 - 8 * i * i, 20, 1.0, 41 * i],
            [84, 19, 141 - 8 * i * i, 20, 1.17, 41 * i],
            [y - 10, 15, 87 - 5 * i * i, 6, 1.3, 36 * i],
            [y, 9, 44, 4, 1.5, 35 * i],
          ],
          (a) => 10 * Math.cos(a),
        )
      }
      for (const s of [-1, 1]) {
        loft(head, 6, [
          [-97, 5, 8, 0, 0.24, s * 55],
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
