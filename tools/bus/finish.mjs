import sharp from 'sharp'
import * as T from 'three'
import { KHRMaterialsClearcoat } from '@gltf-transform/extensions'
import { coverageMap, filmMaps, pixels, plate, patrol } from '../materials/vinyl.mjs'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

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
    rgb = Buffer.alloc(3 * n * n),
    mask = new Uint8Array(n * n)
  const yellow = [255, 212, 16],
    dark = [33, 34, 38],
    grey = [132, 131, 134]
  for (let i = 0; i < mask.length; i++) {
    const u = i % n,
      v = Math.floor(i / n)
    const s = v < 384 ? 1 : -1
    const z = s * (0.25 - ((u - 1024) * 14) / 2048)
    const y = 2.56 - ((v % 384) * 2.625) / 384
    const arch = Math.min(...w.axles.map((a) => Math.abs(a - z)))
    const green = 0.81 + 0.52 * T.MathUtils.smoothstep(0.85 - arch, 0, 0.26)
    const chevron = (a) => (Math.floor((a + y * 0.84) * 8) % 2 === 0 ? yellow : dark)
    let color = y < 0.605 ? chevron(z) : y < green ? patrol.sRGB : grey
    if (v >= 768)
      color = v < 852 ? chevron(Math.abs(u - 1024) * 0.0068) : v < 948 ? patrol.sRGB : grey
    let height = color === grey ? 0 : color === patrol.sRGB ? 130 : 196
    if (v < 768) {
      const print = (left, top, width, heightPx, x0, y0, dx, dy) => {
        const x = (u - left) / width,
          b = ((v % 384) - top) / heightPx
        if (x < 0 || x >= 1 || b < 0 || b >= 1) return
        const at = 4 * ((y0 + Math.floor(b * dy)) * 1024 + x0 + Math.floor(x * dx))
        const alpha = ink[at + 3] / 255
        color = color.map((c, k) => Math.round(c + (ink[at + k] - c) * alpha))
        height += alpha * 240
      }
      print(s > 0 ? 642 : 455, 82, 915, 91, 24, 441, 984, 123)
      print(s > 0 ? 1590 : 328, 62, 88, 102, 488, 742, 144, 210)
    }
    mask[i] = height
    rgb.set(color, 3 * i)
  }
  const small = coverageMap(mask, n / 2)
  const { normal, orm } = filmMaps(small, n / 2)
  for (let i = 0; i < (n * n) / 8; i++) {
    if (small[i] === 0) orm.set([255, 89, 82], 3 * i)
    if (i < n * 192) {
      const y = 2.56 - ((Math.floor(i / 1024) % 192) * 2.625) / 192
      orm[3 * i] = 255 - Math.round(64 * Math.max(0, 1 - Math.abs(y - 1.42) * 28))
    }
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
  const vinyl = w
    .surface('MAN • #51BC33', 1, 1)
    .setBaseColorTexture(texture('MAN base', await png(rgb, n)))
    .setNormalTexture(texture('MAN normal', await png(normal, n / 2)))
    .setMetallicRoughnessTexture(packed)
    .setOcclusionTexture(packed)
    .setExtension('KHR_materials_clearcoat', coat)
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
      const u = band ? 0.5 + p.getX(i) / 14 : 0.5 + (0.25 - s * p.getZ(i)) / 14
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
      if (Math.abs(band ? n.z : n.x) > 0.25) continue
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
}
