import * as T from 'three'
import { cycleStation } from './cycle.ts'
import { batches } from './batches'
import { random } from './surfaces'

// A 4 m acoustic cassette. Keep perforations, narrow folds, edge shadows
// and grime in the mipmapped skin. Uprights and joint covers are extrusions.
const shared = new WeakMap()
function skins(m) {
  if (shared.has(m)) return shared.get(m)
  const r = random(149)
  function material(glazed) {
    const w = 512,
      h = glazed ? 192 : 64,
      data = new Uint8Array(w * h * 4)
    for (let i = 0; i < w; i++) {
      const streak = r()
      for (let j = 0; j < h; j++) {
        const x = i / w,
          y = j / h,
          p = 4 * (i + w * j)
        const edge = Math.min(i, w - 1 - i)
        let brightness,
          opacity = 1
        if (glazed) {
          const shine = Math.pow(0.5 + 0.5 * Math.cos(21 * x - 3 * y), 16)
          brightness = 0.94 + 0.15 * shine + 0.075 * y + 0.017 * streak
          opacity = 0.3 + 0.18 * y + 0.17 * shine
          // Frit lines on the clear noise panels and dark perimeter seals.
          if (j % 38 < 2) {
            brightness = 1.05
            opacity = 0.75
          }
          if (edge < 3 || j < 3 || j > h - 4) {
            brightness = 0.31
            opacity = 0.94
          }
        } else {
          const fold = j % 16
          brightness = 0.98 + 0.026 * (r() - 0.5) - 0.055 * streak ** 9
          if (fold === 0) brightness *= 0.51
          else if (fold < 3) brightness *= 0.81
          else if (fold === 15) brightness *= 1.13
          if (j % 4 === 0 && (i + (j % 8 === 0 ? 2 : 0)) % 4 === 0) brightness *= 0.66
          if (j < 3) brightness *= 0.62
          if (edge < 18) brightness *= 0.64 + 0.02 * edge
          if (edge < 6) brightness *= 0.76
        }
        const shade = Math.round(Math.min(255, brightness * 238))
        data[p] = data[p + 1] = data[p + 2] = shade
        data[p + 3] = Math.round(opacity * 255)
      }
    }
    const map = new T.DataTexture(data, w, h, T.RGBAFormat)
    map.generateMipmaps = true
    map.minFilter = T.LinearMipmapLinearFilter
    map.magFilter = T.LinearFilter
    map.anisotropy = 4
    map.colorSpace = T.SRGBColorSpace
    map.needsUpdate = true
    const mat = new T.MeshStandardMaterial({
      map,
      roughness: glazed ? 0.23 : 0.67,
      metalness: glazed ? 0.1 : 0.19,
      transparent: glazed,
      depthWrite: !glazed,
      side: glazed ? T.DoubleSide : T.FrontSide,
    })
    mat.name = glazed ? 'Acoustic glazing' : 'Perforated steel'
    mat.forceSinglePass = true
    // Follow the same close-camera cutaway as the roadside furniture.
    mat.onBeforeCompile = m.solid.onBeforeCompile
    mat.addEventListener('dispose', () => map.dispose())
    return mat
  }
  const pair = { sheet: material(false), glass: material(true) }
  shared.set(m, pair)
  return pair
}

const paints = [
  ['#40645c', '#58867c', '#87aca1', '#c4d2c5'],
  ['#425b5f', '#628889', '#8caca7', '#d1d6ca'],
  ['#485c4b', '#719277', '#9db39a', '#cbd4bd'],
]
const quarter = Math.PI / 2

// Pavement haze is densest near the ground. Keep upper storeys legible
// and return to full fog before a section leaves the streaming radius.
function skyline(wall) {
  if (shared.has(wall)) return shared.get(wall)
  const mat = wall.clone()
  mat.onBeforeCompile = (shader, renderer) => {
    wall.onBeforeCompile(shader, renderer)
    shader.vertexShader = shader.vertexShader.replace(
      '#include <fog_vertex>',
      `
      #include <fog_vertex>
      #if defined(USE_FOG) && defined(USE_INSTANCING)
        float height = (instanceMatrix * vec4(transformed,1.)).y;
        vFogDepth *= 1. - .32 * smoothstep(1.,32.,height)
          * (1. - smoothstep(225.,300.,vFogDepth));
      #endif
    `,
    )
  }
  shared.set(wall, mat)
  return mat
}

// Each range is one run of identical bays. Dimensions include the concrete
// toe, half-metre cassettes and an optional transparent upper panel.
function barrier(b, m, x, runs, palette) {
  const { box, face } = b,
    { sheet, glass } = skins(m)
  const direction = x < 0 ? 1 : -1
  const at = (t) => x + direction * t
  const posts = new Map()
  for (const [a, end, rows, clear] of runs) {
    const span = end - a,
      centre = (end + a) * 0.5
    const base = 0.46,
      height = base + 0.5 * rows,
      top = height + clear
    const yaw = direction * quarter
    box(x, 0.183, centre, 0.38, 0.53, span, '#92958c')
    box(at(0.015), 0.439, centre, 0.42, 0.071, span, '#bbbbb0')
    box(x, base + 0.25 * rows, centre, 0.157, rows * 0.5, span, palette[1])
    // Folded drip channels define the sill and the top edge of the infill.
    box(at(0.047), base + 0.036, centre, 0.22, 0.11, span, '#566862')
    box(at(0.021), height, centre, 0.223, 0.09, span, '#405154')
    if (clear > 0) {
      box(x, top, centre, 0.24, 0.082, span, '#667874')
      box(at(0.049), height + 0.062, centre, 0.18, 0.024, span, '#acbab5')
    }
    box(at(0.036), top + 0.053, centre, 0.302, 0.058, span, '#bac5bf')
    for (let z = a; z < end; z += 4) {
      for (let i = 0; i < rows; i++) {
        const color =
          i === 0
            ? palette[0]
            : i === rows - 1
              ? palette[3]
              : i >= rows - 3
                ? palette[2]
                : palette[1]
        face(sheet, at(0.087), base + 0.25 + 0.5 * i, z + 2, 3.98, 0.5, yaw, color)
      }
      if (clear > 0) face(glass, x, height + clear * 0.5, z + 2, 3.94, clear, yaw, '#94bfbb')
    }
    for (let z = a; z <= end; z += 4) posts.set(z, Math.max(top, posts.get(z) || 0))
  }
  for (const [z, y] of posts) {
    // Steel flanges, face plate, foot and cap. At a step the taller bay
    // owns the common post, leaving no coincident geometry.
    box(x, y / 2, z, 0.24, y, 0.12, '#405456')
    box(at(0.124), y / 2, z, 0.05, y, 0.157, '#9ba9a5')
    box(at(0.016), 0.48, z, 0.306, 0.55, 0.238, '#646f70')
    box(at(0.014), y + 0.066, z, 0.31, 0.11, 0.203, '#bbc3bf')
  }
}

export function verges(parent, m, { index: k, interchange, crossing, bridge }) {
  const b = batches(parent, m),
    { box, face } = b
  const r = random(7543 + 319 * k)
  const reach = interchange === 'paired' ? 56 : 84 - 6 * k
  const left = interchange
    ? [
        [-reach, -reach + 8, 3, 0.75],
        [-reach + 8, -36, 4, 1.25],
        [-36, -16, 5, 1.25],
        [-16, 12, 7, 0],
        [12, 32, 5, 1.25],
        [32, reach - 8, 4, 1.25],
        [reach - 8, reach, 3, 0.75],
      ]
    : [
        [-100, -92, 4, 0],
        [-92, -84, 5, 0.75],
        [-84, -64, 6, 1.25],
        [-64, -44, 8, 0],
        [-44, -24, 5, 1.25],
        ...(bridge
          ? [
              [-24, -12, 4, 1],
              [12, 16, 4, 1.5],
            ]
          : [[-24, 16, 7, 0]]),
        [16, 44, 4, 1.5],
        [44, 56, 5, 1.5],
        [56, 76, 8, 0],
        [76, 92, 5, 1.25],
        [92, 100, 4, 0],
      ]
  barrier(b, m, -39, left, paints[k % 3])
  barrier(
    b,
    m,
    6.5,
    [
      [-28, -24, 3, 0],
      [-24, -16, 3, 1],
      ...(bridge
        ? [
            [-16, -12, 3, 1],
            [12, 16, 3, 1],
          ]
        : [
            [-16, -8, 4, 1.25],
            [-8, 8, 7, 0],
            [8, 16, 4, 1.25],
          ]),
      [16, 24, 3, 1],
      [24, 28, 3, 0],
    ],
    paints[(k + 1) % 3],
  )

  if (bridge) {
    for (const x of [-39, 6.5]) {
      box(x, 0.15, 0, 0.47, 0.32, 24, '#aaa9a1')
      for (const y of [0.42, 1.23]) box(x, y, 0, 0.108, 0.089, 24, '#47726d')
      box(x, 1.299, 0, 0.141, 0.064, 24, '#b3c2c0')
      for (let i = -59; i <= 59; i++) {
        const post = i % 10 === 0
        box(
          x,
          0.793,
          i * 0.2,
          post ? 0.118 : 0.037,
          0.955,
          post ? 0.11 : 0.036,
          post ? '#374d52' : '#68958e',
        )
        if (post) box(x, 0.35, i * 0.2, 0.21, 0.12, 0.21, '#485c62')
      }
    }
  }

  // Crossed, alpha-tested crowns. Recessive blue-green canopy behind a
  // shorter yellow-green shrub layer. The traffic side stays clear.
  function plant(x, z, h, spread, tint) {
    const leaf = m.trees[Math.floor(r() * m.trees.length)]
    const angle = r() * quarter
    if (x > 0 && Math.abs(crossing - z - cycleStation.s) < 108) return
    for (const yaw of [angle, angle + quarter])
      face(leaf, x, h * 0.49 - 0.13, z, h * spread, h, yaw, tint)
  }
  function belt(side, near, far, from, to, n, lo, hi) {
    for (let i = 0; i < n; i++) {
      const x = side * (near + (far - near) * r())
      const z = from + ((to - from) * (i + 0.85 * r())) / n
      const h = lo + (hi - lo) * r()
      const tint = h < 4 ? '#d6dcaa' : r() < 0.32 ? '#bdd0ba' : '#dde0c9'
      plant(x, z, h, 0.72 + 0.41 * r(), tint)
    }
  }
  for (const sign of [-1, 1]) {
    const a = sign * 51,
      c = sign * 97
    belt(1, 85, 106, a, c, 13, 9, 17)
    belt(1, 79, 85, a, c, 11, 2, 6)
    if (interchange === 'paired') continue
    if (interchange) {
      // Low scrub between the screen and the inner edge of the ramp.
      belt(-1, 44, 51, a, c, 21, 1.3, 3.8)
    } else {
      belt(-1, 53, 92, a, c, 27, 9, 19)
      belt(-1, 48, 54, a, c, 12, 6, 11)
      belt(-1, 44, 47, a, c, 14, 1.6, 4.2)
    }
  }
  // Use the windowed faces as walls, with no solid behind them competing
  // for the same depth samples when seen across the junction.
  function estate(side, offset, z0, count) {
    const type = k === 5 ? 0 : k === 0 ? 2 : k
    const wall = skyline(m.walls[type])
    for (let j = 0; j < count; j++) {
      const x = side * (offset + 19 * r()),
        z = z0 + (j - (count - 1) * 0.5) * 29
      const width = 21 + r() * 4,
        depth = 16 + r() * 4,
        h = (type === 3 ? 62 : 44) + r() * 8
      for (const d of [-1, 1]) {
        face(wall, x + d * depth * 0.5, h * 0.5, z, width, h, d * quarter)
        face(wall, x, h * 0.5, z + d * width * 0.5, depth, h, d < 0 ? Math.PI : 0, '#c7cbd0')
        box(
          x - side * (depth * 0.5 + 0.13),
          h * 0.5,
          z + d * width * 0.365,
          0.52,
          h,
          0.62,
          '#b9b5aa',
        )
      }
      box(x, h + 0.36, z, depth + 0.46, 0.74, width + 0.46, '#777e80')
      box(x, h + 1.7, z + 3, 8, 2.4, 6.7, '#8e9291')
      box(x, h + 2.96, z + 3, 8.35, 0.28, 7.1, '#646c73')
      box(x + 3, h + 1.44, z - 6, 2.6, 1.56, 2.6, '#acaba5')
    }
  }
  if (k === 1 || k === 5) estate(-1, 118, k === 1 ? 64 : -65, 2)
  if (k === 0 || k === 3) estate(1, 122, k === 0 ? 65 : -64, 2)
  b.end()
}
