import sharp from 'sharp'
import { readFile } from 'node:fs/promises'
import { FloatType, MathUtils } from 'three'
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js'
import { random } from '../src/world/surfaces.js'
import { bridge } from '../src/world/river.ts'

const n = 256
const tau = Math.PI * 2
const { sin, cos, exp, abs, sqrt } = Math
const bell = (x) => exp(-x * x)
const byte = (x) => Math.round(MathUtils.clamp(x, 0, 1) * 255)

// Целые частоты на торе. Два канала наклона, высота нужна только при запекании пены.
function waves(seed) {
  const rand = random(seed)
  const dx = new Float32Array(n * n),
    dz = dx.slice(),
    h = dx.slice()
  for (let i = 0; i < 420; i++) {
    const angle = (rand() + rand() - 1) * 2.1
    const f = 3 + 75 * rand() ** 2
    const u = Math.round(f * cos(angle)),
      v = Math.round(f * sin(angle))
    const phase = tau * rand(),
      gain = (0.25 + rand()) / sqrt(1 + f * 0.08)
    for (let y = 0, k = 0; y < n; y++) {
      for (let x = 0; x < n; x++, k++) {
        const a = phase + (tau * (x * u + y * v)) / n
        const slope = (gain * cos(a)) / f
        dx[k] += slope * u
        dz[k] += slope * v
        h[k] += gain * sin(a)
      }
    }
  }
  return { dx, dz, h }
}

function tiles() {
  const { dx, dz, h } = waves(1808)
  const rand = random(18)
  const ripples = Buffer.alloc(n * n * 3),
    wake = Buffer.alloc(n * n * 3)
  for (let y = 0, k = 0; y < n; y++)
    for (let x = 0; x < n; x++, k++) {
      // Разные фазы и ориентации разбивают границы скоплений пузырьков.
      const turbulent = h[k] * 0.061 + h[x * n + y] * 0.043
      const cells = abs(turbulent + dx[k] * 0.036)
      const bubbles = (0.35 + 0.65 * rand()) * (0.22 + 0.78 * bell(cells * 5))
      const froth = MathUtils.smoothstep(turbulent + 0.3 * rand(), -0.28, 0.81)
      ripples.set(
        [byte(0.5 + dx[k] * 0.026), byte(0.5 + dz[k] * 0.026), byte(bubbles * 0.74 + froth * 0.56)],
        k * 3,
      )
      // Поперечный профиль в долях ширины ленты. Вдоль следа — бесшовный раппорт.
      const side = abs((x + 0.5) / 128 - 1)
      const dist = side + 0.032 * turbulent
      const wave = cos(tau * ((y * 4) / n + 1.6 * side + 0.045 * turbulent))
      const crest = bell((dist - 0.72) * 11) + 0.53 * bell((dist - 0.54 + 0.035 * wave) * 19)
      const wash = bell(dist * 2.9) * (0.52 + 0.48 * froth)
      const lip = bell((dist - 0.76) * 9) * (0.55 + 0.45 * wave)
      wake.set(
        [
          byte(crest * (0.21 + froth * 0.64 + bubbles)),
          byte(wash * (0.28 + froth + bubbles)),
          byte(lip),
        ],
        k * 3,
      )
    }
  return { ripples, wake }
}

// Слева — верхняя полусфера sky.hdr в стереографической проекции.
// Справа — развёртка двух устоев и низа плиты, фасад и полоса берега.
async function reflection() {
  const file = await readFile('public/route/sky.hdr')
  const sky = new HDRLoader()
    .setDataType(FloatType)
    .parse(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength))
  const atlas = Buffer.alloc(n * n * 6)
  const rand = random(1080)
  const { minX, maxX, channelWidth } = bridge
  function put(x, y, r, g, b) {
    atlas.set([byte(r), byte(g), byte(b)], (x + y * 2 * n) * 3)
  }
  for (let i = 0; i < n; i++) {
    const u = (i + 0.5) / n,
      x = u * (maxX - minX)
    for (let j = 0; j < n; j++) {
      const v = (j + 0.5) / n
      const a = 2 * u - 1,
        b = 2 * v - 1
      const azimuth = (Math.atan2(b, a) + 1.19) / tau
      const elevation = Math.max(0, 0.5 - (2 * Math.atan(Math.hypot(a, b))) / Math.PI)
      const pixel =
        4 *
        (Math.floor(((azimuth + 1.5) % 1) * sky.width) +
          Math.floor((0.5 - elevation) * sky.height) * sky.width)
      const rgb = (c) => sqrt(Math.min(1, sky.data[pixel + c] * 0.67))
      put(i, j, rgb(0), rgb(1), rgb(2))
    }
    for (let j = 0; j < 128; j++) {
      const z = abs(((j - 63.5) / 128) * (channelWidth + 11.24))
      const h = 5.62 + channelWidth * 0.5 - z
      // R — яркость, G — доля стальной конструкции, B — светильники.
      const support = abs((x % 3) - 1.5)
      const edge = Math.min(x, maxX - minX - x)
      const open = MathUtils.smoothstep(5 - edge, 0, 5)
      if (z <= channelWidth * 0.5) {
        const beam = support < 0.39
        put(i + 256, j, (beam ? 0.63 : z < 0.18 ? 0.48 : 0.29) + 0.17 * open, 1, 0)
      } else {
        const lamp = abs((x % 6) - 3)
        const glow = bell(lamp * 0.87) * bell((h - 4.64) * 0.89)
        const light = bell(lamp * 3) * bell((h - 4.64) * 5.5)
        const mark = lamp < 0.14 && h < 4.2 && h > 2.65 ? 0.22 : 0
        const value = (support < 0.39 ? 0.64 : 0.52) + open * 0.32 + rand() * 0.035
        put(i + 256, j, value * (h < 0.54 ? 0.41 : 1), 0, 0.23 * glow + light + mark)
      }
    }
    for (let j = 0; j < 64; j++) {
      const z = (u - 0.5) * 32,
        h = 5 + ((j + 0.5) * 14) / 64
      const rail = h < 7.2 || (h < 8.4 && (abs(z % 0.65) < 0.12 || h > 8.15))
      const post = abs(z + 6) < 0.12 && h < 17
      const beacon = bell((abs(z) - 6.4) * 4) * bell((h - 6.05) * 4)
      const lamp = bell((z + 6) * 3) * bell((h - 16.86) * 4)
      put(
        i + 256,
        j + 128,
        h < 6.56 ? 0.44 : h < 7.15 ? 0.88 : 0.41,
        rail || post || lamp > 0.1 ? 1 : 0,
        beacon + lamp,
      )
      // Последние 64 строки: 96 м вдоль набережной, 32 м вверх.
      // R — тон фасада, G — силуэт, B — запечённые огни.
      const along = u * 96,
        high = (j + 0.5) * 0.5
      const patina = rand(),
        curtain = rand()
      const spacing = abs((along % 12) - 6)
      const pier = abs((along % 24) - 12)
      const cornice = pier > 9 ? 21 : pier > 6 ? 26 : 29
      const lintel = abs(high - cornice) < 0.6
      const row = Math.floor(high / 2),
        bay = Math.floor(along / 1.5)
      const window = high % 2 < 1.15 && along % 1.5 < 0.85 && !lintel
      const apartment = sin(57 * row + 131 * bay + 13 * bay * row)
      const beam = bell(spacing * 0.42)
      const lantern = bell(spacing * 1.65) * bell((high - 11.84) * 1.66)
      let value, light
      if (high < 8) {
        value =
          high < 0.5
            ? 0.22
            : high < 1.5
              ? 0.48
              : high < 6.4
                ? 0.64 + 0.13 * patina
                : high < 7
                  ? 0.89
                  : 0.28
        light = (0.018 + 0.21 * beam) * (0.25 + 0.75 * bell((high - 5.3) * 0.49))
        light += bell(spacing * 1.52) * bell((high - 5.8) * 1.46) * 0.54
      } else {
        value = window ? 0.26 + 0.12 * curtain : lintel ? 0.97 : 0.76 + 0.09 * patina
        light = window && apartment > 0.27 ? 0.26 + 0.25 * curtain : lintel ? 0.22 : 0.043
      }
      put(i + 256, j + 192, value, high < cornice + 0.6 ? 1 : 0, light + lantern)
    }
  }
  return atlas
}

export async function bakeWater() {
  return { ...tiles(), reflection: await reflection() }
}
if (import.meta.main) {
  for (const [name, data] of Object.entries(await bakeWater())) {
    const raw = { width: data.length / (3 * n), height: n, channels: 3 }
    const result = await sharp(data, { raw })
      .webp({ lossless: true })
      .toFile('assets/environment/' + name + '.webp')
    console.log(name, raw.width, raw.height, result.size)
  }
}
