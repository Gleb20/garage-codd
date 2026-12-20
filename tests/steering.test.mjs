import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Quaternion, Vector3 } from 'three'
import { traffic } from '../src/simulation/traffic.ts'
import { fleet } from '../src/vehicles/registry.ts'
import { geometry } from './vehicle.mjs'

const x = new Vector3(1, 0, 0)
const columns = {
  moto: [1, Math.tan((28 * Math.PI) / 180), 4592, 64745],
  poer: [0.359, 1, 722, 79074],
  moskvich: [0.505, 1, 3088, 68997],
  bus: [1, 0.48, 1452, 77514],
  kamaz: [1, 0.325, 1348, 79993],
}
for (const definition of fleet.filter((v) => v.route === 'road')) {
  test(definition.title + ' · поворот ступиц и качение на настоящей GLB', async () => {
    const [id, car] = await geometry(definition)
    const get = (name) => car.group.getObjectByName(name)
    const sim = traffic({ [id]: car }, id, { focus() {} }, () => {})
    const wheels = definition.chassis.pivots.map((name) => {
      const tag = name.slice(-2)
      const spin = get(name),
        hub = get('Steering_' + tag),
        brake = get((id === 'kamaz' ? 'BrakeShield_' : 'BrakeCaliper_') + tag)
      assert.ok(hub)
      assert.equal(spin.parent, hub)
      assert.equal(brake.parent, hub)
      return { spin, hub, front: tag.startsWith('F'), tag, brake, fixed: brake?.quaternion.clone() }
    })
    const wheel = get('SteeringWheel')
    const [y, z, moving, total] = columns[id]
    const column = new Vector3(0, y, z).normalize()
    assert.ok(wheel, 'нужен вращающийся руль')
    assert.equal(
      wheel.children
        .filter((o) => o.isMesh)
        .reduce((sum, o) => sum + o.geometry.index.count / 3, 0),
      moving,
    )
    let count = 0
    car.group.traverse((o) => {
      if (o.isMesh) count += o.geometry.index.count / 3
    })
    assert.equal(count, total)
    const q = new Quaternion()
    for (const dt of [1 / 60, 1 / 24, 1 / 30, 1 / 120, 0.09]) {
      maneuver(true, dt)
      maneuver(false, dt)
    }
    function maneuver(park, dt) {
      const req = { id, park, name: park ? 'home' : 'drive' }
      sim.frame(0, req, {})
      const turns = new Set()
      for (let i = 0; i < Math.ceil(16 / dt); i++) {
        const previous = sim.road.travel
        sim.frame(dt, req, {})
        if (!park && sim.mode === 'drive')
          assert.ok(Math.abs(sim.road.travel - previous - (80 / 3.6) * dt) < 1e-8)
        const { turn, yaw, travel } = sim.road
        if (turn) turns.add(Math.sign(turn))
        assert.ok(Math.abs(car.root.rotation.y - yaw) < 1e-8)
        for (const { spin, hub, front, tag, brake, fixed } of wheels) {
          if (hub)
            assert.ok(
              Math.abs(
                hub.rotation.y -
                  (front && id !== 'moto'
                    ? turn
                    : tag.startsWith('T')
                      ? -Math.atan((Math.tan(turn) * 1.47) / 6.6)
                      : 0),
              ) < 1e-7,
            )
          if (brake) assert.ok(brake.quaternion.equals(fixed))
          const radius = definition.chassis.radius ?? spin.userData.radius
          assert.ok(spin.quaternion.angleTo(q.setFromAxisAngle(x, -travel / radius)) < 1e-3)
        }
        assert.ok(
          wheel.quaternion.angleTo(q.setFromAxisAngle(column, (id === 'moto' ? 1 : 15) * turn)) <
            1e-6,
        )
        if (sim.mode === (park ? 'park' : 'drive')) break
      }
      assert.equal(turns.size, 2)
      assert.equal(sim.mode, park ? 'park' : 'drive')
      if (id === 'poer' && park) {
        const before = wheels[0].spin.quaternion.clone()
        assert.equal(sim.frame(1, req, { steer: true, wheels: true, lights: true }), false)
        assert.ok(wheels[0].spin.quaternion.equals(before))
        assert.ok(!get('HeadlightsOn').visible)
        assert.equal(car.closed(), true)
        assert.ok(wheel.quaternion.angleTo(q.identity()) < 1e-6)
      }
    }
  })
}
