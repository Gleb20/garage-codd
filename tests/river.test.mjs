import { NodeIO, getBounds } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { riverView, riverDuration } from '../src/camera/river.ts'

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

test('Пятикратный габарит исходного катера укладывается в контрольный объём', async () => {
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
  const doc = await io.read('assets/vehicles/kater/source/kater.gltf')
  const { min, max } = getBounds(doc.getRoot().listScenes()[0])
  const [width, height, length] = max.map((v, i) => 5 * (v - min[i]))
  assert.ok(
    length > 11 && length < 12 && width > 2.9 && width < 3.2 && height > 4.9 && height < 5.2,
  )
  assert.ok(berth.to - berth.from > length + 4)
  assert.ok(berth.shore - berth.inner > width + 2)
})

test('Оба прохода под мостом, плавный разворот, замыкание и смена формата', () => {
  let last
  const crossings = []
  for (let i = 0; i <= riverDuration * 120; i++) {
    const t = i / 120
    const { road, aim, eye, fov } = riverView(t, 1.67)
    const phone = riverView(t, 0.46)
    assert.deepEqual(phone.road, road)
    assert.ok(phone.fov > fov)
    const p = new Vector3(road.x, eye.y, bridge.s - road.s)
    const dir = aim.sub(eye)
    if (last) {
      assert.ok(p.distanceTo(last.p) < 0.15)
      assert.ok(dir.angleTo(last.dir) < 0.011)
      if (p.x < -16 !== last.p.x < -16) crossings.push(Math.sign(dir.x))
    }
    if (p.y < 1.6) {
      assert.ok(p.y > bridge.waterY + 1.5)
      assert.ok(Math.abs(p.z) < 5)
      if (p.x >= bridge.minX - 0.3 && p.x <= bridge.maxX + 0.3) assert.ok(p.y < -3)
    }
    last = { p, dir }
  }
  assert.deepEqual(crossings, [-1, 1])
  const start = riverView(0, 1.67),
    end = riverView(riverDuration, 1.67)
  assert.deepEqual(start.road, end.road)
  assert.ok(end.aim.distanceTo(start.aim) < 1e-8)
})
