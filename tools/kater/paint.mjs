import sharp from 'sharp'
import { warningTape } from '../materials/vinyl.mjs'

// Отдельная высота для тиснения листа и кромок печати. Каналы ORM линейные.
export async function coating(doc, source, deck) {
  const size = deck ? 512 : 1024
  const rgb = await sharp(source.getImage()).resize(size, size).removeAlpha().raw().toBuffer()
  if (!deck) warningTape(rgb, 3, 928, 1023, 937, 1017)
  const normal = Buffer.alloc(rgb.length),
    orm = Buffer.alloc(rgb.length),
    height = new Float32Array(size * size)
  for (let p = 0; p < height.length; p++) {
    const j = p * 3,
      r = rgb[j],
      g = rgb[j + 1],
      b = rgb[j + 2]
    const green = p < 928 * size && g > r + 2 && g > b
    if (deck) {
      // Светотень скана убираем из альбедо, рельеф восстанавливаем из полос проката.
      const x = p % size,
        y = Math.floor(p / size)
      const u = (x + y) / 32,
        v = (x - y) / 32
      function ridge(u, v) {
        return Math.max(0, 1 - ((u - Math.round(u)) / 0.1) ** 2 - ((v - Math.round(v)) / 0.43) ** 2)
      }
      height[p] = Math.sqrt(Math.max(ridge(u, v), ridge(v + 0.5, u + 0.5))) + 0.09 * (r / 255)
      rgb.set([171 + (r >> 4), 178 + (g >> 4), 183 + (b >> 4)], j)
    } else if (p >= 928 * size) {
      height[p] = ((r - 21) / 234) * 0.12
    } else if (green) {
      const f = r / 255
      rgb.set([81 + 174 * f, 188 + 67 * f, 51 + 204 * f], j)
      height[p] = f * 0.12
    } else {
      if (r < 42 && g < 42 && b < 42) rgb.set([21 + r, 32 + g, 39 + b], j)
      height[p] = r / 1900
    }
    orm.set([255, deck ? 146 : green ? 59 : 82, deck ? 211 : 0], j)
  }
  const at = (x, y) => height[((y + size) % size) * size + ((x + size) % size)]
  for (let p = 0; p < height.length; p++) {
    const x = p % size,
      y = Math.floor(p / size)
    const a = at(x - 1, y) - at(x + 1, y),
      b = at(x, y + 1) - at(x, y - 1),
      k = 126 / Math.hypot(a, b, 1)
    normal.set([128 + a * k, 128 + b * k, 128 + k], 3 * p)
    const h = height[p]
    orm[3 * p] -= Math.max(
      0,
      (at(x + 1, y) + at(x - 1, y) + at(x, y + 1) + at(x, y - 1) - 4 * h) * (deck ? 36 : 21),
    )
    orm[3 * p + 1] -= Math.round(h * (deck ? 61 : 41))
  }
  const name = deck ? 'Настил' : 'Водный патруль'
  async function map(data, kind) {
    const image = await sharp(data, { raw: { width: size, height: size, channels: 3 } })
      .png()
      .toBuffer()
    return doc
      .createTexture(name + ' ' + kind)
      .setMimeType('image/png')
      .setImage(image)
  }
  const data = await map(orm, 'ORM')
  return doc
    .createMaterial(name)
    .setDoubleSided(true)
    .setBaseColorTexture(await map(rgb, 'sRGB'))
    .setNormalTexture(await map(normal, 'Normal'))
    .setOcclusionTexture(data)
    .setMetallicRoughnessTexture(data)
}

// Бесшовные образцы в масштабе детали. Высота нити сглаживается на
// последующих mip-уровнях вместе с альбедо, частоты кратны стороне карты.
export async function upholstery(doc, materials) {
  const size = 256
  for (const [name, base, rough] of [
    ['Fabric', [81, 94, 105], 217],
    ['Lining', [172, 178, 183], 198],
    ['Wood', [184, 129, 86], 123],
    ['Mat', [65, 73, 78], 187],
    ['Teal', [76, 126, 133], 222],
  ]) {
    const count = size * size,
      h = new Float32Array(count),
      rgb = Buffer.alloc(count * 3),
      normal = Buffer.alloc(count * 3),
      orm = Buffer.alloc(count * 3)
    let seed = 202012
    const sin = Math.sin
    for (let i = 0; i < count; i++) {
      const u = i % size,
        v = Math.floor(i / size),
        x = (u * Math.PI) / 128,
        y = (v * Math.PI) / 128
      const noise = (seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5
      let level = 0,
        light = 0
      if (name === 'Wood') {
        const fibre = 12 * x + 0.8 * sin(2 * y + sin(4 * x)) + 0.37 * sin(5 * x + y)
        light =
          0.065 * sin(fibre) +
          0.038 * sin(fibre * 4) +
          0.034 * sin(fibre * 7) +
          0.043 * sin(6 * x + y) +
          0.065 * noise
        level = 0.36 * light
      } else if (name === 'Mat') {
        level = Math.min(1, Math.max(0, 1.5 * (Math.cos(14 * x) * Math.cos(14 * y) + 0.45)))
        light = 0.36 * level + 0.14 * noise
      } else {
        const weave = sin(62 * x + 3 * sin(16 * y)) * sin(62 * y)
        const thread = 0.5 + 0.5 * sin(16 * x + 1.5 * sin(8 * y))
        const jacquard =
          name === 'Fabric' ? thread ** 4 + 0.54 * Math.cos(12 * y + 2 * sin(4 * x)) : 0
        level = 0.18 * weave + 0.18 * jacquard + 0.37 * noise
        light = 0.18 * noise + 0.075 * weave + 0.134 * jacquard
      }
      h[i] = level
      for (let k = 0; k < 3; k++) rgb[3 * i + k] = Math.round(base[k] * (1 + light))
      orm.set([Math.min(255, 235 + level * 19), rough - level * 18, 0], i * 3)
    }
    for (let i = 0; i < count; i++) {
      const j = i % size
      const x = h[i + (j === 0 ? 255 : -1)] - h[i + (j === 255 ? -255 : 1)],
        y = h[(i + size) % count] - h[(i + count - size) % count],
        r = 126 / Math.hypot(x, y, 1.9)
      normal.set([128 + x * r, 128 + y * r, 128 + 1.9 * r], i * 3)
    }
    const map = async (data, kind) =>
      doc
        .createTexture(name + ' ' + kind)
        .setMimeType('image/png')
        .setImage(
          await sharp(data, { raw: { width: size, height: size, channels: 3 } })
            .png()
            .toBuffer(),
        )
    const data = await map(orm, 'ORM')
    materials.set(
      name,
      doc
        .createMaterial(name)
        .setDoubleSided(true)
        .setBaseColorTexture(await map(rgb, 'sRGB'))
        .setNormalTexture(await map(normal, 'Normal'))
        .setOcclusionTexture(data)
        .setMetallicRoughnessTexture(data),
    )
  }
}
