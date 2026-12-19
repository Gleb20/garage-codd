import sharp from 'sharp'

// Отдельная высота для тиснения листа и кромок печати. Каналы ORM линейные.
export async function coating(doc, source, deck) {
  const size = deck ? 512 : 1024
  const rgb = await sharp(source.getImage()).resize(size, size).removeAlpha().raw().toBuffer()
  const normal = Buffer.alloc(rgb.length),
    orm = Buffer.alloc(rgb.length),
    height = new Float32Array(size * size)
  for (let p = 0; p < height.length; p++) {
    const j = p * 3,
      r = rgb[j],
      g = rgb[j + 1],
      b = rgb[j + 2]
    const green = g > r + 2 && g > b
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
    } else if (green) {
      const f = r / 255
      rgb.set([81 + 174 * f, 188 + 67 * f, 51 + 204 * f], j)
      height[p] = f * 0.12
    } else {
      if (r < 42 && g < 42 && b < 42) rgb.set([21 + r, 32 + g, 39 + b], j)
      height[p] = r / 1900
    }
    orm.set([255, deck ? 130 : green ? 67 : 82, deck ? 196 : green ? 19 : 31], j)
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
      (at(x + 1, y) + at(x - 1, y) + at(x, y + 1) + at(x, y - 1) - 4 * h) * 21,
    )
    orm[3 * p + 1] -= Math.round(h * 41)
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
