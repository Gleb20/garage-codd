import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Group, MeshBasicMaterial, PlaneGeometry, BoxGeometry, Raycaster, Vector3 } from 'three'
import { banks } from '../src/world/banks.js'
import { bridge, bankWidth, berth } from '../src/world/river.ts'

const scene = new Group()
const m = {
  trees: Array.from({ length: 3 }, () => new MeshBasicMaterial()),
  plane: new PlaneGeometry(),
  box: new BoxGeometry(),
  solid: new MeshBasicMaterial(),
  lights: { add() {} },
}
banks(scene, null, m, { shadowFade: { value: 0 }, lampsPower: { value: 0 } })
scene.updateMatrixWorld(true)
const quay = scene.getObjectByName('Набережные')
const city = scene.getObjectByName('Ростовская и гостиница Украина')

test('Два берега, застройка и фонари укладываются в пять сеток и 26 336 треугольников', () => {
  assert.ok(quay && city)
  const parts = scene.children.filter((m) => !['Река', 'Пирс'].includes(m.name))
  const count = parts.reduce(
    (n, m) =>
      n + ((m.geometry.index?.count ?? m.geometry.attributes.position.count) / 3) * (m.count ?? 1),
    0,
  )
  assert.ok(parts.length <= 5 && count <= 26336, parts.length + ' / ' + count)
  assert.equal(quay.material, city.material)
})

test('По обе стороны вода до гранита, нижний проход и стык с землей. Лестница открыта до Z=30', () => {
  const ray = new Raycaster(new Vector3(), new Vector3(0, -1, 0))
  const floor = (x, z) => {
    ray.ray.origin.set(x, 8, z)
    return ray.intersectObject(quay)[0]?.point.y ?? -Infinity
  }
  for (const d of [-1, 1])
    for (const x of [
      -159, -123, -99, -87, -78, -53, -40.5, 8.5, 22, 32, 39, 42, 54, 57, 79, 99, 111, 135, 159,
    ]) {
      if (d > 0 && Math.abs(x - berth.x) < 5.2) continue
      const edge = bankWidth(x, d)
      assert.ok(floor(x, d * (edge - 0.13)) < bridge.waterY, 'русло ' + x)
      assert.ok(
        Math.abs(floor(x, d * (edge + 2)) - bridge.waterY - berth.deck) < 1e-5,
        'проход ' + x,
      )
      assert.ok(floor(x, d * 29.99) >= -0.01, 'земля ' + x)
    }
  for (let z = 16.04; z < 30; z += 0.22)
    for (const x of [47, 48, 49]) {
      const h = floor(x, z)
      ray.ray.origin.set(x, 8, z)
      const pier = ray.intersectObject(scene.getObjectByName('Пирс'))[0]?.point.y
      assert.ok(h < (pier ?? bridge.waterY + berth.deck), 'проход ' + x + ' ' + z)
    }
  for (let flight = 0; flight < 3; flight++)
    for (let i = 0; i < 12; i++) {
      const z = 17.02 + flight * 4.11 + (i + 0.5) * 0.27
      ray.ray.origin.set(berth.x, 8, z)
      const pier = ray.intersectObject(scene.getObjectByName('Пирс'))[0].point.y
      for (const x of [45, 51])
        assert.ok(Math.abs(floor(x, z) - pier) < 1e-5, 'ступень ' + x + ' ' + z)
    }
})

test('Корпуса в коридорах, вогнутая дуга между выступающими торцами и один шпиль', () => {
  const p = city.geometry.attributes.position
  const ray = new Raycaster(new Vector3(), new Vector3(0, 0, -1))
  const wall = (x) => {
    ray.ray.origin.set(x, 14, 0)
    return -ray.intersectObject(city)[0].point.z
  }
  assert.ok(wall(114) > wall(92) + 4 && wall(114) > wall(136) + 4)
  let top = 0
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i),
      z = Math.abs(p.getZ(i))
    const tower = z >= 46 && z <= 62 && x >= 115 && x <= 164
    assert.ok(
      tower || (z >= 31 && z <= 39 && ((x >= -111 && x <= -50) || (x >= 79 && x <= 185))),
      [x, y, z].join(),
    )
    if (y > 30) assert.ok(tower)
    top = Math.max(top, y)
  }
  assert.ok(top > 45)
})

test('Городская полоса отражения содержит восемь пар огней, над крышами открывается небо', async () => {
  const { default: sharp } = await import('sharp')
  const pixels = await sharp('assets/environment/reflection.webp')
    .extract({ left: 256, top: 192, width: 256, height: 64 })
    .raw()
    .toBuffer()
  const texel = (x, y, c) => pixels[(256 * y + x) * 3 + c]
  for (let x = 16; x < 256; x += 32) {
    assert.ok(texel(x, 23, 2) > 190 && texel(x, 11, 2) > 130, 'фонари ' + x)
    assert.ok(texel(x, 11, 2) > texel(x - 16, 11, 2) * 4, 'свет на стене ' + x)
    assert.equal(texel(x, 60, 1), 0)
    assert.equal(texel(x, 32, 1), 255)
  }
})
