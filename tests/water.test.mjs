import test from 'node:test'
import assert from 'node:assert/strict'
import sharp from 'sharp'
import { readFile } from 'node:fs/promises'

test('Карты воды поставляются без потерь, совпадают с генератором и занимают до 1,34 МиБ с mip', async () => {
  const { bakeWater } = await import('../tools/bake-water.mjs')
  const maps = await bakeWater()
  let bytes = 0
  for (const [name, width] of [
    ['ripples', 256],
    ['reflection', 512],
    ['wake', 256],
  ]) {
    const file = await readFile('assets/environment/' + name + '.webp')
    const { data, info } = await sharp(file).raw().toBuffer({ resolveWithObject: true })
    assert.deepEqual([info.width, info.height, info.channels], [width, 256, 3])
    assert.ok(data.equals(maps[name]), name)
    bytes += (width * 256 * 4 * 4) / 3
  }
  assert.ok(bytes < 1.34 * 1024 ** 2)
})
