import { test } from 'node:test'
import assert from 'node:assert/strict'
import sharp from 'sharp'
import { coverageMap, filmMaps, plate, tint, markings } from '../tools/materials/vinyl.mjs'

test('Цвет Poer, полутон белой печати и неизменная сигнальная полоса', () => {
  const rgba = Buffer.from([0, 182, 46, 255, 128, 219, 151, 73, 255, 166, 0, 255])
  const base = [0, 182, 46]
  assert.equal(tint(rgba, 0, base), 1)
  assert.equal(tint(rgba, 4, base), 0.5)
  assert.equal(tint(rgba, 8, base), 0)
  assert.deepEqual([...rgba], [81, 188, 51, 255, 169, 222, 154, 73, 255, 166, 0, 255])
})
test('Линейная маска 2×2, ORM и рельеф края печати +Y', () => {
  const coverage = coverageMap(
    [255, 255, 255, 0, 255, 255, 0, 0, 0, 0, 255, 255, 0, 0, 255, 255],
    2,
  )
  assert.deepEqual([...coverage], [255, 64, 0, 255])
  const { orm, normal } = filmMaps(coverage, 2)
  assert.deepEqual([...orm], [255, 51, 4, 255, 64, 1, 255, 68, 0, 255, 51, 4])
  assert.deepEqual([...normal.slice(0, 3)], [125, 132, 255])
  assert.deepEqual([...filmMaps([255], 1).normal], [128, 128, 255])
})
test('На обоих листах маркировок убран индекс, защищены соседние надписи', async () => {
  for (const dir of ['poer/source/textures', 'kamaz/source']) {
    const rgba = await markings('assets/vehicles/' + dir + '/Transparent_png.png')
    let ink = 0
    for (let y = 832; y < 964; y++)
      for (let x = 360; x < 700; x++) {
        const a = rgba[(y * 1024 + x) * 4 + 3]
        if (x >= 407 && x < 660) assert.equal(a, 0)
        else ink += a
      }
    assert.ok(ink > 100000)
  }
})
test('Табличка имеет четыре буквы и белый запас под фильтрацию', async () => {
  const { data, info } = await sharp(await plate())
    .greyscale()
    .raw()
    .toBuffer({ resolveWithObject: true })
  assert.deepEqual([info.width, info.height], [1024, 224])
  const columns = Array(info.width).fill(false)
  for (const [i, level] of data.entries()) {
    if (level === 255) continue
    const x = i % 1024,
      y = Math.floor(i / 1024)
    assert.ok(x >= 180 && x < 844 && y >= 24 && y < 200)
    if (level < 64) columns[x] = true
  }
  assert.equal(columns.filter((ink, i) => ink && !columns[i - 1]).length, 4)
})
