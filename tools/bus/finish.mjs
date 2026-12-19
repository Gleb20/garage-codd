import sharp from 'sharp'
import * as T from 'three'
import { KHRMaterialsClearcoat } from '@gltf-transform/extensions'
import { coverageMap, filmMaps, pixels, plate, patrol } from '../materials/vinyl.mjs'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

export const anthracite = 0x3d4142

// У правого и левого бортов свои полосы UV. Надпись должна продолжаться
// на подвижной двери, а шевроны идут от носа к корме.
export async function finishBus(w, source) {
  const logo = source
    .listTextures()
    .find((t) => t.getName() === 'Transparent')
    .getImage()
  const ink = await pixels(logo, 1024, 4)
  const texture = (name, image) =>
    w.doc.createTexture(name).setMimeType('image/png').setImage(image)
  const n = 2048,
    step = 14 / n
  const rgb = Buffer.alloc((3 * n * n) / 2)
  const mask = new Uint8Array(n * n)
  const yellow = [255, 220, 12],
    dark = [20, 23, 25]
  const grey = [anthracite >> 16, (anthracite >> 8) & 255, anthracite & 255]
  const [front, middle, last] = w.axles
  const corner = 0.359
  const nose = 6.841 + 1.275 + corner / 3
  const blend = (a, b, f) => a.map((v, k) => Math.round(v + f * (b[k] - v)))
  const smooth = T.MathUtils.smoothstep

  // Шаг по горизонтали снят между арками. Наклон одинаков в координатах
  // машины на обоих бортах, на задней накладке вершина смотрит вниз.
  function stripe(distance) {
    const t = T.MathUtils.euclideanModulo(distance / 0.092, 2)
    const f = T.MathUtils.clamp((0.5 - Math.abs(t - 1)) * 11 + 0.5, 0, 1)
    return f === 0 ? dark : f === 1 ? yellow : blend(dark, yellow, f)
  }
  for (let u = 0; u < n; u++) {
    const x = (u + 0.5 - n / 2) * step
    for (const s of [-1, 1]) {
      const z = -s * x
      // На спаренной паре арок плёнка не опускается до поясной линии.
      const rise = Math.max(
        smooth(0.94 - Math.abs(z - front), 0, 0.46),
        smooth(z, middle - 0.91, middle - 0.49) * (1 - smooth(z, last + 0.59, last + 1.02)),
        smooth(z, 5.93, 6.53),
      )
      const notch = 1 - smooth(Math.abs(z - (middle + last) / 2), 0, 0.205)
      const limit = 0.794 + 0.56 * rise - 0.235 * notch
      const stripTop = 0.574 + 0.015 * smooth(z, -6.63, -6.23)
      const base = s > 0 ? 0 : 384
      for (let row = 0; row < 384; row++) {
        const y = 2.56 - (row + 0.5) * step,
          i = (base + row) * n + u
        let color = grey
        if (y < stripTop) {
          color = stripe(z + y)
          mask[i] = 196
        } else if (y < limit + step / 2) {
          const f = T.MathUtils.clamp((limit - y) / step + 0.5, 0, 1)
          color = blend(color, patrol.sRGB, f)
          mask[i] = Math.round(130 * f)
        }
        rgb.set(color, 3 * i)
      }
    }
    for (let row = 768; row < 1024; row++) {
      const i = row * n + u
      const back = row >= 840
      const y = 1.05 - ((row + 0.5) / 1024 - (back ? 0.803 : 0.751)) * 14
      const color = row >= 877 ? patrol.sRGB : stripe(Math.abs(x) + (back ? -y : y - nose))
      mask[i] = row >= 877 ? 130 : 196
      rgb.set(color, 3 * i)
    }
  }

  // Две строки выровнены по краю, ближайшему к носу. Левый борт несёт
  // герб Москвы, правый — знак ЦОДД. Оба центрированы над передней осью.
  // Шильдик Lion’s Coach. Контур нужен, чтобы мелкий текст воспроизводился
  // одинаково без системных шрифтов в локальной сборке и CI.
  const coach =
    Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="216" height="24" viewBox="0 0 54 6">
    <path transform="translate(2 0) skewX(-15)" fill="none" stroke="#e8ebee" stroke-width="1.2"
      d="M.6 0v5h3 M5.5 0v1 M5.5 2v3.5 M8 2h3v3H8z M13 5.5V2h3v3.5 M18 2l.6-2 M23 2h-3v1.5h3V5h-3
         M31 .6h-3.5V5H31 M32.5 2h3v3h-3z M37.5 2H41v3h-3.5V3.5H41 M46 2h-3v3h3 M48 0v5.5 M48 2h3v3.5"/>
  </svg>`)
  async function print(side, z, y, width, height, [left, top, dx, dy] = []) {
    const cols = Math.round(width / step),
      rows = Math.round(height / step)
    const mark = dx
      ? sharp(ink, { raw: { width: 1024, height: 1024, channels: 4 } }).extract({
          left,
          top,
          width: dx,
          height: dy,
        })
      : sharp(coach)
    const rgba = await mark.resize(cols, rows, { fit: 'fill' }).raw().toBuffer()
    const first = Math.round(n / 2 + (-side * z) / step - cols / 2)
    const line = (side > 0 ? 0 : 384) + Math.round((2.56 - y) / step)
    for (let r = 0; r < rows; r++)
      for (let c = 0; c < cols; c++) {
        const i = (r + line) * n + c + first,
          k = 4 * (r * cols + c)
        const alpha = rgba[k + 3] / 255
        if (!alpha) continue
        for (let a = 0; a < 3; a++)
          rgb[3 * i + a] = Math.round(rgb[3 * i + a] * (1 - alpha) + rgba[k + a] * alpha)
        mask[i] = Math.round(240 * alpha)
      }
  }
  for (const s of [-1, 1]) {
    await print(s, front - 0.336, 2.184, 0.365, 0.041)
    await print(s, -0.595, 2.158, 6.13, 0.359, [25, 460, 959, 59])
    await print(s, -2.047, 1.729, 3.226, 0.229, [535, 519, 448, 33])
  }
  await print(1, front, 2.09, 0.366, 0.612, [499, 764, 96, 157])
  await print(-1, front, 2.069, 0.458, 0.555, [260, 142, 129, 152])

  const small = coverageMap(mask, n / 2)
  const { normal, orm } = filmMaps(small, n / 2)
  const recessWidth = 0.089
  for (let i = 0; i < (n * n) / 8; i++) {
    orm.set([255, small[i] === 0 ? 172 : small[i] < 170 ? 102 : 66, 4], 3 * i)
    if (i >= n * 192) continue
    const row = Math.floor(i / 1024),
      s = row < 192 ? 1 : -1
    const y = 2.56 - ((row % 192) + 0.5) * 2 * step
    const z = -s * ((i % 1024) + 0.5 - 512) * 2 * step
    // Под стыком плёнка следует впадине глубиной около 3 мм.
    // Производная sin² даёт плавный переход от плоскости к обеим кромкам.
    const t = (y - 1.325) / recessWidth
    if (t > 0 && t < 1) {
      const tilt = ((Math.PI * 0.003) / recessWidth) * Math.sin(2 * Math.PI * t)
      const scale = 127.5 / Math.hypot(1, tilt)
      normal[3 * i + 1] += Math.round(tilt * scale)
      normal[3 * i + 2] = Math.round(127.5 + scale)
    }
    // Отбортовка проходит по хорде над колесом и сходит на нет по краям.
    const d = Math.min(Math.abs(front - z), Math.abs(middle - z), Math.abs(last - z))
    if (d > 0.59 || y < 0.94 || y > 1.26) continue
    const slope = smooth(d, 0.285, 0.381)
    const seam = 1.201 - 0.815 * Math.max(0, d - 0.331)
    const delta = seam - y
    const fade = 1 - smooth(d, 0.42, 0.59)
    orm[i * 3] -= Math.round(132 * fade * (1 - smooth(Math.abs(delta), 0, 0.026)))
    const ramp = fade * smooth(delta, -0.018, 0.006) * (1 - smooth(delta, 0.012, 0.097))
    normal[i * 3 + 1] += Math.round(66 * ramp)
    normal[i * 3 + 2] -= Math.round(19 * ramp)
    normal[i * 3] -= Math.round(
      44 *
        ramp *
        slope *
        s *
        Math.sign(z - (z < 0 ? front : z < (middle + last) / 2 ? middle : last)),
    )
  }
  const png = (data, width) =>
    sharp(data.subarray(0, (width * width * 3) / 2), {
      raw: { width, height: width / 2, channels: 3 },
    })
      .png()
      .toBuffer()
  const packed = texture('MAN ORM', await png(orm, n / 2))
  const coat = w.doc
    .createExtension(KHRMaterialsClearcoat)
    .createClearcoat()
    .setClearcoatFactor(patrol.clearcoat.clearcoatFactor)
    .setClearcoatRoughnessFactor(patrol.clearcoat.clearcoatRoughnessFactor)
  w.gloss.setExtension('KHR_materials_clearcoat', coat)
  const vinyl = w
    .surface('MAN • #51BC33', 1, 1)
    .setBaseColorTexture(texture('MAN base', await png(rgb, n)))
    .setNormalTexture(texture('MAN normal', await png(normal, n / 2)))
    .setMetallicRoughnessTexture(packed)
    .setOcclusionTexture(packed)
  const mats = new Map()
  w.batch = (node, m, g) => {
    if (!mats.has(node)) mats.set(node, new Map())
    const list = mats.get(node)
    if (!list.has(m)) list.set(m, [])
    list.get(m).push(g.index ? g.toNonIndexed() : g)
  }
  w.finish = () => {
    for (const [node, list] of mats) {
      if (!node.getMesh()) node.setMesh(w.doc.createMesh(node.getName() + 'Panels'))
      for (const [m, faces] of list) w.emit(node.getMesh(), mergeGeometries(faces), m)
    }
  }
  w.skin = (node, g, s, band = 0) => {
    if (g.index) g = g.toNonIndexed()
    const { position: p, uv } = g.attributes
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i),
        z = p.getZ(i)
      // На скруглении переднего бампера добавка к длине дуги
      // постепенно меняет направление развёртки с X на Z.
      let wrap = 0
      if (band === 0.751) wrap = Math.sign(x) * ((z + 7.2) ** 3 / (3 * corner ** 2))
      if (band === 0.803)
        wrap = Math.sign(x) * smooth(Math.abs(x), 0.84, 1.01) * Math.max(0, 7.15 - z)
      const u = 0.5 + (band ? x + wrap : -s * z) / 14
      const v = band
        ? band + (1.05 - p.getY(i)) / 14
        : ((s > 0 ? 0 : 384) + ((2.56 - p.getY(i)) * 384) / 2.625) / 1024
      uv.setXY(i, u, v)
    }
    // Торцы и откосы арок разворачиваются по двум длинным осям
    // треугольника, чтобы касательные на кромках не схлопывались.
    const a = new T.Vector3(),
      b = new T.Vector3(),
      c = new T.Vector3()
    for (let i = 0; i < p.count; i += 3) {
      a.fromBufferAttribute(p, i)
      b.fromBufferAttribute(p, i + 1).sub(a)
      c.fromBufferAttribute(p, i + 2).sub(a)
      const n = b.clone().cross(c).normalize()
      if (band === 0.751 || band === 0.803 || Math.abs(band ? n.z : n.x) > 0.25) continue
      const u = uv.getX(i),
        v = uv.getY(i),
        l = b.length()
      b.normalize()
      uv.setXY(i + 1, u + l / 64, v)
      uv.setXY(i + 2, u + c.dot(b) / 64, v + c.dot(n.cross(b)) / 32)
    }
    w.batch(node, vinyl, g)
  }
  const badges = w
    .surface('Эмблемы', 0.27, 0.26)
    .setBaseColorTexture(texture('Эмблемы MAN', logo))
    .setAlphaMode('MASK')
  const label = w
    .surface('Plate • ЦОДД', 0.34, 0.05)
    .setBaseColorTexture(texture('ЦОДД', await plate()))
  w.print = (node, pos, width, angle, rect) => {
    const [x, y, a, b] = rect || [0, 0, 1024, 224]
    const g = new T.PlaneGeometry(width, (width * b) / a).rotateY(angle).translate(...pos)
    const uv = g.attributes.uv
    for (let i = 0; i < 4; i++)
      uv.setXY(i, (x + a * uv.getX(i)) / 1024, (y + b * (1 - uv.getY(i))) / (rect ? 1024 : 224))
    w.batch(node, rect ? badges : label, g)
  }
  // Центр надписи на листе (244, 643.5). Размер области сохраняет пропорции шильдиков.
  w.printMan = (node, pos, width, angle) => w.print(node, pos, width, angle, [78.5, 605, 331, 77])
}
