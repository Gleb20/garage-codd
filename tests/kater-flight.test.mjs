import test from 'node:test'
import assert from 'node:assert/strict'
import { Group, PerspectiveCamera, Vector3 } from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { cameraRig } from '../src/camera/controller.js'
import { traffic } from '../src/simulation/traffic.ts'
import { relativeZ, serviceActive, sectors } from '../src/world/ring.ts'
import { bridge, bankWidth } from '../src/world/river.ts'
import { primary, vehicleById } from '../src/vehicles/registry.ts'

const target = (id, park = false) => ({ id, park, name: park ? 'home' : 'drive' })
function rig(width) {
  const height = width === 1366 ? 820 : 844
  const camera = new PerspectiveCamera(35.8, width / height, 0.045, 420)
  const orbit = new OrbitControls(camera, null)
  orbit.domElement = new EventTarget()
  orbit.domElement.style = {}
  const ctrl = cameraRig(orbit, camera, { width, height }, primary.views)
  const cars = {}
  for (const id of ['poer', 'velo', 'kater']) {
    const v = vehicleById[id]
    cars[id] = {
      ...v.dimensions,
      views: v.views,
      root: new Group(),
      wheelbase: v.chassis.wheelbase,
      roll() {},
    }
  }
  const sim = traffic(cars, 'poer', ctrl, () => {})
  function frame(req, dt = 1 / 60) {
    sim.frame(dt, req, {})
    ctrl.frame(dt, sim.road)
    camera.updateMatrixWorld()
  }
  function reach(req) {
    for (
      let i = 0;
      i < 1000 && (sim.current !== req.id || sim.mode !== (req.park ? 'park' : 'drive'));
      i++
    )
      frame(req)
    assert.equal(sim.current, req.id)
    assert.equal(sim.mode, req.park ? 'park' : 'drive')
  }
  function eye() {
    const { s, x } = sim.origin ?? sim.road
    return new Vector3(x, 0, relativeZ(bridge.s, s)).add(camera.position)
  }
  return { sim, camera, frame, reach, eye }
}

function check(width, from, id, time) {
  const { frame, sim, camera, eye, reach } = rig(width)
  const drive = target(from),
    next = target(id)
  reach(drive)
  frame(drive, from === 'kater' ? time - sim.boat.clock : (time - sim.road.distance) / 6)
  frame(drive, 0)
  let angle = 0,
    shift = 0,
    below = 0,
    wall = 0
  let q = camera.quaternion.clone(),
    p = eye()
  for (let i = 0; i < 900; i++) {
    frame(next)
    const v = eye()
    angle = Math.max(angle, q.angleTo(camera.quaternion))
    shift = Math.max(shift, p.distanceTo(v))
    if (
      v.x >= bridge.minX - 0.5 &&
      v.x <= bridge.maxX + 0.5 &&
      Math.abs(v.z) < 10.5 &&
      v.y > -1.6 &&
      v.y < 0.2
    )
      below++
    if (v.y < -1.65 && Math.abs(v.z) >= bankWidth(v.x, Math.sign(v.z))) wall++
    q.copy(camera.quaternion)
    p = v
    if (sim.current === id) break
  }
  assert.equal(sim.current, id)
  return { width, from, id, time, angle, shift, below, wall }
}

for (const width of [390, 1366])
  test('Переходы у пролёта, непрерывный азимут и ранний монтаж площадки · ' + width, (t) => {
    const old = globalThis.matchMedia
    globalThis.matchMedia = () => ({ matches: false })
    t.after(() => {
      if (old) globalThis.matchMedia = old
      else delete globalThis.matchMedia
    })
    for (const [from, id, time] of [
      ['kater', 'velo', 43],
      ['kater', 'velo', 49],
      ['velo', 'kater', 288],
      ['kater', 'poer', 105.785096],
      ['kater', 'poer', 36],
      ['kater', 'poer', 80],
    ]) {
      const pass = check(width, from, id, time)
      console.log(pass)
      assert.ok(
        pass.angle < 0.14 && pass.shift < 7 && !pass.below && !pass.wall,
        JSON.stringify(pass),
      )
    }
    const { reach, sim, frame, camera } = rig(width)
    const drive = target('kater'),
      park = target('kater', true)
    reach(drive)
    frame(drive, 48 - sim.boat.clock)
    frame(drive, 0)
    for (let i = 0; i < 15; i++) frame(park)
    for (let i = 0; i < 120; i++) {
      const q = camera.quaternion.clone(),
        p = camera.position.clone()
      frame(drive)
      assert.ok(
        q.angleTo(camera.quaternion) < 0.05 && p.distanceTo(camera.position) < 0.6,
        'Отмена на изгибе ' + i,
      )
    }
    reach(park)
    const next = target('poer', true)
    for (let i = 0; i < 900 && sim.current !== 'poer'; i++) {
      frame(next)
      assert.ok(serviceActive(sectors[5], sim.station, 0, false))
    }
    assert.equal(sim.current, 'poer')
    assert.equal(sim.road.station, 1188)
  })
