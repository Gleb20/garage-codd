// Карты для glTF. Цвет в sRGB, данные в линейных каналах, строки от верхнего края UV.
import sharp from 'sharp'
import { readFileSync } from 'node:fs'
import patrol from './patrol.json' with { type: 'json' }

export { patrol }

export function plate() {
  // Кириллические контуры не зависят от шрифтов в системе и CI.
  return sharp(readFileSync(new URL('plate.svg', import.meta.url)))
    .removeAlpha()
    .png()
    .toBuffer()
}

export const png = (data, size, channels = 3) =>
  sharp(data, { raw: { width: size, height: size, channels } })
    .png()
    .toBuffer()

export async function pixels(image, size, channels = 3) {
  const input = sharp(image)
  const { data, info } = await (channels === 4 ? input.ensureAlpha() : input.removeAlpha())
    .raw()
    .toBuffer({ resolveWithObject: true })
  if (info.width !== size || info.height !== size || info.channels !== channels)
    throw Error('Размер или каналы исходного атласа изменились. Проверьте маски.')
  return data
}

// Общий лист маркировок. Бортовой индекс на нём не входит в фирменную графику.
export async function markings(image) {
  const rgba = await pixels(image, 1024, 4)
  for (let y = 832; y < 964; y++) rgba.fill(0, 4 * (1024 * y + 407), 4 * (1024 * y + 660))
  return rgba
}

// Разложение края печати на фон и краску. Не меняем белый, жёлтый, чёрный и альфа-канал.
export function tint(data, at, source) {
  const chroma = data[at + 1] - Math.max(data[at], data[at + 2])
  if (chroma <= 0) return 0
  const coverage = Math.min(1, chroma / (source[1] - Math.max(source[0], source[2])))
  for (let c = 0; c < 3; c++)
    data[at + c] = Math.max(
      0,
      Math.min(255, Math.round(data[at + c] + coverage * (patrol.sRGB[c] - source[c]))),
    )
  return coverage
}

// Один линейный тексель соответствует четырём цветным, включая сглаженные края.
export function coverageMap(mask, size) {
  const result = new Uint8Array(size * size)
  for (let i = 0; i < result.length; i++) {
    const j = 4 * i - 2 * (i % size)
    result[i] = Math.round(
      (mask[j] + mask[j + 1] + mask[j + 2 * size] + mask[j + 2 * size + 1]) / 4,
    )
  }
  return result
}

// Для плёнки без донорского рельефа. Тонкий слой печати поверх винила.
// Градиент вдоль строки идёт вправо, вдоль столбца вниз (OpenGL +Y).
export function filmMaps(coverage, size) {
  const normal = Buffer.alloc(3 * size * size),
    orm = Buffer.alloc(normal.length)
  for (let i = 0; i < coverage.length; i++) {
    const j = 3 * i,
      x = i % size,
      k = coverage[i] / 255
    const dx = coverage[x === 0 ? i : i - 1] - coverage[x === size - 1 ? i : i + 1]
    const dy =
      coverage[i >= coverage.length - size ? i : i + size] - coverage[i < size ? i : i - size]
    normal[j] = 128 - Math.round((4 * dx) / 255)
    normal[j + 1] = 128 - Math.round((4 * dy) / 255)
    normal[j + 2] = 255
    orm[j] = 255
    orm[j + 1] = Math.round(68 + (patrol.vinylORM[1] - 68) * k)
    orm[j + 2] = Math.round(patrol.vinylORM[2] * k)
  }
  return { orm, normal }
}
