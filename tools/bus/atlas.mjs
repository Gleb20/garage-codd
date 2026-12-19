import { PlaneGeometry } from 'three'
import { png } from '../materials/vinyl.mjs'

// Схема условной развязки и заставки на панелях. Нет адресов,
// показаний приборов, снимков с камер или данных участников движения.
export async function salonMaps(w) {
  const n = 1024,
    rgb = Buffer.alloc(3 * n * n)
  const at = (x, y, c) => rgb.set(c, 3 * (y * n + x))
  const circle = (x, y, a, b, r) => Math.hypot(x - a, y - b) < r
  for (let y = 0; y < 512; y++)
    for (let x = 0; x < n; x++) {
      const j = y * n + x
      const wood =
        9 * Math.sin(x * 0.139 + y * 0.039) +
        4 * Math.cos(x * 0.28 + y * 0.08) +
        3 * Math.sin(j * 39)
      const curve = Math.sin(x * 0.009 - 0.76) * 108 + 257
      let c = [15 + (13 * y) / 512, 27 + (19 * y) / 512, 61 + (30 * y) / 512]
      if ((x + 122 * y) % 94 < 3 || (y * 2 + Math.round(0.8 * x)) % 72 < 3) c = [45, 62, 99]
      if (Math.abs(y - curve - 70) < 23) c = [25, 104, 161]
      for (const [d, a] of [
        [Math.abs(y - curve), 10],
        [Math.abs(x - 0.42 * y - 311), 14],
        [Math.abs(x + 0.33 * y - 814), 9],
        [Math.abs(y + 0.17 * x - 199), 8],
        [Math.abs(Math.hypot(x - 434, y - 295) - 95), 8],
      ]) {
        if (d < a) c = [125, 179, 210]
        if (d < a - 3) c = [51, 92, 139]
      }
      if (Math.abs(y - curve) < 4 || Math.abs(x - 0.42 * y - 311) < 4) c = [91, 231, 182]
      for (const [u, v] of [
        [373, 101],
        [446, 299],
        [760, 209],
        [160, 178],
      ]) {
        if (circle(x, y, u, v, 19)) c = [249, 250, 255]
        if (circle(x, y, u, v, 13)) c = [8, 120, 143]
        if (circle(x, y, u, v, 7)) c = [117, 225, 182]
      }
      at(x, y, c)
      if (y < 256) {
        const glow = Math.exp(-((y - 124 - 63 * Math.sin(x * 0.007)) ** 2) / 2500)
        at(x, y + 512, [
          35 + 137 * glow + 24 * Math.sin(x * 0.013),
          80 + 111 * glow,
          144 + 78 * glow,
        ])
      } else if (x < 256) {
        const seam = Math.min((x + y) % 64, (512 + x - y) % 64)
        const k = seam < 4 ? 74 : 109 + 12 * Math.sin(seam / 20) + 6 * Math.sin(j * 31)
        at(x, y + 512, [k, k + 6, k + 14])
      } else if (x < 512) {
        const k =
          (x + Math.floor(y / 42) * 21) % 42 < 4 || y % 42 < 4
            ? 182
            : 216 + 15 * Math.cos(x * y * 0.00069)
        at(x, y + 512, [k - 17, k - 8, k + 6])
      } else if (x < 768) {
        const k = x % 32 === 0 || x % 32 === 1 ? -29 : wood
        at(x, y + 512, [133 + k, 102 + k, 84 + k])
      } else {
        const k = wood * 0.6
        at(x, y + 512, [60 + k, 46 + k, 47 + k])
      }
    }
  const tex = w.doc
    .createTexture('Салон • MAN')
    .setMimeType('image/png')
    .setImage(await png(rgb, n))
  const image = w
    .surface('Дисплеи', 0.245)
    .setBaseColorTexture(tex)
    .setEmissiveTexture(tex)
    .setEmissiveFactor([0.66, 0.66, 0.66])
  const fabric = w.surface('Отделка салона', 0.67).setBaseColorTexture(tex)
  w.face = (node, pos, wh, ry, slot, rx = 0) => {
    const [x, y, a, b] = [
      [0, 0, 1024, 512],
      [0, 512, 1024, 256],
      [0, 768, 256, 256],
      [256, 768, 256, 256],
      [512, 768, 256, 256],
      [768, 768, 256, 256],
    ][slot]
    const g = new PlaneGeometry(...wh)
      .rotateX(rx)
      .rotateY(ry)
      .translate(...pos)
    const uv = g.attributes.uv
    for (let i = 0; i < 4; i++)
      uv.setXY(
        i,
        (x + 4 + (a - 8) * uv.getX(i)) / 1024,
        (y + 4 + (b - 8) * (1 - uv.getY(i))) / 1024,
      )
    w.batch(node, slot < 2 || slot === 3 ? image : fabric, g)
  }
}
