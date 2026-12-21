import sharp from 'sharp'
import * as T from 'three'
import { png, filmMaps, patrol } from '../materials/vinyl.mjs'

// Знак, волны, дисплей и фактура звеньев взяты с листа именно велосипеда.
export async function maps(w, source) {
  const { doc, surface } = w
  async function mapped(name, size, base, normal, orm) {
    const put = async (tag, data) =>
      doc
        .createTexture(name + tag)
        .setMimeType('image/png')
        .setImage(await png(data, size, data.length / size ** 2))
    const packed = await put(' ORM', orm)
    return surface(name, 1, 1)
      .setBaseColorTexture(await put(' Color', base))
      .setNormalTexture(await put(' Normal', normal))
      .setOcclusionTexture(packed)
      .setMetallicRoughnessTexture(packed)
  }
  const pixels = await sharp(
    source
      .listTextures()
      .find((t) => t.getURI() === 'Textures.png')
      .getImage(),
  )
    .ensureAlpha()
    .raw()
    .toBuffer()
  // Контуры надписей переключателя блокировки без зависимости от системных шрифтов.
  const dial =
    Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120" viewBox="0 0 120 120">
 <g stroke="white" fill="none" stroke-width="2.4" transform="translate(0 120) rotate(-90)">
 <path d="M37 24h7v10h-7z M49 35V24h7v6h-7 M68 24h-7v10h7 M61 29h6 M73 35V24l8 10V23 M33 40q27 10 54 0"/>
 <path d="M38 85v10h7 M50 85h7v10h-7z M69 85h-7v10h7 M74 84v12 M81 84l-7 6 7 6 M33 79q27 -10 54 0"/></g></svg>`)
  const label = await sharp(dial).ensureAlpha().raw().toBuffer()
  for (let i = 0; i < 120; i++)
    label.copy(pixels, 4 * ((51 + i) * 1024 + 265), 480 * i, 480 * (i + 1))
  const mask = new Uint8Array(1024 ** 2)
  for (let i = 0; i < mask.length; i++) {
    const j = i * 4
    if (pixels[j + 1] > Math.max(pixels[j], pixels[j + 2]) + 15) pixels.set(patrol.sRGB, j)
    mask[i] = pixels[j + 3]
  }
  const { normal, orm } = filmMaps(mask, 1024)
  for (let i = 0; i < mask.length; i++) {
    orm[3 * i] -= Math.round(0.09 * Math.abs(mask[i] - (mask[i - 1] ?? 0)))
    orm[3 * i + 1] += 42
  }
  const film = (await mapped('Gelbert', 1024, pixels, normal, orm))
    .setAlphaMode('MASK')
    .setAlphaCutoff(0.35)
  w.sticker = (node, g, [x, y, width, height]) => {
    const uv = g.attributes.uv
    for (let i = 0; i < uv.count; i++)
      uv.setXY(i, (x + width * uv.getX(i)) / 560, (y + height * (1 - uv.getY(i))) / 560)
    w.emit(node, g, film)
  }
  const size = 256
  // Бесшовный раппорт. Фаска шашек и валиков также определяет нормаль и окклюзию.
  for (const chain of [true, false]) {
    const h = new Float32Array(size ** 2),
      color = Buffer.alloc(h.length * 3),
      n = Buffer.alloc(color.length),
      o = Buffer.alloc(color.length)
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        const i = y * size + x,
          u = x / size,
          v = y / size
        if (chain) {
          const d = Math.hypot(u - 0.5, v - 0.5)
          h[i] =
            d < 0.16
              ? 3
              : d < 0.22
                ? 0
                : Math.abs(v - 0.5) < 0.29 + 0.12 * Math.sin(Math.PI * u)
                  ? 1.6
                  : -1
        } else {
          const row = Math.floor(v * 4),
            a = Math.abs(((u * 4 + row * 0.5) % 1) - 0.5),
            b = Math.abs(((v * 4) % 1) - 0.5)
          h[i] = Math.max(0, Math.min(3, (0.415 - Math.max(a, b, a * 0.6 + b * 0.6)) * 28))
        }
      }
    for (let i = 0; i < h.length; i++) {
      const dx = h[(i & ~255) | ((i - 1) & 255)] - h[(i & ~255) | ((i + 1) & 255)],
        dy = h[(i + 256) & 65535] - h[(i - 256) & 65535]
      const vec = new T.Vector3(dx, dy, 2).normalize(),
        k = chain ? 47 + 34 * h[i] : 25 + 2 * h[i]
      color.set([k, k + 2, k + 5], 3 * i)
      if (chain) o.set([210 + 14 * h[i], 97, 167], 3 * i)
      else o.set([149 + 35 * h[i], 226 - 14 * h[i], 0], 3 * i)
      n.set(
        vec.toArray().map((a) => Math.round(127.5 * (1 + a))),
        3 * i,
      )
    }
    w[chain ? 'links' : 'tread'] = await mapped(chain ? 'Links' : 'Tread', size, color, n, o)
  }
}
