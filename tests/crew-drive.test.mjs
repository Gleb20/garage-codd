import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Group, Line3, Texture, Vector3 } from 'three'
import { mountVehicle } from '../src/rendering/vehicleEffects.js'
import { traffic } from '../src/simulation/traffic.ts'
import { fleet } from '../src/vehicles/registry.ts'
import { geometry } from './vehicle.mjs'

// Настоящие узлы GLB и обычный монтаж, кроме световых текстур Canvas.
async function mount(definition) {
  const [, car] = await geometry(definition)
  const hooks = { apply: () => () => {} }
  return mountVehicle({ ...car, mount: undefined }, new Group(), hooks, hooks, new Texture())
}
const frameCamera = { focus() {}, vehicle() {}, exchange() {} }
const getDriver = (car) => car.root.getObjectByName('Driver')
const opacity = (car) =>
  getDriver(car).children.find((o) => o.material?.colorWrite).material.uniforms.fade.value

for (const definition of fleet.filter((v) => v.route === 'road')) {
  test(definition.title + ' · хват на ободе и поза на всём съезде и выезде', async () => {
    const car = await mount(definition)
    const {
      id,
      seats: { driver },
    } = definition
    const sim = traffic({ [id]: car }, id, frameCamera, () => {})
    const wheel = car.group.getObjectByName('SteeringWheel')
    const radius = { poer: 0.165, moskvich: 0.167, kamaz: 0.24, bus: 0.222, moto: 0.391 }[id]
    const joint = (name) => getDriver(car).getObjectByName(name).getWorldPosition(new Vector3())
    const checkPose = () => {
      const arms = []
      for (const side of [-1, 1]) {
        const label = side < 0 ? 'Left' : 'Right'
        const hand = joint(label + 'Hand'),
          elbow = joint(label + 'Elbow')
        const grip = wheel.localToWorld(new Vector3(side * radius, 0, 0))
        assert.ok(grip.distanceTo(hand) < 1e-6, 'кисть на вращающемся ободе')
        assert.ok(Math.abs(elbow.distanceTo(hand) - driver.scale * 0.318) < 1e-6)
        const support = side < 0 ? driver.leftFoot : driver.rightFoot
        assert.ok(
          joint(label + 'Foot').distanceTo(
            (car.riderFrame ?? car.root).localToWorld(new Vector3(...support)),
          ) < 1e-6,
        )
        arms.push(new Line3(elbow, hand))
      }
      for (let i = 0; i <= 12; i++) {
        const point = arms[0].at(i / 12, new Vector3())
        assert.ok(
          arms[1].closestPointToPoint(point, true, new Vector3()).distanceTo(point) >
            0.11 * driver.scale,
          'просвет предплечий',
        )
      }
    }
    for (const park of [true, false]) {
      const req = { id, park, name: park ? 'home' : 'drive' }
      const dest = park ? 'park' : 'drive'
      let fade = opacity(car),
        middle = false
      for (let frame = 0; frame < 900; frame++) {
        sim.frame(1 / 60, req, {})
        checkPose()
        const value = opacity(car)
        if (value > 0 && value < 1) middle = true
        assert.ok(Math.abs(fade - value) < 0.055)
        assert.ok(park ? fade >= value : fade <= value)
        fade = value
        if (!park && sim.road.speed > 0) assert.equal(fade, 1)
        if (sim.mode === dest) break
      }
      assert.ok(middle)
      assert.equal(sim.mode, dest)
      assert.equal(getDriver(car).visible, !park)
      if (park) assert.equal(sim.frame(0.05, req, {}), false)
    }
    const driverRoot = getDriver(car)
    car.dispose()
    assert.equal(driverRoot.parent, null)
  })
}

test('Водители при обмене в пути, отмене выезда и смене на стоянке', async () => {
  const [poer, moskvich, kamaz] = await Promise.all(fleet.map(mount))
  const cars = { poer, moskvich, kamaz }
  const sim = traffic(cars, 'poer', frameCamera, () => {})
  function step(id, park, dt) {
    return sim.frame(dt, { id, park, name: park ? 'home' : 'drive' }, {})
  }
  step('moskvich', false, 1)
  assert.equal(opacity(poer), 1)
  assert.equal(opacity(moskvich), 1)
  step('moskvich', false, 3)
  step('moskvich', true, 0)
  step('moskvich', true, sim.road.remaining)
  assert.equal(opacity(moskvich), 0)
  step('moskvich', false, 0.24)
  assert.equal(opacity(moskvich), 0.5)
  assert.equal(sim.road.speed, 0)
  assert.equal(step('moskvich', true, 0.12), true)
  assert.ok(opacity(moskvich) < 0.5)
  assert.equal(step('moskvich', true, 0.13), false)
  step('kamaz', true, 0.24)
  assert.equal(opacity(moskvich), 0.5)
  assert.equal(opacity(kamaz), 1)
  step('kamaz', true, 0.42)
  assert.equal(opacity(moskvich), 1)
  step('kamaz', true, 1.7)
  assert.ok(Math.abs(opacity(kamaz) - 0.5) < 1e-6)
  step('kamaz', true, 0.25)
  assert.equal(sim.current, 'kamaz')
  assert.equal(opacity(kamaz), 0)
  assert.equal(step('kamaz', true, 0.1), false)
  for (const car of Object.values(cars)) car.dispose()
})
