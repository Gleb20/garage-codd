import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Quaternion, Vector3 } from 'three'
import { traffic } from '../src/simulation/traffic.ts'
import { fleet } from '../src/vehicles/registry.ts'
import { geometry } from './vehicle.mjs'

const x = new Vector3(1, 0, 0)
const column = new Vector3(0, 0.359, 1).normalize()
for (const definition of fleet) {
  test(definition.title + ' · поворот ступиц и качение на настоящей GLB', async () => {
    const [id, car] = await geometry(definition)
    const get = (name) => car.group.getObjectByName(name)
    const sim = traffic({ [id]: car }, id, { focus() {} }, () => {})
    const wheels = definition.chassis.pivots.map((name) => {
      const tag = name.slice(-2)
      const spin = get(name),
        hub = get('Steering_' + tag),
        brake = get('BrakeCaliper_' + tag)
      if (tag.startsWith('F') || id === 'poer') {
        assert.ok(hub)
        assert.equal(spin.parent, hub)
      }
      if (id === 'poer') assert.equal(brake.parent, hub)
      return { spin, hub, front: tag.startsWith('F'), brake, fixed: brake?.quaternion.clone() }
    })
    const wheel = get('SteeringWheel')
    if (id === 'poer') {
      assert.equal(
        wheel.children.reduce((sum, o) => sum + o.geometry.index.count / 3, 0),
        732,
      )
      let count = 0
      car.group.traverse((o) => {
        if (o.isMesh) count += o.geometry.index.count / 3
      })
      assert.equal(count, 79074)
    }
    const q = new Quaternion()
    for (const park of [true, false]) {
      const req = { id, park, name: park ? 'home' : 'drive' }
      sim.frame(0, req, {})
      const turns = new Set()
      for (let i = 0; i < 800; i++) {
        const previous = sim.road.travel
        sim.frame(1 / 60, req, {})
        if (!park && sim.mode === 'drive')
          assert.ok(Math.abs(sim.road.travel - previous - 80 / 3.6 / 60) < 1e-8)
        const { turn, yaw, travel } = sim.road
        if (turn) turns.add(Math.sign(turn))
        assert.ok(Math.abs(car.root.rotation.y - yaw) < 1e-8)
        for (const { spin, hub, front, brake, fixed } of wheels) {
          if (hub) assert.ok(Math.abs(hub.rotation.y - (front ? turn : 0)) < 1e-7)
          if (brake) assert.ok(brake.quaternion.equals(fixed))
          const radius = definition.chassis.radius ?? spin.userData.radius
          assert.ok(spin.quaternion.angleTo(q.setFromAxisAngle(x, -travel / radius)) < 1e-3)
        }
        if (wheel) assert.ok(wheel.quaternion.angleTo(q.setFromAxisAngle(column, 15 * turn)) < 1e-6)
        if (sim.mode === (park ? 'park' : 'drive')) break
      }
      assert.equal(turns.size, 2)
      assert.equal(sim.mode, park ? 'park' : 'drive')
      if (wheel && park) {
        sim.frame(1, req, { steer: true })
        assert.ok(
          wheel.quaternion.angleTo(q.setFromAxisAngle(column, 15 * wheels[0].hub.rotation.y)) <
            1e-6,
        )
        assert.equal(car.closed(), false)
        sim.frame(1, req, {})
        assert.equal(car.closed(), true)
        assert.ok(wheel.quaternion.angleTo(q.identity()) < 1e-6)
      }
    }
  })
}
