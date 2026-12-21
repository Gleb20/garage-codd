import { test } from 'node:test'
import assert from 'node:assert/strict'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { cameraRig } from '../src/camera/controller.js'
import { Group, PerspectiveCamera, Vector3 } from 'three'
import { roadEye, roadSight } from '../src/camera/roadSight.ts'
import { branch, journey, roadState } from '../src/simulation/journey.ts'
import { vehicleById } from '../src/vehicles/registry.ts'

for (const id of ['kamaz', 'bus']) {
  const { length, height } = vehicleById[id].dimensions
  test(id + ' · камера в проезде над съездом, ниже консоли и вне обочин', () => {
    const { road, begin, step } = journey(47)
    for (const entering of [true, false]) {
      begin(id === 'bus')
      let count = 0
      while (road.remaining > 0) {
        step(1 / 60)
        const r = Math.abs(road.s - road.station)
        if (road.station === null || r < 15 || r > 82) continue
        const eye = new Vector3(14, 15, 37)
        roadEye(eye, road, length, height)
        assert.ok(eye.y > height && eye.y < 5.4)
        assert.ok(eye.z > 0)
        const at = Math.abs(r + (entering ? eye.z : -eye.z))
        assert.ok(Math.abs(road.x + eye.x - branch(at).x) < 1e-6)
        assert.ok(Math.hypot(eye.x, eye.z) > length * 0.5 + 3)
        count++
      }
      assert.ok(count > 100)
    }
  })
  test(id + ' · вокруг машины объектив остаётся перед боксами, деревьями и знаками', () => {
    const road = roadState(324, true)
    const target = new Vector3(0, height * 0.45, 0)
    for (const [width, screenHeight] of [
      [390, 844],
      [1180, 720],
    ]) {
      const camera = new PerspectiveCamera(
        width === 390 ? 54 : 35.8,
        width / screenHeight,
        0.045,
        420,
      )
      const sight = roadSight(camera)
      for (let i = 0; i < 200; i++) {
        const a = (i / 200) * Math.PI * 2
        const eye = new Vector3(38 * Math.sin(a), 11, 38 * Math.cos(a))
        camera.position.copy(eye)
        const fov = camera.fov
        sight.apply(target, road, length, height, 1)
        const { x, z } = camera.position
        assert.ok(x >= -8.401 && x <= 10.401 && Math.abs(z) <= 13.601)
        assert.ok(Math.hypot(x, z) > length * 0.5 + 0.7)
        assert.ok(camera.fov > fov && camera.fov < 145)
        sight.restore()
        assert.equal(camera.fov, fov)
        assert.ok(camera.position.equals(eye))
      }
    }
  })
}

test('Боковая орбита MAN проходит внутри правой опоры и под консолью', () => {
  const { length, height } = vehicleById.bus.dimensions
  for (const crossing of [0, 216, 432, 648, 864, 1080, 1296]) {
    for (const z of [-8, 0, 8]) {
      for (let s = -18; s <= 18; s++) {
        const road = roadState(crossing + z + s, false)
        const eye = new Vector3(14, 3.5, z)
        roadEye(eye, road, length, height)
        assert.ok(eye.y <= 5.05 && eye.x + road.x <= 7)
        if (s === 0 && z === 0) assert.ok(eye.x >= 10.5)
      }
    }
  }
})

function setup(t, id) {
  const prev = globalThis.matchMedia
  globalThis.matchMedia = () => ({ matches: false })
  t.after(() => {
    if (prev) globalThis.matchMedia = prev
    else delete globalThis.matchMedia
  })
  const definition = vehicleById[id]
  const camera = new PerspectiveCamera(35.8, 390 / 844, 0.045, 420)
  const orbit = new OrbitControls(camera, null)
  orbit.domElement = new EventTarget()
  const ctrl = cameraRig(
    orbit,
    camera,
    { width: 390, height: 844 },
    definition.views,
    definition.dimensions,
  )
  return { camera, orbit, ctrl }
}
test('MAN · жест задаёт оба боковых плана и высоту на прямой и под порталом', (t) => {
  for (const s of [47, 80, 213]) {
    const { camera, orbit, ctrl } = setup(t, 'bus')
    const road = roadState(s, false)
    ctrl.focus('drive', true)
    ctrl.frame(0, road)
    orbit.dispatchEvent({ type: 'start' })
    orbit.rotateUp(-1)
    ctrl.frame(0, road)
    const angle = () => Math.atan2(camera.position.x, camera.position.z)
    orbit.rotateLeft(angle() - Math.PI / 2)
    for (let i = 0; i <= 360; i++) {
      if (i) orbit.rotateLeft(Math.PI / 180)
      ctrl.frame(1 / 60, road)
      const expected = Math.PI / 2 - (i * Math.PI) / 180
      assert.ok(Math.cos(angle() - expected) > 0.999999, [s, i, angle()])
      if (i % 180 === 0) {
        assert.ok(camera.position.y < orbit.target.y + 0.5, 'Высота ' + camera.position.y)
      }
    }
    orbit.rotateUp(0.28)
    ctrl.frame(1 / 60, road)
    assert.ok(camera.position.y > orbit.target.y + 1.5)
  }
})

test('MAN · под порталом при ручном обороте нет сверхширокого бокового ракурса', (t) => {
  const { camera, orbit, ctrl } = setup(t, 'bus')
  const road = roadState(213, false)
  ctrl.focus('drive', true)
  ctrl.frame(0, road)
  orbit.dispatchEvent({ type: 'start' })
  for (let i = 0; i < 720; i++) {
    orbit.rotateLeft(Math.PI / 360)
    ctrl.frame(1 / 60, road)
    assert.ok(camera.fov < 138, 'FOV ' + camera.fov)
    const { x, y, z } = camera.position
    const lateral = x + road.x
    assert.ok(lateral < 7.08 && lateral > -16)
    if (Math.abs(z) < 1) assert.ok(y < 5.85)
    if (Math.abs(z) > 37) assert.ok(lateral <= 3.35)
  }
})
for (const id of ['bus', 'kamaz']) {
  test(id + ' · портрет, первый и следующие шаги ручной орбиты сохраняют угол обзора', (t) => {
    const { camera, orbit, ctrl } = setup(t, id)
    const park = roadState(324, true)
    ctrl.focus('home', true)
    ctrl.frame(0, park)
    orbit.dispatchEvent({ type: 'start' })
    const offset = new Vector3()
    for (let i = 0; i < 42; i++) {
      const eye = camera.position.clone(),
        fov = camera.fov,
        q = camera.quaternion.clone()
      offset.subVectors(eye, orbit.target).applyAxisAngle(new Vector3(0, 1, 0), 0.005)
      camera.position.copy(offset).add(orbit.target)
      orbit.update()
      ctrl.frame(1 / 60, park)
      assert.ok(Math.abs(camera.fov - fov) < 0.7, 'FOV ' + fov + ' → ' + camera.fov)
      assert.ok(camera.position.distanceTo(eye) < 0.2)
      assert.ok(q.angleTo(camera.quaternion) < 0.02)
    }
  })
  test(id + ' · портрет, последний кадр отлёта совпадает с началом сопровождения', (t) => {
    const { camera, ctrl } = setup(t, id)
    const spin = new Group()
    spin.position.set(1.2, 0.6, -2.8)
    ctrl.intro(
      spin,
      { distance: 3, shoulder: 0.2, radius: 0.6, diameter: 220, x: 195, y: 422 },
      0.999,
    )
    const eye = camera.position.clone(),
      fov = camera.fov,
      q = camera.quaternion.clone()
    ctrl.focus('drive', true)
    for (const dt of [0, 1 / 60]) {
      assert.ok(camera.position.distanceTo(eye) < 0.02, 'X ' + eye.x + ' → ' + camera.position.x)
      assert.ok(q.angleTo(camera.quaternion) < 0.002)
      assert.ok(Math.abs(camera.fov - fov) < 0.01)
      ctrl.frame(dt, roadState(47, false))
    }
    assert.ok(camera.position.distanceTo(eye) < 0.02)
  })
}
