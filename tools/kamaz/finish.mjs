import { floorPanels } from './body.mjs'
import { PlaneGeometry, Vector3 } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { png } from '../materials/vinyl.mjs'
import sharp from 'sharp'

// В исходной кабине часть треугольников выбирала цвет одной точкой или
// отрезком внутри чистого винила. Даём им невырожденную общую область UV.
export function film(geom, ids) {
  geom.setIndex(ids)
  const sheet = geom.toNonIndexed(),
    uv = sheet.attributes.uv
  let repaired = 0
  for (let j = 0; j < uv.count; j += 3) {
    const a = uv.getX(j),
      b = uv.getY(j)
    if (
      Math.abs(
        (uv.getX(j + 1) - a) * (uv.getY(j + 2) - b) - (uv.getX(j + 2) - a) * (uv.getY(j + 1) - b),
      ) > 1e-12
    )
      continue
    const [a0, b0, c0] = [0, 1, 2].map((k) =>
      new Vector3().fromBufferAttribute(sheet.attributes.position, j + k),
    )
    const face = b0.clone().sub(a0).cross(c0.clone().sub(a0)).normalize()
    const n = face.toArray().map(Math.abs)
    const k = n.indexOf(Math.max(...n)),
      u = (k + 1) % 3,
      v = (k + 2) % 3
    for (let i = 0; i < 3; i++) {
      const point = [a0, b0, c0][i]
      // На срезе перехода в уплотнитель нормаль донора параллельна грани.
      const normal = sheet.attributes.normal
      if (Math.abs(face.dot(new Vector3().fromBufferAttribute(normal, j + i))) < 0.05)
        normal.setXYZ(j + i, face.x, face.y, face.z)
      // Центр чистого винила (512, 896) на атласе 1024², V идёт сверху.
      // При 16 пикселях на метр вся проекция укладывается в квадрат 128².
      uv.setXY(
        j + i,
        (512 + 16 * point.getComponent(u)) / 1024,
        (896 + 16 * point.getComponent(v)) / 1024,
      )
    }
    repaired++
  }
  if (repaired !== 2492) throw Error('Проверьте UV однотонных участков кабины: ' + repaired)
  return sheet
}

export async function finishCabin(w) {
  const map = (name, data) => w.doc.createTexture(name).setMimeType('image/png').setImage(data)
  // Условная схема развязки на навигаторе. Монитор кунга показывает вид на полосы.
  const atlas = await sharp(
    Buffer.from(`<svg width="512" height="512" xmlns="http://www.w3.org/2000/svg">
 <rect width="512" height="512" fill="#263544"/>
 <path d="M56 0H182L143 83H34Z M382 215L512 160V256H361Z" fill="#286751"/>
 <g stroke="#70909f" stroke-width="6" fill="none">
 <path d="M56 0L0 189M84 256L193 0M301 0L194 256M431 0L368 256M0 199L512 9M92 256L512 106"/>
 <path stroke-width="22" d="M-15 58Q180 140 550 171M272 -20L233 280"/>
 <path d="M134 121C262 139 305 1 173 51Q116 76 211 125C360 199 274 233 328 167"/>
 </g><path d="M247 207L254 125Q309 138 521 163" fill="none" stroke="#f8ae29" stroke-width="13"/>
 <path d="M248 141L217 215L247 204L271 221Z" fill="white" stroke="#12a6ec" stroke-width="7"/>
 <path d="M0 254H512V298H0Z" fill="#14171b"/>
 <path d="M0 304H512V512H0Z" fill="#849688"/><path d="M191 304H321L512 512H0Z" fill="#394554"/>
 <path d="M215 304L78 512M297 304L439 512" stroke="#e9e9da" stroke-width="6"/>
 <path d="M239 304L205 512M272 304L315 512" stroke="#dfdfdb" stroke-width="5" stroke-dasharray="19 14"/>
 <path d="M125 442L155 394H197L191 442Z" fill="#e1e3e5"/><path d="M227 381L235 351H268L273 381Z" fill="#ac4128"/>
 <circle cx="34" cy="279" r="10" fill="#ff372c"/><path d="M55 279H216" stroke="white" stroke-width="6"/></svg>`),
  )
    .removeAlpha()
    .png()
    .toBuffer()
  const tex = map('Displays', atlas)
  const display = w
    .surface('Displays', 0.21, 0.06, 0xb0bec3)
    .setBaseColorTexture(tex)
    .setEmissiveTexture(tex)
  const navigation = new PlaneGeometry(0.281, 0.164).rotateX(-0.19).translate(-0.075, 2.174, -3.288)
  const monitor = new PlaneGeometry(0.315, 0.201)
    .rotateY(Math.PI / 2)
    .translate(-1.019, 2.16, -0.275)
  for (const [g, y] of [
    [navigation, 0],
    [monitor, 0.502],
  ]) {
    const uv = g.attributes.uv
    for (let j = 0; j < 4; j++) uv.setY(j, y + (1 - uv.getY(j)) * 0.493)
  }
  w.emit(w.mesh('Navigation').getMesh(), navigation, display)
  w.emit(w.mesh('WorkScreen').getMesh(), monitor, display)
  // Рифлёный настил, повтор 32 см. Рельеф, затенение кромок и матовость по одной маске.
  const size = 256,
    base = Buffer.alloc(size * size * 3),
    normal = Buffer.alloc(base.length),
    orm = Buffer.alloc(base.length)
  function height(i, j) {
    const x = i / 32 + 100,
      y = j / 32 + 100,
      u = x - Math.round(x),
      v = y - Math.round(y)
    const sign = (Math.round(x) + Math.round(y)) % 2 ? 1 : -1
    return Math.max(0, 1 - 1.6 * (u + sign * v) ** 2 - 38 * (u - sign * v) ** 2)
  }
  for (let i = 0; i < size * size; i++) {
    const x = i % size,
      y = Math.floor(i / size),
      h = height(x, y),
      dx = height(x - 1, y) - height(x + 1, y),
      dy = height(x, y + 1) - height(x, y - 1),
      k = 127 / Math.hypot(dx, dy, 1)
    base.set([119 + 42 * h, 123 + 42 * h, 126 + 42 * h], 3 * i)
    normal.set([128 + k * dx, 128 + k * dy, 128 + k], 3 * i)
    orm.set([255 - 96 * Math.hypot(dx, dy) * (1 - h), 151 - 79 * h, 192 + 43 * h], 3 * i)
  }
  const packed = map('Deck ORM', await png(orm, size))
  const tread = w
    .surface('Diamond plate', 1, 1)
    .setBaseColorTexture(map('Deck', await png(base, size)))
    .setNormalTexture(map('Deck normal', await png(normal, size)))
    .setOcclusionTexture(packed)
    .setMetallicRoughnessTexture(packed)
  const panels = floorPanels.map(([x, z, width, length]) => [x, 1.275, z, width, length])
  for (let j = 0; j < 3; j++)
    panels.push([1.071 - j * 0.186, 0.735 + j * 0.188, -0.72, 0.191, 0.814])
  w.emit(
    w.mesh('Deck').getMesh(),
    mergeGeometries(
      panels.map(([x, y, z, a, b]) => {
        const g = new PlaneGeometry(a, b).rotateX(-Math.PI / 2).translate(x, y, z),
          uv = g.attributes.uv
        for (let j = 0; j < 4; j++) uv.setXY(j, (uv.getX(j) * a) / 0.32, (uv.getY(j) * b) / 0.32)
        return g
      }),
    ),
    tread,
  )
}
