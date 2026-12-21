import test from 'node:test'
import assert from 'node:assert/strict'
import { Group, Texture, Raycaster, PerspectiveCamera } from 'three'
import { voyage } from '../src/simulation/voyage.ts'
import { patrol } from '../src/simulation/patrol.ts'
import { createWake } from '../src/world/wake.ts'
import { geometry } from './vehicle.mjs'
import { bankWidth, bridge, berth } from '../src/world/river.ts'
import { kater } from '../src/vehicles/kater/index.ts'
import { closed, tracking } from '../src/camera/mooring.ts'

function setup(t, reducedMotion = false) {
  const car = {
    root: new Group(),
    views: kater.views,
    wake: createWake(new Texture(), new Texture(), { value: 0 }, patrol.beam),
  }
  const camera = {
    reducedMotion,
    focus(name) {
      this.name = name
    },
    cover() {
      assert.fail('Затемнение')
    },
    flyover(v) {
      this.view = v
    },
  }
  return { car, camera, trip: voyage(car, camera, false, t) }
}

test('Время, путь, скорость и лента пены до пирса непрерывны, в том числе у стыка кварталов', () => {
  for (const t of [0, 7, 16, 19.6, 42, 48, 62, 76, 80, 107, 196, 622, 2801]) {
    const { car, camera, trip } = setup(t)
    trip.target(true)
    let jumps = 0,
      time = 0
    const mesh = car.wake.mesh
    while (trip.road.mode !== 'park' && time < 18) {
      const dt = time % 0.2 < 0.1 ? 1 / 60 : 0.083
      const p = trip.pose
      const distance = trip.step(dt)
      const q = trip.pose
      assert.ok(Math.abs(q.clock - p.clock - dt) < 1e-8)
      assert.ok(Math.abs(q.speed - p.speed) < 1.5 * dt)
      assert.ok(Math.abs(distance - ((p.speed + q.speed) * dt) / 2) < 0.001)
      assert.ok(Math.abs(Math.hypot(q.x + q.offset - p.x - p.offset, q.z - p.z) - distance) < 0.001)
      if (q.offset !== p.offset) {
        jumps++
        assert.ok(camera.view)
        assert.equal(q.speed, 5.5)
        assert.equal(q.heading, p.heading)
        assert.ok(mesh.visible && car.wake.sternIndices >= 185)
        const pos = mesh.geometry.attributes.position
        const n = car.wake.sternIndices / 3
        const ridge = mesh.geometry.index.getX(0) + 1
        const tip = pos.getX(ridge) + mesh.position.x - q.x
        assert.ok(tip > 4.2 && tip < 4.9, 'Носовая волна оторвалась от корпуса у пирса')
        assert.ok(Math.abs(pos.getX(0) + mesh.position.x - q.stern.x) < 0.002)
        assert.ok(Math.abs(pos.getX(0) - pos.getX(n)) > 18)
      }
      time += dt
    }
    assert.equal(trip.road.mode, 'park')
    assert.ok(Math.abs(trip.pose.x - berth.x) + Math.abs(trip.pose.z - berth.z) < 1e-6)
    assert.equal(camera.view, undefined)
    assert.equal(jumps, 1)
    assert.ok(time < 15.5)
    for (let i = 0; i < 320; i++) trip.step(1 / 60)
    assert.ok(!mesh.visible)
  }
})

test('Пирс подаётся в закрытом кадре, мост — за камерой без наезда на палубу', async () => {
  const [, boat] = await geometry(kater)
  const ray = new Raycaster()
  let closest = Infinity,
    bank = Infinity,
    covered = 0
  for (const dock of [true, false]) {
    const { car, camera, trip } = setup(245)
    car.root.add(boat.group)
    if (dock) trip.target(true)
    else trip.bridgeShot()
    let last,
      seen = false
    for (let i = 0; i < 330; i++) {
      const before = trip.pose
      trip.step(1 / 60)
      const now = trip.pose
      car.root.updateMatrixWorld(true)
      const crossed = now.offset !== before.offset
      const masked = camera.view?.({ width: 320, height: 844 }).shift === 0
      if (!dock) {
        assert.equal(camera.name, 'bow')
        assert.equal(camera.view, undefined)
      }
      if (crossed) {
        if (dock) assert.ok(last && masked)
        else assert.ok(trip.bridgeOffset >= 0 && trip.bridgeOffset < 1 / 60)
        assert.ok((dock ? berth.from : bridge.minX) - now.x > 18)
        const { geometry, position } = car.wake.mesh
        const worldX = (i) => geometry.attributes.position.getX(i) + position.x
        const lead = worldX(geometry.index.getX(0) + 1) - now.x
        assert.ok(lead > 4.2 && lead < 4.9)
        assert.ok(Math.abs(worldX(0) - now.stern.x) < 0.002)
        assert.ok(car.wake.sternIndices >= 185)
        seen = true
      }
      if (!camera.view) continue
      for (const [width, height] of [
        [320, 844],
        [390, 844],
        [1366, 820],
        [2560, 720],
      ]) {
        const { eye, aim, fov } = camera.view({ width, height })
        const x = eye.x + now.x,
          z = eye.z + now.z
        bank = Math.min(bank, bankWidth(x, Math.sign(z)) - Math.abs(z))
        if (x >= bridge.minX - 0.5 && x <= bridge.maxX + 0.5) assert.ok(eye.y <= -2.139)
        const local = car.root.worldToLocal(eye.clone())
        assert.ok(local.z < -5.77 && aim.x < eye.x)
        if (!masked || (last && !crossed)) continue
        const cam = new PerspectiveCamera(fov, width / height, 0.045, 420)
        cam.position.copy(eye)
        cam.lookAt(aim)
        cam.updateMatrixWorld()
        for (let a = -4; a <= 4; a++)
          for (let b = -4; b <= 4; b++) {
            ray.setFromCamera({ x: a / 4, y: b / 4 }, cam)
            // Тестовая загрузка снимает материалы, не считаем стекло укрытием.
            const hit = ray
              .intersectObject(car.root, true)
              .find((h) => !/Windows|Windshield|Glass|^Shell_5$/.test(h.object.name))
            assert.ok(
              hit && hit.distance > 0.45 && hit.distance < 8,
              JSON.stringify({ width, a, b, d: hit?.distance }),
            )
            closest = Math.min(closest, hit.distance)
            covered++
          }
      }
      last = masked
    }
    assert.ok(seen)
  }
  console.log({ closest, bank, covered })
  assert.ok(bank > 1.5 && covered === 2 * 4 * 81)
})

test('Отмена до и после переноса, повторный запрос, пауза и уменьшение движения', () => {
  for (const delay of [0.2, 0.9, tracking, closed - 0.1, closed + 0.1, 5.7, 9]) {
    const { trip, camera } = setup(45)
    trip.target(true)
    for (let i = 0; i < Math.round(delay * 60); i++) trip.step(1 / 60)
    const p = trip.pose
    trip.step(0)
    assert.deepEqual(trip.pose, p)
    trip.target(false)
    for (let i = 0; i < 23 * 60; i++) trip.step(1 / 60)
    assert.equal(trip.road.mode, 'drive')
    assert.equal(camera.view, undefined)
    assert.equal(trip.road.speed, 5.5)
    trip.target(true)
    for (let i = 0; i < 180; i++) trip.step(1 / 60)
    assert.ok(camera.view)
    camera.reducedMotion = true
    trip.step(1 / 60)
    assert.equal(camera.view, undefined)
    assert.equal(trip.road.mode, 'park')
  }
})
