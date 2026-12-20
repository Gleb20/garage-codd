import test from 'node:test'
import assert from 'node:assert/strict'
import { Group, Matrix4, PerspectiveCamera, Vector3 } from 'three'
import { ConvexHull } from 'three/addons/math/ConvexHull.js'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { cameraRig } from '../src/camera/controller.js'
import { riverTransfer } from '../src/simulation/riverTransfer.ts'
import { journey, cruise } from '../src/simulation/journey.ts'
import { fleet, vehicleById } from '../src/vehicles/registry.ts'
import { bridge, bankWidth } from '../src/world/river.ts'
import { relativeZ } from '../src/world/ring.ts'
import { geometry } from './vehicle.mjs'

const road = fleet.filter((v) => v.route === 'road')
function stub(v) {
  return {
    ...v.dimensions,
    views: v.views,
    definition: v,
    root: new Group(),
    roll() {},
    wheelbase: v.chassis.wheelbase,
  }
}
function play(land, width, height, s, boat = stub(vehicleById.kater), phase = 0) {
  const size = { width, height }
  const camera = new PerspectiveCamera(35.8, width / height, 0.045, 420)
  const orbit = new OrbitControls(camera, null)
  orbit.domElement = new EventTarget()
  orbit.domElement.style = {}
  const ctrl = cameraRig(orbit, camera, size, land.views, land)
  const route = journey(s)
  if (phase) ctrl.frame(phase, route.road)
  ctrl.exchange(true)
  const crossing = riverTransfer(route, land, boat, true, false, ctrl)
  let time = 0
  function step(dt) {
    time += dt
    route.step(dt)
    const { origin, complete } = crossing.step(dt)
    ctrl.frame(dt, crossing.landing ? crossing.destination.road : route.road)
    camera.updateMatrixWorld()
    land.root.updateMatrixWorld(true)
    const eye = new Vector3(origin.x, 0, relativeZ(bridge.s, origin.s)).add(camera.position)
    const z = relativeZ(bridge.s, origin.s) + land.root.position.z
    return { complete, origin, eye, z, time }
  }
  return { step, camera, route, crossing, ctrl }
}
function normal(t) {
  const old = globalThis.matchMedia
  const setting = { matches: false }
  globalThis.matchMedia = () => setting
  t.after(() => {
    if (old) globalThis.matchMedia = old
    else delete globalThis.matchMedia
  })
  return setting
}
test('Съёмка МКАД → река. На настиле подъём, затем катер выходит из-под моста', (t) => {
  normal(t)
  for (const s of [47, 432, 1068, 1295.99, 4298]) {
    const { step, route, crossing, camera } = play(stub(road[0]), 390, 844, s)
    let deck = false,
      emerge = false,
      peak = 0,
      arrived = false
    for (let i = 0; i < 870; i++) {
      const { eye, z, time, complete } = step(1 / 60)
      assert.ok(Math.abs(route.road.travel - time * cruise) < 1e-6)
      const water = crossing.destination.road
      if (time > 3 && z <= 10 && z >= -10 && eye.y > 5 && eye.x < 6) deck = true
      if (deck) peak = Math.max(peak, eye.y)
      if (deck && water.x >= 8 && water.x <= 10 && eye.x > 12 && eye.y < 0) {
        const c = new Vector3(water.x, -5.3, bridge.s - water.s)
          .sub(eye)
          .add(camera.position)
          .project(camera)
        if (Math.abs(c.x) < 0.8 && Math.abs(c.y) < 0.8 && c.z < 1) emerge = true
      }
      if (complete) {
        arrived = true
        break
      }
    }
    assert.ok(
      deck && emerge && arrived && peak > 11,
      JSON.stringify({ s, deck, emerge, arrived, peak }),
    )
  }
})

test('До въезда на мост вся машина остаётся в кадре при подаче пролёта · пять GLB', async (t) => {
  normal(t)
  const p = new Vector3(),
    pv = new Matrix4()
  for (const v of road) {
    const [, land] = await geometry(v)
    const hull = new ConvexHull().setFromObject(land.root)
    const points = new Set(
      hull.faces.flatMap((f) => [f.edge, f.edge.next, f.edge.prev].map((e) => e.head().point)),
    )
    for (const [w, h] of [
      [320, 844],
      [390, 844],
      [1366, 820],
      [2560, 720],
    ])
      for (const phase of [0, 28]) {
        const { step, camera, crossing } = play(land, w, h, 176.1, undefined, phase)
        let lastS,
          held,
          switched = 0
        for (let i = 0; i < 235; i++) {
          const { origin, time } = step(1 / 60)
          if (lastS != null && Math.abs(lastS - origin.s) > 3) {
            switched++
            assert.ok(crossing.cutOffset >= 0 && crossing.cutOffset < 1 / 60)
          }
          lastS = origin.s
          if (held) {
            assert.ok(camera.position.distanceTo(held.eye) < 1e-6)
            assert.ok(camera.quaternion.angleTo(held.q) < 1e-6)
            assert.equal(camera.fov, held.fov)
          }
          if (!held && time >= 1.08) {
            held = { eye: camera.position.clone(), q: camera.quaternion.clone(), fov: camera.fov }
            const radius = camera.position.distanceTo(new Vector3(0, v.id === 'moto' ? 1 : 1.4, 0))
            if (v.id === 'bus') assert.ok(radius >= 20.5 - 1e-6)
            if (v.id === 'moto') assert.ok(radius >= 7.2 && radius <= 7.8)
          }
          pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(
            land.root.matrixWorld,
          )
          let x = 0,
            y = 0,
            z = 0
          for (const vertex of points) {
            p.copy(vertex).applyMatrix4(pv)
            x = Math.max(x, Math.abs(p.x))
            y = Math.max(y, Math.abs(p.y))
            z = Math.max(z, Math.abs(p.z))
          }
          assert.ok(
            x > 0 && x < 0.96 && y < 0.96 && z < 1,
            JSON.stringify({ id: v.id, phase, time, w, x, y, z }),
          )
        }
        assert.equal(switched, 1)
      }
  }
})

test('Без сдвига плиты камера проходит к мосту без опоры', (t) => {
  normal(t)
  const { step, crossing } = play(stub(road[0]), 390, 844, 975)
  for (const dt of [2.28, 0.05, 0.05]) {
    step(dt)
    assert.equal(crossing.cutOffset, undefined)
  }
})

test('Дуга без скачков ракурса, пересечения настила, портала и фонарей, выход в сопровождение', (t) => {
  normal(t)
  let peakAngle = 0,
    peakStep = 0,
    minBank = Infinity
  for (const v of road)
    for (const [w, h] of [
      [320, 844],
      [1366, 820],
      [2560, 720],
    ]) {
      const { step, camera } = play(stub(v), w, h, 1081)
      let before,
        q,
        previous,
        switched = false
      for (let i = 0; i < 850; i++) {
        const { eye, origin, time, complete } = step(1 / 60)
        const jumped = previous && Math.abs(previous.s - origin.s) > 3
        if (jumped) switched = true
        if (before && !jumped) peakStep = Math.max(peakStep, before.distanceTo(eye))
        if (q) peakAngle = Math.max(peakAngle, q.angleTo(camera.quaternion))
        if (switched) {
          const { x, y, z } = eye
          const msg = JSON.stringify({ x, y, z, v: v.id, w, time })
          if (x < 8.5 && x > -40.5 && Math.abs(z) < 10.5) assert.ok(y > 1.3, msg)
          if (Math.abs(z - 3) < 1.1 && x < 5.2) assert.ok(y < 5.7 || y > 9, msg)
          if (Math.abs(z + 6) < 0.5 && x > 2.45 && x < 6) assert.ok(y > 10.2, msg)
          if (y < -0.1) minBank = Math.min(minBank, bankWidth(x, Math.sign(z)) - Math.abs(z))
        }
        before = eye
        q = camera.quaternion.clone()
        previous = origin
        if (complete) break
      }
      assert.ok(switched)
    }
  console.log({ peakAngle, peakStep, minBank })
  assert.ok(peakAngle < 0.14 && peakStep < 1.6 && minBank > 1.5)
})

test('Сокращение движения во время перелёта сразу возвращает сопровождение катера', (t) => {
  const setting = normal(t)
  for (const stamp of [0, 1.3, 2.3, 3.8, 5.2, 8.5, 10.6]) {
    setting.matches = false
    const { step, crossing, camera } = play(stub(road[0]), 390, 844, 1068)
    for (let i = 0; i < stamp * 60; i++) step(1 / 60)
    setting.matches = true
    const { complete, origin } = step(1 / 60)
    assert.ok(complete && crossing.landing)
    assert.equal(origin.x, crossing.destination.road.x)
    assert.equal(origin.s, crossing.destination.road.s)
    assert.ok(camera.position.toArray().every(Number.isFinite))
  }
})

test('При обходе борта нос и корма остаются в кадре, включая узкий портрет', async (t) => {
  normal(t)
  const [, boat] = await geometry(vehicleById.kater)
  const p = new Vector3(),
    pv = new Matrix4(),
    mat = new Matrix4()
  for (const [w, h] of [
    [320, 844],
    [390, 844],
    [768, 1024],
    [1024, 768],
    [1366, 820],
  ]) {
    const { step, camera } = play(stub(road[0]), w, h, 47, boat)
    for (let i = 1; i <= 220; i++) {
      step(0.05)
      if (i < 140) continue
      boat.root.updateMatrixWorld(true)
      pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
      let width = 0
      boat.root.traverseVisible((obj) => {
        if (!obj.isMesh) return
        const attr = obj.geometry.attributes.position
        mat.multiplyMatrices(pv, obj.matrixWorld)
        for (let j = 0; j < attr.count; j++)
          width = Math.max(width, Math.abs(p.fromBufferAttribute(attr, j).applyMatrix4(mat).x))
      })
      assert.ok(width > 0 && width <= 1, JSON.stringify({ w, h, time: i / 20, width }))
    }
  }
})
