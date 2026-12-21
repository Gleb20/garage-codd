import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Group, PerspectiveCamera } from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { fleet } from '../src/vehicles/registry.ts'
import { cameraRig } from '../src/camera/controller.js'
import { traffic } from '../src/simulation/traffic.ts'

// Траектории проверяем без рендера. Положение кузовов и стыки в WebGL
// дополнительно проверяют camera-viewer, transfer-viewer и velo-exchanges.
function pair(from, to, park, width, height, instant) {
  const name = park ? 'home' : 'drive'
  const cars = {}
  for (const definition of [from, to]) {
    const { dimensions, views, chassis, id } = definition
    const root = new Group()
    root.visible = definition === from
    cars[id] = { definition, ...dimensions, views, root, wheelbase: chassis.wheelbase, roll() {} }
  }
  const camera = new PerspectiveCamera(35.8, width / height, 0.045, 420)
  const orbit = new OrbitControls(camera, null)
  orbit.domElement = new EventTarget()
  orbit.domElement.style = {}
  orbit.domElement.ownerDocument = new EventTarget()
  const ctrl = cameraRig(orbit, camera, { width, height }, from.views, from.dimensions)
  const sim = traffic(cars, from.id, ctrl, () => {})
  const { length, height: h } = from.dimensions
  ctrl.vehicle(length, h, from.views, from.route === 'cycle', sim.road.yaw, from.route === 'water')
  ctrl.focus('drive', true)
  const before = { id: from.id, park, name }
  const after = { id: to.id, park, name }
  const label = [from.id, to.id, name, width, instant].join(' · ')
  function step(request, dt) {
    sim.frame(dt, request, {})
    ctrl.frame(dt, sim.road)
    camera.updateMatrixWorld()
  }
  step(before, 0)
  for (let i = 0; park && i < 600 && sim.mode !== 'park'; i++) step(before, 0.05)
  step(before, 2)
  assert.equal(sim.mode, park ? 'park' : 'drive', label)
  let frames = 0
  while (sim.current !== to.id && frames < 1200) {
    step(after, 1 / 60)
    frames++
    assert.ok(
      camera.matrixWorld.elements.every(Number.isFinite) && camera.fov > 0 && camera.fov < 180,
      label,
    )
    assert.equal(orbit.enabled, sim.current === to.id, label)
  }
  assert.equal(sim.current, to.id, label)
  assert.equal(sim.mode, park ? 'park' : 'drive', label)
  assert.equal(cars[from.id].root.visible, false, label)
  assert.equal(cars[to.id].root.visible, true, label)
  assert.equal(sim.origin, undefined, label)
  assert.equal(sim.cutOffset, undefined, label)
  if (instant) assert.equal(frames, 1, label)
  ctrl.dispose()
}

for (const [width, height] of [
  [390, 844],
  [1366, 820],
]) {
  test('Все направления из движения и осмотра · ' + width + '×' + height, (t) => {
    const original = globalThis.matchMedia
    t.after(() => {
      if (original) globalThis.matchMedia = original
      else delete globalThis.matchMedia
    })
    for (const matches of [false, true]) {
      globalThis.matchMedia = () => ({ matches })
      for (const park of [false, true]) {
        for (const from of fleet)
          for (const to of fleet) if (from !== to) pair(from, to, park, width, height, matches)
      }
    }
  })
}
