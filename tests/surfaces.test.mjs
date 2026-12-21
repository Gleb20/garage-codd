import { test } from 'node:test'
import assert from 'node:assert/strict'
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { pixels } from '../tools/materials/vinyl.mjs'

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
const load = async (id) => {
  const root = (await io.read('public/fleet/' + id + '.glb')).getRoot()
  return Object.fromEntries(root.listMaterials().map((m) => [m.getName(), m]))
}
const sample = async (texture) => {
  const [size] = texture.getSize()
  const rgb = await pixels(texture.getImage(), size)
  return (x, y) => [...rgb.subarray(3 * (y * size + x), 3 * (y * size + x + 1))]
}

test('КамАЗ · впадины у трёх стыков створок, без тени посреди шеврона', async () => {
  const m = (await load('kamaz')).Zelenka_CODD
  const orm = await sample(m.getOcclusionTexture())
  const n = await sample(m.getNormalTexture())
  for (const x of [78, 135, 191]) {
    const [ao, rough, metal] = orm(x, 235)
    assert.ok(ao < 200 && rough > orm(x - 8, 235)[1] && metal === 0)
    assert.equal(orm(x - 8, 235)[0], 255)
    assert.ok(n(x - 1, 235)[0] > 128 && n(x + 1, 235)[0] < 128)
    assert.equal(orm(x, 211)[0], 255)
  }
})

test('КамАЗ · нормали кромки кожуха направлены к отверстию в касательном пространстве +Y', async () => {
  const m = (await load('kamaz'))['Exhaust shield']
  const n = await sample(m.getNormalTexture())
  assert.ok(n(19, 15)[0] < 128)
  assert.ok(n(8, 4)[1] < 128 && n(8, 27)[1] > 128)
})

test('КамАЗ · шина у обода, защитное кольцо и беговая дорожка', async () => {
  const materials = await load('kamaz')
  const tyre = materials['Cross-country']
  const orm = await sample(tyre.getOcclusionTexture())
  const n = await sample(tyre.getNormalTexture())
  assert.ok(orm(0, 0)[0] < 190 && orm(0, 40)[0] === 255)
  assert.ok(orm(0, 0)[1] > orm(0, 40)[1])
  assert.ok(n(0, 15)[1] > 128 && n(0, 19)[1] < 128)
  for (let y = 1; y < 78; y++) {
    assert.deepEqual(orm(0, y), orm(0, 512 - y))
    assert.equal(orm(0, y)[2], 0)
  }
  assert.equal(materials.Plastic_WY.getMetallicFactor(), 0)
  assert.ok(materials.Machined.getMetallicFactor() > 0.8)
  assert.ok(materials['Glass1.001'].getRoughnessFactor() < materials.Machined.getRoughnessFactor())
})

test('Парк · шины диэлектрические, впадины матовее выступов, ORM общая', async () => {
  for (const [id, name] of [
    ['kamaz', 'Cross-country'],
    ['moskvich', '225/45 R18'],
    ['bus', 'Coach'],
    ['moto', 'Trail'],
    ['velo', 'Tread'],
  ]) {
    const m = (await load(id))[name]
    const map = m.getOcclusionTexture()
    assert.equal(map, m.getMetallicRoughnessTexture())
    const rgb = await pixels(map.getImage(), map.getSize()[0])
    let lo = 256,
      hi = -1,
      matte,
      polished
    for (let i = 0; i < rgb.length; i += 3) {
      if (rgb[i + 2] !== 0) assert.fail(id + ' · металлическая резина')
      if (rgb[i] < lo) {
        lo = rgb[i]
        matte = rgb[i + 1]
      }
      if (rgb[i] > hi) {
        hi = rgb[i]
        polished = rgb[i + 1]
      }
    }
    assert.ok(matte > polished && hi - lo > 54, id)
  }
})

test('Плёнка · глянец основы, матовая печать и переход на два текселя без переноса между строками', async () => {
  const { laminatedFilm } = await import('../tools/materials/vinyl.mjs')
  const mask = Uint8Array.from({ length: 100 }, (_, i) => (i % 10 < 5 ? 255 : 0))
  const { normal, orm } = laminatedFilm(mask, 10)
  const line = (map, y, channel) =>
    Array.from({ length: 10 }, (_, x) => map[3 * (10 * y + x) + channel])
  for (let y = 0; y < 10; y++) {
    assert.deepEqual(line(normal, y, 0), [128, 128, 128, 125, 121, 121, 125, 128, 128, 128])
    assert.ok(line(normal, y, 1).every((v) => v === 128))
    assert.ok(line(orm, y, 0).every((v) => v === 255))
    assert.deepEqual(line(orm, y, 1), [51, 51, 51, 56, 64, 95, 87, 82, 82, 82])
  }
})

test('Катер · окрашенный корпус и выступы металлического настила', async () => {
  const deck = await load('kater')
  const hull = deck['Водный патруль'].getOcclusionTexture()
  const rgb = await pixels(hull.getImage(), 1024)
  assert.ok(rgb.every((value, i) => i % 3 !== 2 || value === 0))
  const floor = await pixels(deck['Настил'].getOcclusionTexture().getImage(), 512)
  assert.ok(floor.every((value, i) => i % 3 !== 2 || value > 200))
  assert.ok(floor.some((value, i) => i % 3 === 1 && value < 90))
  assert.ok(floor.some((value, i) => i % 3 === 0 && value < 220))
})
