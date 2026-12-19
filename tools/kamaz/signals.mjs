import { box, rod, tau, sides } from '../moskvich/parts.mjs'
import { PlaneGeometry, TubeGeometry, CatmullRomCurve3, Vector3 } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { png } from '../materials/vinyl.mjs'

// Контуры цифр с шильдика, без зависимости от системных шрифтов.
export async function badges(w) {
  const atlas = Buffer.alloc(3 * 256 * 256, 21)
  const paths = [
    ['00110', '01010', '10010', '11111', '00010'],
    ['11110', '00001', '01110', '00001', '11110'],
    ['11111', '10000', '11110', '00001', '11110'],
    ['01110', '10001', '10001', '10001', '01110'],
    ['11110', '00001', '01110', '10000', '11111'],
  ]
  for (let y = 0; y < 40; y++)
    for (let x = 0; x < 240; x++)
      if (paths[Math.floor(x / 48)][Math.floor(y / 8)][Math.floor((x % 48) / 8)] === '1') {
        const a = ((y + 8) * 256 + x + 13) * 3
        atlas.fill(242, a, a + 3)
      }
  const m = w.surface('43502', 0.31, 0.27).setBaseColorTexture(
    w.doc
      .createTexture('43502')
      .setMimeType('image/png')
      .setImage(await png(atlas, 256)),
  )
  const faces = sides.map((s) => {
    const g = new PlaneGeometry(0.187, 0.043).rotateY((s * Math.PI) / 2),
      uv = g.attributes.uv
    for (let j = 0; j < 4; j++) uv.setY(j, ((1 - uv.getY(j)) * 56) / 256)
    return g.translate(-0.04 + s * 1.12, 1.937, -3.162)
  })
  w.emit(w.Body.getMesh(), mergeGeometries(faces), m)
}

export function signals(w) {
  const led = w.surface('Amber LED', 0.19, 0.08, 0xff9205).setEmissiveFactor([1, 0.32, 0.009])
  const white = w.surface('Scene LED', 0.15, 0.06, 0xfffbe9)
  const clip = w.animation('Beacons')
  const rails = w.node('LightRails')
  const add = (n, c, g, m = w.metal) => w.paint(n, m, c, g)
  const grey = 0x383c3e,
    silver = 0xbbc5c8
  for (const s of sides) {
    const n = w.node(s < 0 ? 'BeaconLeft' : 'BeaconRight')
    const gone = [0.0001, 0.0001, 0.0001],
      lit = [1, 1, 1]
    n.setScale(gone)
    const a = s < 0 ? 0.06 : 0.56
    clip(
      n,
      'scale',
      [
        [0, gone],
        [a, lit],
        [a + 0.11, gone],
        [a + 0.176, lit],
        [a + 0.3, gone],
        [1, gone],
      ],
      'STEP',
    )
    for (const d of sides)
      for (let i = 0; i < 6; i++)
        add(
          n,
          0xffb509,
          box([-0.02 + s * (0.069 + 0.102 * i), 3.079, -2.548 + d * 0.116], [0.094, 0.069, 0.021]),
          led,
        )
    for (let j = 0; j < 12; j++) {
      const x = -0.04 + s * (0.027 + j * 0.052)
      add(rails, grey, box([x, 1.78, -3.806], [0.047, 0.063, 0.029]))
      add(n, 0xffae0a, box([x, 1.78, -3.824], [0.041, 0.051, 0.011]), led)
    }
    for (let j = 0; j < 4; j++) {
      const x = -0.04 + s * (0.101 + j * 0.201)
      add(rails, grey, box([x, 3.289, 3.691], [0.197, 0.094, 0.044]))
      add(rails, silver, box([x, 3.289, 3.718], [0.18, 0.075, 0.015]))
      add(n, 0xffb511, box([x, 3.289, 3.731], [0.177, 0.074, 0.014]), led)
    }
    for (const z of [-1.28, 3.62])
      for (const y of [2.41, 1.91])
        add(n, 0xffad00, box([-0.04 + s * 1.236, y, z], [0.072, 0.166, 0.049]), led)
    for (const z of [-0.225, 1.101, 2.489]) {
      add(rails, grey, box([-0.04 + s * 1.241, 3.094, z], [0.037, 0.091, 0.229]))
      add(rails, silver, box([-0.04 + s * 1.266, 3.094, z], [0.017, 0.072, 0.191]))
      add(n, 0xfff7e9, box([-0.04 + s * 1.277, 3.094, z], [0.009, 0.068, 0.186]), white)
    }
    for (let i = 0; i < 9; i++)
      add(
        rails,
        silver,
        box([-0.04 + s * (0.752 + i * 0.024), 0.975, -3.623], [0.003, 0.139, 0.007]),
      )
  }
  // Телескоп с четырьмя секциями. Центр между кабиной и лестницей левого борта.
  const mast = w.node('Mast', [-0.793, 0, -1.786])
  add(mast, 0x51bc33, rod([0, 1.332, 0], [0, 3.147, 0], 0.111, 16), w.trim)
  add(mast, grey, box([0, 1.307, 0.166], [0.282, 0.05, 0.59]))
  add(mast, grey, rod([0, 1.331, 0], [0, 1.396, 0], 0.129, 20))
  add(mast, grey, box([0, 2.207, 0.451], [0.221, 1.931, 0.024]))
  for (const y of [1.525, 2.819, 3.04]) {
    add(mast, grey, rod([0, y, 0], [0, y + 0.078, 0], 0.132, 16))
    add(mast, grey, box([0, y, 0.242], [0.152, 0.06, 0.436]))
    for (const s of sides) {
      add(mast, grey, box([s * 0.139, y + 0.039, 0], [0.048, 0.067, 0.032]))
      add(
        mast,
        silver,
        rod([s * 0.151, y + 0.039, -0.024], [s * 0.151, y + 0.039, 0.024], 0.009, 6),
      )
    }
  }
  // Виды с крыши и слева показывают отдельную спираль со стороны кунга.
  // Нижний ввод закреплён на кронштейне, верхний движется вместе с камерой.
  const socket = w.node('CableSocket', undefined, mast)
  const offset = 0.178,
    radius = 0.043,
    base = 3.153,
    rest = 0.169,
    travel = 3.776
  add(socket, grey, rod([radius, 3.067, offset], [radius, base, offset], 0.014, 8))
  const extend = w.animation('MastLift')
  for (let j = 1; j <= 4; j++) {
    const n = w.node('Stage' + j, [0, 3.12 + j * 0.053, 0], mast),
      r = 0.103 - 0.016 * j
    add(n, grey, rod([0, -1.153, 0], [0, 0, 0], r, 16))
    add(n, silver, rod([0, -0.041, 0], [0, 0, 0], r + 0.011, 14))
    extend(
      n,
      'translation',
      Array.from({ length: 31 }, (_, i) => [
        i * 0.1,
        [0, 3.12 + j * (0.053 + 0.472 * (1 - Math.cos((i * Math.PI) / 30))), 0],
      ]),
    )
    if (j === 4) {
      const head = w.node('MastCamera', undefined, n)
      add(head, grey, box([radius, 0.055, 0.111], [0.034, 0.028, 0.16]))
      add(head, grey, rod([radius, -0.01, offset], [radius, 0.045, offset], 0.014, 8))
      add(head, silver, rod([0, -0.015, 0], [0, 0.081, 0], 0.047, 12))
      add(head, grey, box([0, 0.068, 0], [0.422, 0.066, 0.094]))
      add(head, 0xdedede, box([-0.133, 0.128, -0.066], [0.167, 0.131, 0.275]))
      add(head, grey, rod([-0.133, 0.13, -0.202], [-0.133, 0.13, -0.238], 0.057, 18))
      add(head, 0x183555, rod([-0.133, 0.13, -0.235], [-0.133, 0.13, -0.245], 0.042, 14), w.glass)
      add(head, 0x33373a, box([-0.133, 0.2, -0.091], [0.183, 0.009, 0.311]))
      add(head, silver, rod([-0.133, 0.13, -0.238], [-0.133, 0.13, -0.243], 0.051, 18))
      add(head, 0x102225, rod([-0.133, 0.13, -0.245], [-0.133, 0.13, -0.249], 0.032, 18), w.glass)
      add(head, 0x5ca4bc, rod([-0.142, 0.14, -0.249], [-0.142, 0.14, -0.252], 0.009, 10), w.glass)
      add(head, grey, box([0.133, 0.122, 0], [0.181, 0.175, 0.091]))
      for (const x of [0.085, 0.132, 0.179])
        for (const y of [0.08, 0.13, 0.18])
          add(head, silver, rod([x, y, -0.041], [x, y, -0.054], 0.019, 8))
    }
  }
  const cable = w.node('Spiral', [0, base, offset], mast)
  const segments = 15 * 12
  const path = Array.from(
    { length: segments + 1 },
    (_, i) =>
      new Vector3(
        radius * Math.cos((tau * i) / 12),
        (i / segments) * (rest + travel),
        radius * Math.sin((tau * i) / 12),
      ),
  )
  add(
    cable,
    0x217434,
    new TubeGeometry(new CatmullRomCurve3(path), segments, 0.0065, 4).scale(
      1,
      rest / (rest + travel),
      1,
    ),
    w.trim,
  )
  extend(
    cable,
    'scale',
    Array.from({ length: 31 }, (_, i) => [
      i * 0.1,
      [1, 1 + (travel * (0.5 - 0.5 * Math.cos((i * Math.PI) / 30))) / rest, 1],
    ]),
  )
}
