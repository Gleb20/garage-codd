import { chainFinish } from './chain.mjs'
import sharp from 'sharp'
import { KHRMaterialsClearcoat } from '@gltf-transform/extensions'
import { filmMaps, patrol, plate, png } from '../materials/vinyl.mjs'

// В FrontLight отражатели занимают x=283…736, y=478…730.
// Оставляем минимум 27 пикселей исходника по краям для фильтрации.
export const opticsCrop = { left: 256, top: 448, width: 512, height: 320 }

export async function maps(w, source) {
  const { doc, surface } = w
  const texture = (name, image) => doc.createTexture(name).setMimeType('image/png').setImage(image)
  const image = (name) =>
    sharp(
      source
        .listTextures()
        .find((t) => t.getURI() === name + '.webp')
        .getImage(),
    )
  const coat = doc
    .createExtension(KHRMaterialsClearcoat)
    .createClearcoat()
    .setClearcoatFactor(0.76)
    .setClearcoatRoughnessFactor(0.14)
  const pbr = async (m, name, size, color, normal, orm) => {
    const packed = texture(name + ' ORM', await png(orm, size))
    return m
      .setBaseColorTexture(texture(name, await png(color, size, color.length / size ** 2)))
      .setNormalTexture(texture(name + ' Normal', await png(normal, size)))
      .setOcclusionTexture(packed)
      .setMetallicRoughnessTexture(packed)
  }
  for (const [key, name] of [
    ['print', 'Logos_1'],
    ['mark', 'Logo_Glass_Front'],
  ]) {
    const size = key === 'print' ? 1024 : 256
    const data = await image(name)
        .ensureAlpha()
        .resize(size, size, { fit: 'fill' })
        .raw()
        .toBuffer(),
      mask = new Uint8Array(size * size)
    for (let i = 0; i < mask.length; i++) {
      const j = 4 * i
      if (data[j + 1] > Math.max(data[j], data[j + 2]) + 15) data.set(patrol.sRGB, j)
      mask[i] = Math.round(data[j + 3] * (1 - data[j] / 255))
    }
    const { normal, orm } = filmMaps(mask, size)
    for (let j = 3; j < orm.length - 3; j += 3)
      orm[j] -= Math.round(Math.abs(mask[j / 3 + 1] - mask[j / 3 - 1]) * 0.09)
    w[key] = await pbr(
      surface(name, 1, 1).setAlphaMode('MASK').setAlphaCutoff(0.35),
      name,
      size,
      data,
      normal,
      orm,
    )
  }
  // Один атлас. На баке рисунок под лаком, на алюминиевых кофрах — печать.
  w.tank = w.print
    .clone()
    .setName('CFMOTO • Tank vinyl')
    .setExtension('KHR_materials_clearcoat', coat)
  w.lime = surface('Patrol • #51BC33', 0.21, 0.04).setExtension('KHR_materials_clearcoat', coat)
  w.head = surface('Reflectors', 0.19, 0.33).setBaseColorTexture(
    texture(
      'Optics',
      await image('FrontLight')
        .extract(opticsCrop)
        .png({ compressionLevel: 9, adaptiveFiltering: true })
        .toBuffer(),
    ),
  )
  w.details = surface('Controls', 0.34, 0.35).setBaseColorTexture(
    texture('Instruments', await image('Textures').resize(1024).png().toBuffer()),
  )
  w.label = surface('Plate • ЦОДД', 0.32, 0.08).setBaseColorTexture(
    texture(
      'ЦОДД',
      await sharp(await plate())
        .extend({ top: 215, bottom: 215, background: '#f4f6fa' })
        .png()
        .toBuffer(),
    ),
  )
  const size = 512
  const leather = async (name) =>
    image('BlackLeather_' + name)
      .removeAlpha()
      .resize(size)
      .raw()
      .toBuffer()
  const rough = await leather('R')
  for (let j = 0; j < rough.length; j += 3)
    rough.set([255, Math.min(245, 120 + rough[j + 1] * 0.45), 0], j)
  w.seat = await pbr(
    surface('Saddle', 1, 1),
    'Leather',
    size,
    await leather('D_Base'),
    await leather('N'),
    rough,
  )
  // Два чередующихся блока протектора. Поперечные канавки уходят в плечо.
  const color = Buffer.alloc(3 * size * size),
    orm = Buffer.alloc(color.length),
    normal = Buffer.alloc(color.length),
    height = new Float32Array(size * size)
  for (let i = 0; i < height.length; i++) {
    const u = (i % size) / size,
      v = Math.floor(i / size) / size,
      x = Math.abs(2 * v - 1)
    const wave = u * 2 + (v < 0.5 ? 0.5 : 0) - x * 0.72 - 0.055 * Math.sin(x * 11)
    const groove =
      Math.max(0, 1 - Math.abs(wave - Math.round(wave)) * 16) *
      Math.min(1, Math.max(0, (0.72 - x) * 40))
    const bead = x > 0.8 && Math.abs(x - 0.86) < 0.011
    const ledge = bead ? 0.22 : 0
    height[i] = ledge - groove
    const c = 39 - 20 * groove + ledge * 29 + 4 * Math.cos(x * 7)
    color.set([c, c + 1, c + 3], 3 * i)
    orm.set([255 - 140 * groove, 173 + 45 * groove + 34 * x * x - 36 * ledge, 0], 3 * i)
  }
  for (let i = 0; i < height.length; i++) {
    const dx =
      (height[i % size ? i - 1 : i + size - 1] - height[(i + 1) % size ? i + 1 : i - size + 1]) * 5
    const dy = ((height[i + size] || 0) - (height[i - size] || 0)) * 4
    const k = 127 / Math.hypot(dx, dy, 1)
    normal.set([128 + k * dx, 128 + k * dy, 128 + k], 3 * i)
  }
  w.chain = await chainFinish(surface, pbr)
  w.rubber = await pbr(surface('Trail', 1, 1), 'Trail', size, color, normal, orm)
}
