import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 } from 'three'
import { vehicleById } from '../src/vehicles/registry.ts'
import { garlands } from '../src/winter/garlands.js'
import { geometry } from './vehicle.mjs'

const anchors = {
  moto: ['LeftLid', 'RightLid', 'TopLid'],
  velo: ['Frame', 'WheelSpin_FX', 'WheelSpin_RX', 'CaseLid'],
  kater: ['Body'],
}
for (const [id, names] of Object.entries(anchors)) {
  test('Новогодние гирлянды · ' + id + ' · привязка, лимит, сезон и выгрузка', async (t) => {
    const [, car] = await geometry(vehicleById[id])
    const ctx = {
      environment: { sample: { dusk: 0.8 } },
      ctrl: { reducedMotion: false },
      gl: { domElement: { height: 708 } },
      vehicles: {},
    }
    const season = garlands(ctx)
    season.frame(0.2)
    for (const unload of [true, false]) {
      ctx.vehicles[id] = car
      season.frame(0.2)
      season.frame(0.2)
      const wires = car.group.getObjectsByProperty('name', 'WinterWire')
      const strings = car.group.getObjectsByProperty('name', 'WinterBulbs')
      for (const parts of [wires, strings])
        assert.deepEqual(parts.map((item) => item.parent.name).sort(), [...names].sort())
      const triangles = wires.reduce(
        (sum, node) => sum + node.geometry.attributes.position.count / 3,
        0,
      )
      const bulbs = strings.reduce((sum, node) => sum + node.geometry.attributes.position.count, 0)
      assert.ok(triangles > 0 && triangles <= 4000)
      if (unload)
        t.diagnostic(
          triangles +
            ' треугольников, ' +
            bulbs +
            ' огней, ' +
            (wires.length + strings.length) +
            ' объектов',
        )
      const { time, night, height } = strings[0].material.uniforms
      assert.equal(time.value, 0.4)
      assert.equal(night.value, 0.8)
      assert.equal(height.value, 708)
      ctx.ctrl.reducedMotion = true
      season.frame(1)
      assert.equal(time.value, 0)
      ctx.ctrl.reducedMotion = false
      const resources = new Set(
        [...wires, ...strings].flatMap((item) => [item.geometry, item.material]),
      )
      assert.equal(resources.size, 2 * names.length + 2)
      const freed = []
      for (const resource of resources)
        resource.addEventListener('dispose', () => freed.push(resource))
      const lids = wires.filter((node) => node.parent.name.endsWith('Lid'))
      const position = (node) =>
        node.localToWorld(new Vector3().fromBufferAttribute(node.geometry.attributes.position, 0))
      const before = lids.map(position)
      if (lids.length) {
        car.step(1.2, { left: true, right: true, top: true, case: true })
        for (const [i, lid] of lids.entries())
          assert.ok(position(lid).distanceTo(before[i]) > 0.015)
        car.step(1.2, {})
        for (const [i, lid] of lids.entries()) assert.ok(position(lid).distanceTo(before[i]) < 1e-5)
      }
      if (unload) {
        car.group.removeFromParent()
        assert.ok(wires.every((item) => !item.parent))
        delete ctx.vehicles[id]
        season.frame(0.1)
        car.root.add(car.group)
      } else {
        season.dispose()
        season.dispose()
      }
      assert.equal(freed.length, resources.size)
      assert.deepEqual(new Set(freed), resources)
      assert.ok(!car.group.getObjectByName('WinterWire'))
      assert.ok(!car.group.getObjectByName('WinterBulbs'))
    }
  })
}
