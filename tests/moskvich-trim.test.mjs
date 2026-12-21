import { test } from 'node:test'
import assert from 'node:assert/strict'
import { geometry as loadVehicle } from './vehicle.mjs'
import { moskvich } from '../src/vehicles/moskvich/index.ts'

test('Москвич · матовое серебро только на двух рейлингах и задней вставке', async () => {
  const [, { group }] = await loadVehicle(moskvich, { materials: true })
  const trim = (part) =>
    group.getObjectByName(part).children.find((o) => o.material?.name === 'PVC_SILVER.001')
  for (const part of ['Beam', 'Lift']) {
    assert.equal(trim(part).material.vertexColors, false)
    assert.equal(trim(part).material.color.getHex(), 0xffffff)
  }
  const { geometry, material } = trim('Body')
  assert.ok(material.vertexColors && material.roughness >= 0.5 && material.metalness >= 0.5)
  const { position, color } = geometry.attributes
  const hits = [0, 0, 0]
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i)
    const y = position.getY(i)
    const z = position.getZ(i)
    const rail = y > 1.5 && Math.abs(x) < 0.55
    const bumper = y < 0.42 && z > 1.75
    const rgb = [color.getX(i), color.getY(i), color.getZ(i)]
    if (rail || bumper) {
      hits[bumper ? 2 : x < 0 ? 0 : 1]++
      assert.ok(rgb.every((v) => v > 0.18 && v < 0.5))
    } else assert.deepEqual(rgb, [1, 1, 1])
  }
  assert.deepEqual(hits, [113, 113, 114])
})
