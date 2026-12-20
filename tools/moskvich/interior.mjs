import * as T from 'three'
import sharp from 'sharp'
import { box, panel, pipe, rod, sides, tau } from './parts.mjs'

// Графика экранов нарисована заново, без фотографий, шрифтов, карт и видеопотока.
function instruments() {
  const arc = (x, y, r, count, angle, span) =>
    Array.from(
      { length: count },
      (_, i) =>
        `<path transform="rotate(${angle + (i * span) / (count - 1)} ${x} ${y})" d="M${x} ${y - r}v${i % 5 ? 5 : 12}" stroke="${i / count > 0.79 ? '#ed8140' : '#bde7ff'}" stroke-width="2"/>`,
    ).join('')
  const car = (x, y) =>
    `<g transform="translate(${x},${y})"><rect x="-29" y="-62" width="58" height="124" rx="18" fill="#c6d1de"/><path d="M-23 -29Q0 -38 23 -29L19 25Q0 38 -19 25Z" fill="#172333"/><rect x="-17" y="-12" width="34" height="31" rx="3" fill="#9db0c7"/></g>`
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="512" viewBox="0 0 1024 512">
 <defs><linearGradient id="sky" x2="0" y2="1"><stop stop-color="#4f9bd2"/><stop offset="1" stop-color="#c5e1ee"/></linearGradient></defs>
 <rect width="1024" height="512" fill="#101925"/>
 <g fill="#132d46" stroke="#347fc3" stroke-width="4"><circle cx="136" cy="127" r="104"/><circle cx="534" cy="127" r="104"/></g>
 ${arc(136, 127, 99, 51, -130, 260)}${arc(534, 127, 99, 51, -130, 260)}
 <g stroke="#62d8ff" fill="none" stroke-width="7"><rect x="118" y="91" width="37" height="66" rx="17"/><path d="M535 115L482 180"/><path d="M512 90h44v8h8v24h-8v8h-44Z"/></g>
 <path d="M518 99h25v22h-25Z" fill="#68f096"/>${car(336, 132)}
 <path stroke="#64a3ce" stroke-width="3" d="M270 218l40-162M402 218L362 56"/>
 <rect x="300" y="268" width="490" height="85" fill="url(#sky)"/>
 <path d="M300 356h490v150H300z" fill="#5a616c"/><path d="M300 342l68-34 90 15 71 28-229 19M790 342l-57-32-121 28-42 14 220 21" fill="#607f5d"/>
 <g fill="none" stroke-width="6"><path stroke="#78e989" d="M439 406l64-45h82l64 45"/><path stroke="#fdd53c" d="M394 440l45-34h210l45 34"/><path stroke="#ff5845" d="M334 486l60-46h300l60 46"/></g>
 ${car(161, 392)}${car(897, 392)}
 <g fill="none" stroke-width="6" stroke="#f8b537"><path d="M838 454q59 44 118 0M849 443q48 38 96 0"/></g>
 <g fill="none" stroke-width="5" stroke="#91bdef">${[756, 864, 970].map((x, i) => `<circle cx="${x}" cy="112" r="40"/>${arc(x, 112, 50, 21, -120, 240)}<path d="M${x - 18} 110h36${i === 1 ? 'm-18 -18v36' : ''}"/>`).join('')}</g>
 <path d="M722 205H990" stroke="#437596" stroke-width="8"/><path d="M722 205H902" stroke="#56ddeb" stroke-width="8"/>
 </svg>`)
}
export async function interior(w) {
  const { doc, node, paint, surface, metal, trim, glass, rim } = w
  const cabin = node('Cabin')
  const ink = 0x171b21,
    leather = 0x32363c,
    satin = 0xb3bac3
  const add = (g, c = leather, m = trim) => paint(cabin, m, c, g)
  const atlas = doc
    .createTexture('Cockpit')
    .setMimeType('image/png')
    .setImage(await sharp(instruments()).png().toBuffer())
  const display = surface('Instruments', 0.26)
    .setEmissiveTexture(atlas)
    .setEmissiveFactor([0.65, 0.65, 0.65])
    .setBaseColorTexture(atlas)
  const screens = node('Displays').setMesh(doc.createMesh('LCD'))
  function screen(x, y, z, width, height, angle, u, v, du, dv, mount) {
    const depth = 0.018,
      bevel = 0.003
    const housing = panel([0, 0, 0], [width + 0.022, height + 0.019, depth], 0.012, bevel)
    // Продлеваем задник до наклонной опоры в локальных осях экрана.
    // Передняя фаска и плоскость изображения остаются на месте.
    if (mount) {
      const p = housing.attributes.position
      for (let i = 0; i < p.count; i++) {
        if (p.getZ(i) >= 0) continue
        const z = p.getZ(i) - mount.depth - mount.slope * p.getY(i)
        // Одинаковый уклон боковин по всей высоте, без излома по диагонали.
        const inset = (depth / 2 - bevel - z) * mount.taper
        p.setX(i, p.getX(i) - Math.sign(p.getX(i)) * inset)
        p.setZ(i, z)
      }
      housing.computeVertexNormals()
    }
    add(housing.rotateX(angle).translate(x, y, z), ink, glass)
    const face = new T.PlaneGeometry(width, height)
      .translate(0, 0, 0.0095)
      .rotateX(angle)
      .translate(x, y, z)
    const uv = face.attributes.uv
    for (let i = 0; i < 4; i++) uv.setXY(i, u + uv.getX(i) * du, v + (1 - uv.getY(i)) * dv)
    w.emit(screens.getMesh(), face, display)
  }
  screen(0.004, 1.063, -0.581, 0.263, 0.117, -0.101, 0, 0.5, 1, 0.5, {
    depth: 0.017,
    slope: 0.06,
    taper: 0.56,
  })
  screen(-0.339, 1.088, -0.627, 0.328, 0.085, -0.18, 0, 0, 0.67, 0.5)
  screen(0, 0.847, -0.459, 0.205, 0.117, -0.68, 0.67, 0, 0.33, 0.5, {
    depth: 0.037,
    slope: 0.236,
    taper: 0.12,
  })
  // Обод лежит в локальной плоскости XY до наклона на угол колонки.
  const grip = (g, c = ink, m = trim) => paint(rim, m, c, g.rotateX(-Math.atan(0.505)))
  grip(new T.TorusGeometry(0.167, 0.016, 10, 64), 0x21252a)
  grip(panel([0, -0.015, 0.002], [0.168, 0.126, 0.055], 0.035, 0.007), 0x292d32)
  grip(panel([0, -0.009, 0.031], [0.044, 0.021, 0.005], 0.009), satin, metal)
  grip(panel([0, -0.009, 0.034], [0.039, 0.016, 0.003], 0.007, 0.001), ink, glass)
  grip(
    pipe(
      [
        [-0.011, -0.011, 0.036],
        [-0.005, -0.004, 0.036],
        [0.001, -0.014, 0.036],
        [0.007, -0.004, 0.036],
        [0.012, -0.009, 0.036],
      ],
      0.0015,
    ),
    0xf5f7f8,
    metal,
  )
  for (const s of sides) {
    grip(panel([s * 0.116, 0.002, 0], [0.09, 0.067, 0.033], 0.014, 0.003, 0, 0, 0.18 * s))
    grip(
      panel([s * 0.116, 0.003, 0.017], [0.069, 0.055, 0.005], 0.009, 0.001, 0, 0, 0.18 * s),
      satin,
      metal,
    )
    grip(
      panel([s * 0.116, 0.003, 0.02], [0.062, 0.048, 0.004], 0.008, 0.001, 0, 0, 0.18 * s),
      0x22272b,
    )
    for (let j = 0; j < 3; j++) {
      grip(box([s * 0.114, 0.018 - j * 0.014, 0.023], [0.042, 0.011, 0.003]), 0x373c40)
      grip(box([s * 0.114, 0.018 - j * 0.014, 0.025], [0.01, 0.0017, 0.001]), satin)
    }
    grip(rod([s * 0.045, -0.06, 0], [s * 0.06, -0.154, 0], 0.017, 8, 0.014))
    grip(rod([s * 0.036, -0.072, 0.014], [s * 0.052, -0.155, 0.014], 0.004), satin, metal)
  }
  grip(box([0, -0.154, 0.013], [0.111, 0.007, 0.009]), satin, metal)
  // Дефлекторы, аварийная кнопка, селектор и окантовка консоли.
  add(panel([0.191, 0.96, -0.528], [0.693, 0.079, 0.044], 0.021, 0.005), ink, glass)
  for (let j = 0; j < 4; j++)
    add(box([0.189, 0.98 - 0.014 * j, -0.503], [0.659, 0.004, 0.013]), 0x596066, metal)
  for (const x of [-0.121, 0.121, 0.385])
    add(box([x, 0.96, -0.494], [0.029, 0.025, 0.013]), satin, metal)
  add(panel([0, 0.963, -0.487], [0.045, 0.047, 0.023], 0.007), 0x9f151a)
  for (const s of sides) add(rod([0, 0.977, -0.474], [s * 0.012, 0.954, -0.474], 0.0017), 0xffded8)
  add(box([0, 0.954, -0.474], [0.025, 0.003, 0.002]), 0xffded8)
  add(
    pipe(
      [
        [-0.64, 0.925, -0.621],
        [-0.33, 0.922, -0.562],
        [-0.12, 0.91, -0.516],
        [0, 0.91, -0.51],
        [0.3, 0.915, -0.518],
        [0.61, 0.987, -0.624],
      ],
      0.003,
    ),
    0xc6986c,
    metal,
  )
  add(panel([0, 0.777, -0.236], [0.218, 0.348, 0.039], 0.036, 0.005, -Math.PI / 2), ink, glass)
  for (const [r, y, top, c] of [
    [0.046, 0.793, 0.805, satin],
    [0.044, 0.804, 0.823, 0x1e2228],
    [0.039, 0.822, 0.834, satin],
    [0.036, 0.825, 0.837, 0x101419],
  ])
    add(rod([0, y, -0.261], [0, top, -0.261], r, 32), c, metal)
  for (const s of sides) {
    for (let i = 0; i < 4; i++)
      add(box([s * 0.078, 0.799, -0.339 + i * 0.042], [0.037, 0.007, 0.033]), 0x44484e)
    // Обивка, кант, подлокотник и дверная ручка.
    const x = 0.36 * s
    add(panel([x, 0.9, 0.16], [0.451, 0.51, 0.133], 0.059, 0.013, 0.21), leather)
    add(panel([x, 0.664, -0.042], [0.445, 0.407, 0.079], 0.05, 0.014, -Math.PI / 2), 0x3b4147)
    for (const t of sides) {
      add(panel([x + t * 0.19, 0.923, 0.119], [0.089, 0.451, 0.16], 0.037, 0.012, 0.22), 0x282e35)
      add(
        pipe(
          [
            [x + t * 0.135, 0.72, 0.01],
            [x + t * 0.134, 0.83, 0.068],
            [x + t * 0.132, 1.09, 0.122],
          ],
          0.002,
        ),
        0x838991,
      )
    }
    for (let j = 0; j < 5; j++)
      add(
        rod(
          [x - 0.119, 0.8 + j * 0.051, 0.069 + j * 0.011],
          [x + 0.119, 0.8 + j * 0.051, 0.069 + j * 0.011],
          0.0018,
        ),
        0x14191c,
      )
    add(
      panel([s * 0.652, 0.788, -0.255], [0.736, 0.086, 0.102], 0.038, 0.008, 0, (s * Math.PI) / 2),
      leather,
    )
    add(
      panel([s * 0.671, 0.948, -0.482], [0.215, 0.065, 0.037], 0.024, 0.004, 0, (s * Math.PI) / 2),
      ink,
    )
    add(rod([s * 0.644, 0.932, -0.536], [s * 0.644, 0.963, -0.419], 0.009), satin, metal)
    add(
      pipe(
        [
          [s * 0.6, 0.793, 0.026],
          [s * 0.6, 0.795, -0.382],
          [s * 0.638, 0.872, -0.61],
        ],
        0.003,
      ),
      0xc69965,
      metal,
    )
    for (let j = 0; j < 4; j++)
      add(box([s * 0.634, 0.835, -0.469 + j * 0.043], [0.028, 0.009, 0.032]), ink, glass)
  }
}
