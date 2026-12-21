import { KHRMaterialsClearcoat } from '@gltf-transform/extensions'
import { PlaneGeometry } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import {
  coverageMap,
  laminatedFilm,
  recess,
  markings,
  patrol,
  pixels,
  plate,
  png,
  tint,
  warningTape,
} from '../materials/vinyl.mjs'

// Изменяется только документ конверсии в памяти. Сохраняем исходные UV обоих кузовов.
export async function finish(out, root, truck) {
  const source = (name) => root.listTextures().find((t) => t.getName() === name)
  const replace = (texture, image) => texture.setImage(image).setMimeType('image/png')
  const texture = (name, image) => replace(out.createTexture(name), image)
  const mask = new Uint8Array(1024 * 1024)
  if (truck) {
    // Прозрачный оригинал графики совпадает с раскладкой JPEG, без зелёной каймы JPEG.
    const sheet = source('Transparent_png')
    const ink = await markings(sheet.getImage())
    // Задние шевроны по фотографии, повтор с общим центром на двух створках.
    for (let y = 436; y <= 504; y++)
      for (let x = 23; x <= 411; x++) {
        const red = (Math.abs(x - 216) + 3.36 * (502 - y)) % 79 < 39
        ink.set(red ? [222, 34, 32, 255] : [255, 177, 20, 255], 4 * (y * 1024 + x))
      }
    const body = Buffer.alloc(3 * mask.length)
    for (let i = 0; i < mask.length; i++) {
      const a = ink[4 * i + 3] / 255
      mask[i] = 255 - ink[4 * i + 3]
      for (let c = 0; c < 3; c++)
        body[3 * i + c] = Math.round(ink[4 * i + c] * a + patrol.sRGB[c] * (1 - a))
    }
    replace(sheet, await png(ink, 1024, 4))
    replace(source('Zelenka_CODD'), await png(body, 1024))
    // Неиспользуемый цифровой индекс старой кабины между приборами и решёткой.
    const dash = source('Textures')
    const rgb = await pixels(dash.getImage(), 512)
    for (let y = 112; y < 176; y++) rgb.fill(0, 3 * (y * 512 + 160), 3 * (y * 512 + 312))
    replace(dash, await png(rgb, 512))
  } else {
    const sheet = source('Zelenka')
    const data = await pixels(sheet.getImage(), 1024, 4)
    warningTape(data, 4, 908, 949, 910, 948)
    const green = [0, 210, 0]
    for (let i = 0; i < mask.length; i++) {
      const j = 4 * i
      mask[i] = Math.round(255 * tint(data, j, green))
      // Белая эмблема на стекле использует тот же лист. Белый вылет под альфой.
      if (data[j + 3] === 0 && i % 1024 < 288 && i >= 50 * 1024 && i < 366 * 1024)
        data.fill(255, j, j + 3)
    }
    replace(sheet, await png(data, 1024, 4))
  }
  const maps = laminatedFilm(coverageMap(mask, 512), 512)
  if (truck) {
    // Продолжение трёх вертикальных уплотнений под шевронами.
    // Метровые координаты и проекция совпадают с chevron в kamaz/body.
    for (const z of [-0.413, 0.299, 1.011]) {
      const centre = (26 + (z + 1.24) * 158) / 2
      const depth = (x) => Math.max(0, 1 - Math.abs(x + 0.5 - centre) / 3.5)
      for (let y = 218; y < 252; y++)
        for (let x = Math.floor(centre) - 4; x <= centre + 4; x++) recess(maps, 512, x, y, depth)
    }
  } else {
    // Полость шва крышки в UV. Затенение кромки не переносится на гнездо.
    const film = await pixels(source('Zelenka').getImage(), 1024, 4)
    const groove = new Float32Array(512 * 512)
    for (let y = 141; y < 211; y++)
      for (let x = 299; x < 420; x++) {
        let shadow = 0
        for (let j = -4; j <= 4; j++)
          for (let i = -4; i <= 4; i++) {
            const green = film[4 * ((2 * y + j) * 1024 + 2 * x + i) + 1]
            const cavity = Math.max(0, 1 - green / 145)
            shadow = Math.max(shadow, cavity * Math.max(0, 1 - Math.hypot(i, j) / 5))
          }
        groove[512 * y + x] = shadow
      }
    const depth = (x, y) => groove[512 * y + x]
    for (let y = 141; y < 211; y++) for (let x = 299; x < 420; x++) recess(maps, 512, x, y, depth)
  }
  const normal = texture('Vinyl normal', await png(maps.normal, 512))
  const orm = texture('Vinyl ORM', await png(maps.orm, 512))
  const coat = out
    .createExtension(KHRMaterialsClearcoat)
    .createClearcoat()
    .setClearcoatFactor(patrol.clearcoat.clearcoatFactor)
    .setClearcoatRoughnessFactor(patrol.clearcoat.clearcoatRoughnessFactor)
  const label = out
    .createMaterial('Plate • ЦОДД')
    .setBaseColorTexture(texture('ЦОДД', await plate()))
    .setMetallicFactor(patrol.plate.metallicFactor)
    .setRoughnessFactor(patrol.plate.roughnessFactor)
  return {
    vinyl(m) {
      m.setMetallicFactor(1)
        .setRoughnessFactor(1)
        .setNormalTexture(normal)
        .setMetallicRoughnessTexture(orm)
        .setOcclusionTexture(orm)
        .setExtension('KHR_materials_clearcoat', coat)
    },
    label,
  }
}

// Лицевые накладки в метрах. Спереди КамАЗа крюк остаётся свободен.
export function plates(truck) {
  const locations = truck
    ? [
        [-0.04, 1.064, -3.69208, 0.396],
        [-0.03, 0.66, 3.76808, 0.48],
      ]
    : [
        [0, 0.456, -2.208, 0.43],
        [0, 0.507, 2.108, 0.408],
      ]
  return mergeGeometries(
    locations.map(([x, y, z, width]) => {
      const face = new PlaneGeometry(width, (width * 224) / 1024)
      const uv = face.attributes.uv
      for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i))
      if (z < 0) face.rotateY(Math.PI)
      return face.translate(x, y, z)
    }),
  )
}
