import assert from 'node:assert/strict'
import test from 'node:test'
import { Mesh, Raycaster, Vector3 } from 'three'
import { relativeZ, loop, ground } from '../src/world/ring.ts'
import {
  bridge,
  bankWidth,
  bankLimit,
  berth,
  crossingSurface,
  movingLand,
} from '../src/world/river.ts'
const ray = new Raycaster(new Vector3(), new Vector3(0, -1, 0))
function hit(mesh, x, z) {
  ray.ray.origin.set(x, 5, z)
  return ray.intersectObject(mesh)[0]
}
test('Движущийся грунт и покрытие плиты открыты вдоль всей реки, в том числе через 5 → 0', () => {
  const land = movingLand()
  const road = new Mesh(crossingSurface())
  road.rotation.x = -Math.PI / 2
  for (let s = 720; s <= 1440; s += 1.25) {
    const z = relativeZ(s + loop, bridge.s)
    road.position.set(-22, ground.roadY, z)
    road.updateMatrixWorld()
    land.update(z, true)
    land.mesh.updateMatrixWorld()
    for (const x of [-479, -129, -40.01, -35, -1, 7.99, 8.01, 85, 479]) {
      assert.ok(!hit(land.mesh, x, z))
      for (const dir of [-1, 1]) {
        assert.ok(hit(land.mesh, x, z + dir * (bankLimit + 0.1)))
        const point = hit(road, x, z + dir * 6.99)
        if (x < bridge.minX || x > bridge.maxX) assert.equal(point, undefined)
        else {
          assert.ok(Math.abs(point.point.y - bridge.y) < 1e-6)
          assert.ok(Math.abs(point.uv.y - (0.5 - (dir * 6.99) / 216)) < 1e-6)
        }
      }
    }
  }
  land.update(-600, false)
  assert.ok(hit(land.mesh, 0, 4))
})
test('Габарит пролёта, плавное расширение русла и прямой участок под пирс', () => {
  for (let x = -480; x <= 480; x += 0.25)
    for (const d of [-1, 1]) {
      const w = bankWidth(x, d)
      assert.ok(w >= bridge.channelWidth / 2 && w < bankLimit - 6)
      if (x >= bridge.minX && x <= bridge.maxX) assert.equal(w, 7)
      if (x >= berth.from && x <= berth.to && d === 1) assert.equal(w, berth.shore)
    }
})
