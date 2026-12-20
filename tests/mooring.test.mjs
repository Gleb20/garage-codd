import test from 'node:test'
import assert from 'node:assert/strict'
import { Group, Texture, Raycaster, PerspectiveCamera, Vector3 } from 'three'
import { voyage } from '../src/simulation/voyage.ts'
import { patrolPaths, patrol, patrolJourney } from '../src/simulation/patrol.ts'
import { createWake } from '../src/world/wake.ts'
import { geometry } from './vehicle.mjs'
import { bankWidth, bridge, berth } from '../src/world/river.ts'
import { kater } from '../src/vehicles/kater/index.ts'

const { channel, bypass } = patrolPaths()
const period = channel.duration + bypass.duration
function setup(t, reducedMotion = false) {
  const car = {
    root: new Group(),
    views: kater.views,
    wake: createWake(new Texture(), new Texture(), { value: 0 }, patrol.beam),
  }
  const camera = {
    reducedMotion,
    focus() {},
    cover() {
      assert.fail('Затемнение')
    },
    flyover(v) {
      this.view = v
    },
  }
  return { car, camera, trip: voyage(car, camera, false, t) }
}

test('Время, путь и скорость непрерывны до пирса на обоих курсах и разных кругах', () => {
  for (const t of [
    0,
    7,
    24,
    42,
    48,
    62,
    76,
    80,
    81,
    channel.duration - 0.001,
    channel.duration,
    91,
    period * 3 + 47,
  ]) {
    const { car, camera, trip } = setup(t)
    const uninterrupted = patrolJourney()
    uninterrupted.step(t)
    uninterrupted.request(true)
    trip.target(true)
    let jumps = 0,
      time = 0
    const direct = uninterrupted.untilDock() <= 18
    while (trip.road.mode !== 'park' && time < 20) {
      const dt = time % 0.2 < 0.1 ? 1 / 60 : 0.083
      const p = trip.pose
      const physical = uninterrupted.step(dt)
      const distance = trip.step(dt)
      const q = trip.pose
      assert.ok(Math.abs(q.clock - p.clock - dt) < 1e-8)
      assert.ok(Math.abs(q.speed - p.speed) < 1.5 * dt)
      assert.ok(Math.abs(distance - ((p.speed + q.speed) * dt) / 2) < 0.001)
      if (Math.hypot(q.x - p.x, q.z - p.z) > dt * 5.51) {
        jumps++
        assert.ok(camera.view)
        assert.ok(car.wake.mesh.geometry.drawRange.count >= 290)
        assert.ok(Math.abs(q.speed - physical.speed) < 1e-8)
        assert.ok(Math.abs(q.distance - physical.distance) < 1e-8)
      }
      time += dt
    }
    assert.equal(trip.road.mode, 'park')
    assert.ok(Math.abs(trip.pose.x - berth.x) + Math.abs(trip.pose.z - berth.z) < 1e-6)
    assert.equal(camera.view, undefined)
    assert.ok(time < 8.5 || jumps === 0)
    assert.equal(jumps, direct ? 0 : 1)
    for (let i = 0; i < 320; i++) trip.step(1 / 60)
    assert.ok(!car.wake.mesh.visible)
  }
})

test('Кормовой кожух перекрывает кадр с обеих сторон перехода. Камера вне корпуса, берега и плиты', async () => {
  const [, boat] = await geometry(kater)
  const ray = new Raycaster()
  const vertex = new Vector3()
  let roof = 0,
    stern = 0
  boat.root.updateMatrixWorld(true)
  boat.root.traverse((part) => {
    if (!part.isMesh) return
    const pos = part.geometry.attributes.position
    for (let i = 0; i < pos.count; i++) {
      vertex.fromBufferAttribute(pos, i).applyMatrix4(part.matrixWorld)
      if (vertex.z > 3) roof = Math.max(roof, vertex.y)
      stern = Math.max(stern, vertex.z)
    }
  })
  let closest = Infinity,
    bank = Infinity,
    covered = 0
  for (const t of [0, 6, 16, 29, 39, 47, 51, 59, 61, 65, 68, 72, 76, 80, 85, 91, 95]) {
    const { car, camera, trip } = setup(t)
    car.root.add(boat.group)
    trip.target(true)
    let previous = false
    for (let i = 0; i < 210; i++) {
      const was = trip.pose
      trip.step(1 / 60)
      const now = trip.pose
      if (!camera.view) continue
      car.root.updateMatrixWorld(true)
      const crossed = Math.hypot(now.x - was.x, now.z - was.z) > 1
      const masked = camera.view({ width: 320, height: 844 }).shift === 0
      if (crossed) assert.ok(previous && masked)
      previous = masked
      for (const [width, height] of [
        [320, 844],
        [390, 844],
        [1366, 820],
        [2560, 720],
      ]) {
        const { eye, aim, fov, shift } = camera.view({ width, height })
        const x = eye.x + now.x,
          z = eye.z + now.z
        bank = Math.min(bank, bankWidth(x, Math.sign(z)) - Math.abs(z))
        if (x >= bridge.minX - 0.5 && x <= bridge.maxX + 0.5) assert.ok(eye.y <= -2.139)
        const local = car.root.worldToLocal(eye.clone())
        // За транцем либо над самой высокой деталью кормы.
        assert.ok(
          local.z > stern + 0.06 || (local.z > 3.1 && local.y > roof + 0.06),
          JSON.stringify({ t, i, width, local }),
        )
        if (!masked) continue
        assert.equal(shift, 0)
        const camera3D = new PerspectiveCamera(fov, width / height, 0.045, 420)
        camera3D.setViewOffset(width, height, 0, height * shift, width, height)
        camera3D.position.copy(eye)
        camera3D.lookAt(aim)
        camera3D.updateMatrixWorld()
        const cover = car.root.getObjectByName('Cover')
        for (const a of [-1, 0, 1])
          for (const b of [-1, 0, 1]) {
            ray.setFromCamera({ x: a, y: b }, camera3D)
            const hit = ray.intersectObject(cover, true)[0]
            assert.ok(
              hit && hit.distance > 0.45 && hit.distance < 1.7,
              JSON.stringify({ t, i, width, a, b, object: hit?.object.name, d: hit?.distance }),
            )
            closest = Math.min(closest, hit.distance)
            covered++
          }
      }
    }
  }
  console.log({ closest, bank, covered })
  assert.ok(bank > 1.5 && covered >= 17 * 4 * 9 * 2)
})

test('Отмена крупного плана, повторный запрос, пауза и уменьшение движения', () => {
  for (const delay of [0.2, 0.9, 1.73, 1.75, 1.78, 2.7, 4.5]) {
    const { trip, camera } = setup(45)
    trip.target(true)
    for (let i = 0; i < Math.round(delay * 60); i++) trip.step(1 / 60)
    const p = trip.pose
    trip.step(0)
    assert.deepEqual(trip.pose, p)
    trip.target(false)
    for (let i = 0; i < 15 * 60; i++) trip.step(1 / 60)
    assert.equal(trip.road.mode, 'drive')
    assert.equal(camera.view, undefined)
    assert.ok(trip.road.speed > 2)
    trip.target(true)
    for (let i = 0; i < 90; i++) trip.step(1 / 60)
    assert.ok(camera.view)
    camera.reducedMotion = true
    trip.step(1 / 60)
    assert.equal(camera.view, undefined)
    assert.equal(trip.road.mode, 'park')
  }
})
