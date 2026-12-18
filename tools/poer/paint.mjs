import { writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { coverageMap, markings, patrol, pixels, plate, png, tint } from '../materials/vinyl.mjs'

const input = (name) =>
  fileURLToPath(
    new URL('../../assets/vehicles/poer/source/textures/' + name + '.png', import.meta.url),
  )
const output = (file, bytes) =>
  writeFileSync(new URL('../../.cache/poer/' + file + '.png', import.meta.url), bytes)
const base = await pixels(input('Pickup_Atlas1_BaseColor'), 2048)
const orm = await pixels(input('Pickup_Atlas1_ORM'), 1024)
const normal = await pixels(input('Pickup_Atlas1_Normal'), 1024)

// Старый номер вместе с ореолом фильтра. Справа и снизу ограничиваемся
// границей следующего острова. Обе новые таблички имеют отдельную карту.
for (const [data, scale, bg] of [
  [base, 2, [8, 8, 8]],
  [normal, 1, [128, 128, 255]],
  [orm, 1, [255, 56, 0]],
]) {
  const row = Buffer.from(bg)
  for (let y = 522 * scale; y < 582 * scale; y++) {
    const start = y * 1024 * scale
    data.fill(row, 3 * (start + 514 * scale), 3 * (start + 760 * scale))
  }
}

const mask = new Uint8Array(2048 * 2048)
const source = [0, 182, 46]
for (let i = 0; i < mask.length; i++) mask[i] = Math.round(255 * tint(base, 3 * i, source))
const coverage = coverageMap(mask, 1024)
for (let i = 0; i < coverage.length; i++) {
  const j = 3 * i,
    k = coverage[i] / 255
  const p = 3 * (4 * i - 2 * (i % 1024))
  if (Math.max(base[p], base[p + 1], base[p + 2]) > 185 && orm[j + 2] < 150)
    orm[j + 1] = Math.min(orm[j + 1], 68)
  // R хранит собственное затенение донора.
  for (let c = 1; c < 3; c++) orm[j + c] = Math.round(orm[j + c] * (1 - k) + patrol.vinylORM[c] * k)
}
output('livery', await png(base, 2048))
output('orm', await png(orm, 1024))
output('normal', await png(normal, 1024))
output('markings', await png(await markings(input('Transparent_png')), 1024, 4))
output('plate', await plate())
