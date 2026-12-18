// Derive livery and PBR maps from the supplied atlas's paint coverage.
import sharp from 'sharp'
import { fileURLToPath } from 'node:url'
const file = (x) => fileURLToPath(new URL('../../' + x, import.meta.url))
const input = (name) =>
  sharp(file('assets/vehicles/poer/source/textures/Pickup_Atlas1_' + name + '.png')).removeAlpha()
const raw = await input('BaseColor').raw().toBuffer()
const orm = await input('ORM').raw().toBuffer()
const clamp = (x) => Math.min(1, Math.max(0, x))
for (let i = 0; i < raw.length; i += 3) {
  const r = raw[i],
    g = raw[i + 1],
    b = raw[i + 2]
  const mask = clamp((g - Math.max(b, r)) / 136)
  raw[i] = Math.round(Math.min(255, r + 81 * mask))
  raw[i + 1] = Math.round(Math.min(255, g + 6 * mask))
  raw[i + 2] = Math.round(Math.min(255, b + 5 * mask))
  if (i % 6 === 0 && Math.floor(i / 6144) % 2 === 0) {
    const j = 3 * (Math.floor(i / 6144 / 2) * 1024 + (i % 6144) / 6)
    if (mask > 0.15) {
      orm[j + 1] = 51
      orm[j + 2] = 4
    } else if (Math.max(r, g, b) > 185 && orm[j + 2] < 150) orm[j + 1] = Math.min(orm[j + 1], 68)
  }
}
for (const [data, width, name] of [
  [raw, 2048, 'livery'],
  [orm, 1024, 'orm'],
])
  await sharp(data, { raw: { width, height: width, channels: 3 } })
    .png()
    .toFile(file('.cache/poer/' + name + '.png'))
