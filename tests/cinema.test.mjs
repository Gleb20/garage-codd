import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PerspectiveCamera, Vector3, Matrix4, Spherical } from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { ConvexHull } from 'three/addons/math/ConvexHull.js'
import { fleet, vehicleById } from '../src/vehicles/registry.ts'
import { cameraRig } from '../src/camera/controller.js'
import { roadState } from '../src/simulation/journey.ts'
import { patrolJourney } from '../src/simulation/patrol.ts'
import { bridge, bankWidth } from '../src/world/river.ts'
import { geometry } from './vehicle.mjs'

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a))
const near = (a, b, epsilon = 1e-7) => assert.ok(Math.abs(a - b) < epsilon, a + ' ≠ ' + b)
function setup(t, model = vehicleById.poer, width = 1366, height = 820) {
  const pref = { matches: false }
  const prev = globalThis.matchMedia
  globalThis.matchMedia = () => pref
  t.after(() => {
    globalThis.matchMedia = prev
  })
  const camera = new PerspectiveCamera(35.8, width / height, 0.045, 420)
  const orbit = new OrbitControls(camera, null)
  orbit.domElement = new EventTarget()
  const rig = cameraRig(orbit, camera, { width, height }, model.views, model.dimensions)
  const road = roadState(47, false)
  const { length, height: h } = model.dimensions
  if (model.route === 'water') Object.assign(road, { x: 39, s: 1080, yaw: -Math.PI / 2 })
  rig.vehicle(length, h, model.views, model.route === 'cycle', road.yaw, model.route === 'water')
  rig.focus('drive', true)
  const frame = (dt) => {
    rig.frame(dt, road)
    camera.updateMatrixWorld()
  }
  const angle = () =>
    new Spherical().setFromVector3(camera.position.clone().sub(orbit.target)).theta
  function input(turn, zoom, end = true) {
    orbit.dispatchEvent({ type: 'start' })
    camera.position
      .sub(orbit.target)
      .applyAxisAngle(new Vector3(0, 1, 0), turn)
      .multiplyScalar(zoom)
      .add(orbit.target)
    orbit.update()
    if (end) orbit.dispatchEvent({ type: 'end' })
    frame(0)
  }
  frame(0)
  return { camera, orbit, rig, road, pref, frame, angle, input }
}

test('Вращение и зум оставляют ручной ракурс на 12 с после последнего ввода. Жест прерывает возврат', (t) => {
  const { camera, orbit, input, frame, angle } = setup(t)
  input(-0.88, 0.82, false)
  const first = camera.position.clone()
  frame(14)
  near(first.distanceTo(camera.position), 0)
  orbit.dispatchEvent({ type: 'end' })
  frame(11.9)
  input(0, 0.77)
  const last = camera.position.clone(),
    manual = angle()
  frame(12)
  near(last.distanceTo(camera.position), 0)
  frame(1.25)
  assert.ok(last.distanceTo(camera.position) > 0.3)
  assert.ok(wrap(angle() - manual) >= -1e-7 && wrap(angle() - manual) < 0.6)
  input(0.1, 1)
  const interrupted = camera.position.clone()
  frame(12)
  near(interrupted.distanceTo(camera.position), 0)
  frame(2.5)
  const at = angle()
  frame(4)
  assert.ok(wrap(angle() - at) > 0.04)
})

test('Стоянка, переход, скрытая вкладка и сокращённое движение не запускают возврат', (t) => {
  const { camera, orbit, rig, road, pref, input, frame } = setup(t)
  input(-0.5, 0.78)
  const p = camera.position.clone()
  frame(5)
  road.mode = 'enter'
  frame(30)
  road.mode = 'drive'
  rig.exchange(true)
  frame(30)
  rig.exchange(false)
  orbit.domElement.ownerDocument = { hidden: true }
  frame(30)
  orbit.domElement.ownerDocument.hidden = false
  frame(7)
  near(camera.position.distanceTo(p), 0)
  pref.matches = true
  frame(30)
  near(camera.position.distanceTo(p), 0)
  pref.matches = false
  road.mode = 'park'
  rig.focus('home', true)
  input(-0.2, 0.9)
  const home = camera.position.clone()
  frame(40)
  near(camera.position.distanceTo(home), 0)
})

for (const name of ['merge', 'drive'])
  test(name + ' · после ручного отдаления сохраняется первый кадр проезда', (t) => {
    for (const [id, seconds] of [
      ['kamaz', 41],
      ['bus', 16],
      ['poer', 39],
    ]) {
      const { camera, rig, road, input, frame } = setup(t, vehicleById[id], 390, 844)
      frame(seconds)
      input(0, 1.4)
      frame(1)
      const position = camera.position.clone()
      const fov = camera.fov
      if (name === 'merge') road.mode = 'enter'
      rig.focus(name, false, name === 'merge' ? 3.41 : undefined)
      frame(1 / 60)
      near(camera.fov, fov, 0.1)
      near(position.distanceTo(camera.position), 0, 0.01)
    }
  })

test('Положение щита не меняет проезд', (t) => {
  const a = setup(t),
    b = setup(t)
  for (let i = 0; i < 120; i++) {
    a.road.s = 70 + i
    b.road.s = 470 + i
    a.frame(0.08)
    b.frame(0.08)
    near(a.camera.position.distanceTo(b.camera.position), 0)
    near(a.camera.fov, b.camera.fov)
  }
})

for (const model of fleet)
  test(model.id + ' · один плавный оборот за 48 с, габариты GLB с полями', async (t) => {
    const [, car] = await geometry(model)
    const hull = new ConvexHull().setFromObject(car.root)
    const points = [
      ...new Set(
        hull.faces.flatMap((f) => [f.edge, f.edge.next, f.edge.prev].map((e) => e.head().point)),
      ),
    ]
    if (model.route === 'cycle' || model.id === 'moto') points.push(new Vector3(0, 2.02, -0.15))
    for (const [width, height] of [
      [320, 844],
      [390, 844],
      [768, 1366],
      [1366, 820],
    ]) {
      const { frame, angle, camera, road } = setup(t, model, width, height)
      const matrix = new Matrix4(),
        pose = new Matrix4().makeRotationY(road.yaw)
      if (model.route === 'water') pose.setPosition(0, -7.55, 0)
      const p = new Vector3()
      let last = angle(),
        turn = 0,
        peak = 0,
        held = 0,
        bound = 0,
        vertical = 0
      for (let i = 1; i <= 58 * 30; i++) {
        frame(1 / 30)
        const now = angle(),
          step = wrap(now - last)
        assert.ok(step >= -1e-6, 'реверс ' + [width, i, step])
        if (i > 10 * 30) turn += step
        if (step < 0.0001) held++
        peak = Math.max(peak, step)
        last = now
        if (i % 3) continue
        matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(pose)
        for (const v of points) {
          p.copy(v).applyMatrix4(matrix)
          assert.ok(p.z < 1 && p.z > -1, 'глубина ' + [width, i, p.z])
          bound = Math.max(bound, Math.abs(p.x))
          vertical = Math.max(vertical, Math.abs(p.y))
        }
      }
      near(turn, Math.PI * 2, 0.002)
      assert.ok(peak < 0.023 && held > 45, 'скорость ' + [width, peak, held])
      assert.ok(bound < 0.94 && vertical < 0.96, 'границы ' + [width, bound, vertical])
    }
  })

test('За 2,5 с возврат подхватывает ближайший проезд, включая его скорость и поле зрения', (t) => {
  for (const model of fleet) {
    const live = setup(t, model, 390, 844)
    const expected = setup(t, model, 390, 844)
    // На втором круге выбираем участок без упора в обочину.
    // Интеграл разгона составляет половину интервала возврата.
    live.frame(52.5)
    expected.frame(52.5)
    live.input(0, 0.82)
    const from = live.camera.position.clone()
    live.frame(12)
    live.frame(0.001)
    near(live.camera.position.distanceTo(from), 0, 1e-4)
    for (const delta of [2.499, 1 / 60, 0.42]) {
      live.frame(delta)
      expected.frame(delta === 2.499 ? 1.25 : delta)
      near(live.camera.position.distanceTo(expected.camera.position), 0, 1e-5)
      near(live.camera.fov, expected.camera.fov, 1e-4)
      near(live.camera.view.offsetX, expected.camera.view.offsetX, 0.001)
    }
  }
})

test('Уменьшение движения отключает автоматическую орбиту и сохраняет ручную', (t) => {
  for (const model of fleet) {
    const { rig, camera, pref, input, frame } = setup(t, model)
    pref.matches = true
    rig.focus('drive', true)
    frame(0)
    const p = camera.position.clone()
    frame(55)
    near(p.distanceTo(camera.position), 0)
    input(0.23, 0.88)
    const q = camera.position.clone()
    assert.ok(p.distanceTo(q) > 0.1)
    frame(50)
    near(q.distanceTo(camera.position), 0)
  }
})

test('MAN и КамАЗ · ручная орбита держит оба свеса и сохраняет зум', async (t) => {
  for (const id of ['bus', 'kamaz']) {
    const model = vehicleById[id]
    const [, car] = await geometry(model)
    const hull = new ConvexHull().setFromObject(car.root)
    const pts = [...new Set(hull.faces.map((f) => f.edge.head().point))]
    for (const [w, h] of [
      [390, 844],
      [1366, 820],
    ]) {
      for (const second of [0, 6, 41]) {
        const { frame, input, camera, orbit } = setup(t, model, w, h)
        frame(second)
        const before = camera.fov
        input(0, 1, false)
        near(camera.fov, before)
        const matrix = new Matrix4(),
          point = new Vector3()
        for (let i = 0; i < 360; i++) {
          orbit.rotateLeft(((second === 6 ? -1 : 1) * Math.PI) / 180)
          frame(1 / 60)
          matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
          for (const p of pts) {
            point.copy(p).applyMatrix4(matrix)
            assert.ok(
              Math.max(Math.abs(point.x), Math.abs(point.y)) < 1 && point.z < 1,
              [id, w, second, i, point.x, point.y].join('/'),
            )
          }
          // На прямой справа у MAN всего 7,1 м. В ручном профиле приоритет
          // у высоты жеста. Под порталом есть отдельный более узкий предел.
          const cap = id === 'bus' ? (w < h ? 152 : 96) : w < h ? 128 : 78
          assert.ok(camera.fov < cap, [id, w, second, i, camera.fov].join('/'))
        }
        near(camera.fov, before, 1e-4)
        const size = camera.fov
        orbit.dollyIn(0.8)
        frame(0)
        assert.ok(camera.fov < size)
      }
    }
  }
})

test('MAN · подхват у обочины и из крупного плана сохраняет направление и плавный угол обзора', (t) => {
  for (const [phase, turn, zoom] of [
    [16, 0, 0.82],
    [28, 0, 0.12],
    [5, -2, 0.12],
    [40, 1.3, 1.68],
  ]) {
    const { frame, input, angle, camera } = setup(t, vehicleById.bus, 390, 844)
    frame(phase)
    input(turn, zoom)
    frame(12)
    for (let i = 0; i < 151; i++) {
      const before = angle(),
        field = camera.fov
      frame(1 / 60)
      const delta = wrap(angle() - before)
      assert.ok(delta >= -1e-6 && delta < 0.01, 'угол ' + [phase, i, delta])
      assert.ok(Math.abs(camera.fov - field) < 2.5, 'обзор ' + [phase, i, field, camera.fov])
    }
  }
})

test('Катер · высокая ручная орбита плавно проходит под мостом и стыкуется с возвратом', (t) => {
  const { road, frame, input, camera } = setup(t, vehicleById.kater, 390, 844)
  const route = patrolJourney(false)
  function move(dt) {
    const { x, s, heading, speed } = route.step(dt)
    Object.assign(road, { x, s, yaw: -Math.PI / 2 - heading, speed })
    frame(dt)
  }
  move(20)
  input(-Math.PI / 4, 1.3)
  const start = camera.position.clone()
  assert.ok(start.y > 7)
  let peak = 0
  for (let i = 0; i < 120; i++) {
    const prev = camera.position.clone()
    move(0.1)
    peak = Math.max(peak, prev.distanceTo(camera.position))
    if (i === 100) {
      // На подходе к пролёту шаг с нулевым временем не должен
      // повторно ограничивать уже показанную орбиту.
      const here = camera.position.clone()
      assert.ok(here.y < start.y && here.y > -2.14)
      for (let j = 0; j < 20; j++) frame(0)
      near(here.distanceTo(camera.position), 0)
    }
  }
  assert.ok(peak < 0.65, 'шаг за 100 мс ' + peak)
  const last = camera.position.clone()
  near(last.y, -2.14)
  const x = road.x + last.x
  const z = bridge.s - road.s + last.z
  assert.ok(Math.abs(z) <= bankWidth(x, Math.sign(z)) - 1.55 + 1e-8)
  const rotation = camera.quaternion.clone()
  move(0.001)
  assert.ok(last.distanceTo(camera.position) < 0.01)
  assert.ok(rotation.angleTo(camera.quaternion) < 0.002)
})

test('MAN · выход из ручного зума к съезду и общему плану начинается без скачка', (t) => {
  for (const name of ['merge', 'lift']) {
    const { frame, input, camera, rig } = setup(t, vehicleById.bus, 320, 844)
    frame(6)
    input(0.4, 0.35)
    const eye = camera.position.clone()
    const fov = camera.fov
    if (name === 'lift') rig.exchange(true)
    rig.focus(name, false, 1.04)
    frame(0)
    near(fov, camera.fov)
    near(eye.distanceTo(camera.position), 0)
    frame(1 / 60)
    assert.ok(Math.abs(fov - camera.fov) < 1)
  }
})
