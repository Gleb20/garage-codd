import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PerspectiveCamera, Vector3 } from 'three'
import { vehicleById } from '../src/vehicles/registry.ts'
import { geometry } from './vehicle.mjs'
import { wheelCamera, sceneTime } from '../src/camera/intro.js'
import { frameView } from '../src/camera/views.ts'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { cameraRig } from '../src/camera/controller.js'
import { traffic } from '../src/simulation/traffic.ts'
import { cruise } from '../src/simulation/journey.ts'

const near = (a, b, tol = 1e-5) => assert.ok(Math.abs(a - b) < tol, a + ' ≠ ' + b)

test('Замедление всей сцены без скачка скорости на стыках и зависимости от частоты кадров', () => {
  for (const duration of [0.8, 1.6]) {
    const scale = 1.6 / cruise
    const at = (t) => sceneTime(t, duration, scale)
    near(at(0), 0)
    near(at(duration * 0.19), duration * 0.19 * scale)
    near((at(duration) - at(duration - 1e-5)) / 1e-5, 1)
    for (const fps of [24, 30, 60, 120]) {
      let previous = scale
      for (let i = 1; i <= duration * fps; i++) {
        const rate = (at(i / fps) - at((i - 1) / fps)) * fps
        assert.ok(rate >= previous - 1e-8 && rate <= 1 + 1e-8)
        previous = rate
      }
    }
  }
})

for (const [id, radius, lip, depth, shoulder] of [
  ['poer', 0.386, 0.242, 0.114, 0.092],
  ['moskvich', 0.32985, 0.232, 0.107, 0.081],
  ['kamaz', 0.612, 0.321, 0.144, 0.074],
  ['bus', 0.51, 0.305, 0.149, 0.092],
]) {
  test(id + ' · проекция вершин переднего правого колеса и выход в drive', async () => {
    const carDef = vehicleById[id]
    const [, car] = await geometry(carDef)
    const spin = car.root.getObjectByName('WheelSpin_FR')
    const { dimensions: d, views } = carDef
    car.roll(1.37 * radius)
    car.root.updateMatrixWorld(true)
    const centre = spin.getWorldPosition(new Vector3())
    const axis = new Vector3(1, 0, 0).transformDirection(spin.matrixWorld)
    const vertices = []
    spin.traverse((mesh) => {
      if (!mesh.isMesh) return
      const attr = mesh.geometry.attributes.position
      for (let i = 0; i < attr.count; i++) {
        const v = new Vector3().fromBufferAttribute(attr, i).applyMatrix4(mesh.matrixWorld)
        const p = spin.worldToLocal(v.clone())
        if (Math.abs(Math.hypot(p.y, p.z) - lip) < 1e-6 && Math.abs(p.x - depth) < 1e-6)
          vertices.push(v)
      }
    })
    assert.ok(vertices.length >= 40)
    for (const [width, height] of [
      [1366, 820],
      [390, 844],
      [844, 390],
      [320, 568],
    ]) {
      const size = { width, height }
      const camera = new PerspectiveCamera(35.8, width / height, 0.045, 420)
      const drive = frameView(
        'drive',
        views,
        size,
        Math.max(d.length / 5.31, d.height / 2.26, 0.84),
        (d.height - 2.12) * 0.51,
      )
      const diameter = Math.min(0.67 * width, 0.55 * height, 470) / 1.055
      const wheel = {
        x: width / 2 + 6,
        y: height / 2 - 30,
        diameter,
        radius,
        shoulder,
        distance: 4.2,
      }
      wheelCamera(camera, spin, wheel, size, drive, 0)
      const screen = (p) => {
        const v = p.clone().project(camera)
        return new Vector3(((1 + v.x) * width) / 2, ((1 - v.y) * height) / 2, 0)
      }
      const c = screen(centre)
      near(c.x, wheel.x)
      near(c.y, wheel.y)
      near(axis.dot(camera.getWorldDirection(new Vector3())), -1)
      const expected = (((diameter * lip) / radius) * 4.2) / (4.2 + shoulder - depth)
      for (const v of vertices) near(screen(v).distanceTo(c) * 2, expected, 0.001)
      const top = screen(spin.localToWorld(new Vector3(0, lip, 0))).sub(c)
      near(Math.atan2(top.x, -top.y), 1.37)
      const end = drive.target
        .clone()
        .add(
          new Vector3().setFromSphericalCoords(
            drive.radius,
            Math.PI / 2 - drive.elevation,
            drive.azimuth,
          ),
        )
      wheelCamera(camera, spin, wheel, size, drive, 1)
      near(camera.position.distanceTo(end), 0)
      near(camera.fov, drive.fov)
      near(camera.view.offsetY / height, drive.offset)
    }
  })
}

test('MAN · у конца отлёта, drive и первого сопровождения одна дистанция', async (t) => {
  const prev = globalThis.matchMedia
  globalThis.matchMedia = () => ({ matches: false })
  t.after(() => {
    if (prev) globalThis.matchMedia = prev
    else delete globalThis.matchMedia
  })
  const bus = vehicleById.bus
  const [, car] = await geometry(bus)
  for (const [width, height] of [
    [768, 1366],
    [720, 1280],
    [320, 844],
    [390, 844],
  ]) {
    const camera = new PerspectiveCamera(35.8, width / height, 0.045, 420)
    const orbit = new OrbitControls(camera, null)
    orbit.domElement = new EventTarget()
    const ctrl = cameraRig(orbit, camera, { width, height }, bus.views, bus.dimensions)
    const sim = traffic({ bus: car }, 'bus', ctrl, () => {})
    const request = { id: 'bus', park: false, name: 'drive' }
    sim.frame(0.45, request, {})
    ctrl.intro(
      car.group.getObjectByName('WheelSpin_FR'),
      { x: width / 2, y: height / 2, diameter: 220, distance: 4.2, shoulder: 0.092, radius: 0.51 },
      1,
    )
    const eye = camera.position.clone()
    ctrl.focus('drive', true)
    near(eye.distanceTo(camera.position), 0)
    sim.frame(1 / 60, request, {})
    ctrl.frame(1 / 60, sim.road)
    assert.ok(eye.distanceTo(camera.position) < 0.01)
  }
})
