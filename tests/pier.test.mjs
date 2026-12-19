import assert from 'node:assert/strict'
import test from 'node:test'
import { Group, Raycaster, Vector3 } from 'three'
import { pier } from '../src/world/pier.js'
import { berth, bridge } from '../src/world/river.ts'

test('Пирс остаётся за линией отбойников, через три марша можно выйти на газон', () => {
  const group = new Group()
  pier(group, { value: false })
  group.updateMatrixWorld()
  const mesh = group.getObjectByName('Пирс')
  const { geometry } = mesh
  geometry.computeBoundingBox()
  const { min, max } = geometry.boundingBox
  assert.ok(min.x >= berth.from && max.x <= berth.to)
  assert.ok(Math.abs(min.z - berth.fender) < 1e-5 && max.z <= 30.001)
  assert.ok(min.y < 0)
  const ray = new Raycaster(new Vector3(), new Vector3(0, -1, 0))
  for (const offset of [-0.8, 0.03, 0.8]) {
    let last = berth.deck,
      steps = 0
    for (let i = 0; i < 181; i++) {
      const z = 11.9 + i * 0.1
      ray.ray.origin.set(berth.x + offset, 3, z)
      const top = ray.intersectObject(mesh)[0]
      // Узкие дренажные швы между досками.
      if (!top && z < 17.02) {
        ray.ray.origin.z += 0.012
      }
      const y = (top ?? ray.intersectObject(mesh)[0]).point.y - bridge.waterY
      assert.ok(y >= last - 0.01 && y - last < 0.185, JSON.stringify({ last, y, z }))
      if (y - last > 0.14) steps++
      last = y
    }
    assert.equal(steps, 36)
    assert.ok(Math.abs(bridge.waterY + last - bridge.y) < 0.001)
  }
})
