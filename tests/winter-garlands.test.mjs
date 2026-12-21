import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Box3, Triangle, Vector3 } from 'three'
import { vehicleById } from '../src/vehicles/registry.ts'
import { garlands } from '../src/winter/garlands.js'
import { geometry } from './vehicle.mjs'
import { faces, tree, collisions } from './clearance.mjs'

const anchors = {
  moto: ['Frame', 'LeftLid', 'RightLid', 'TopLid'],
  velo: ['Frame', 'WheelSpin_FX', 'WheelSpin_RX', 'CaseLid'],
  kater: ['Body'],
}
const signals = {
  moto: ['BeamParts_2', 'Shell_5'],
  velo: ['TailLamp'],
  kater: ['SidelightsParts', 'SidelightsParts_1', 'Projector', 'WiperPort', 'WiperStarboard'],
}
// Зоны покрытия на неподвижной части модели, по обе стороны от продольной оси.
const trims = {
  moto: [
    (x, y, z) => x > 0.45 && y < 0.65 && z > 0.55,
    (x, y, z) => x > 0.14 && y > 1.41 && z < -0.39,
    (x, y, z) => x > 0.27 && y > 0.7 && z < -0.2,
  ],
  velo: [
    (x, y, z) => x > 0.21 && z > 0.5 && y < 0.74,
    (x, y, z) => x > 0.11 && y > 0.815 && z > 0.7,
  ],
  kater: [
    (x, y, z) => x > 1.28 && y < 2.08 && z > -2.4 && z < -0.5,
    (x, y, z) => x > 0.5 && y > 2.74 && z < -1.5,
    (x, y, z) => x < 0.8 && y < 1.5 && z < -4.85,
  ],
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
      assert.ok(triangles > 0 && triangles <= 2000, String(triangles))
      const owner = id === 'kater' ? 'Body' : 'Frame'
      const points = strings.find((node) => node.parent.name === owner).geometry.attributes.position
      for (const sign of [-1, 1]) {
        const side = Array.from({ length: points.count }, (_, i) =>
          new Vector3().fromBufferAttribute(points, i),
        ).filter((p) => p.x * sign > 0)
        for (const zone of trims[id])
          assert.ok(
            side.some((p) => zone(Math.abs(p.x), p.y, p.z)),
            String(zone),
          )
      }
      // Четыре сантиметра под источники света и щётки в исходной позе.
      car.group.updateWorldMatrix(true, true)
      const bounds = signals[id].map((name) =>
        new Box3().setFromObject(car.group.getObjectByName(name)).expandByScalar(0.04),
      )
      const triangle = new Triangle()
      for (const wire of wires) {
        const { position, normal, color } = wire.geometry.attributes
        for (const data of [position, normal, color]) assert.ok(data.array.every(Number.isFinite))
        for (let i = 0; i < position.count; i += 3) {
          triangle.a.fromBufferAttribute(position, i).applyMatrix4(wire.matrixWorld)
          triangle.b.fromBufferAttribute(position, i + 1).applyMatrix4(wire.matrixWorld)
          triangle.c.fromBufferAttribute(position, i + 2).applyMatrix4(wire.matrixWorld)
          for (const box of bounds) assert.ok(!box.intersectsTriangle(triangle))
        }
      }
      if (unload)
        t.diagnostic(
          triangles +
            ' треугольников, ' +
            bulbs +
            ' огней, ' +
            (wires.length + strings.length) +
            ' объектов',
        )
      if (id === 'kater' && unload) {
        // Утилита проверки пересечений работает с индексированной сеткой.
        const g = wires[0].geometry
        g.setIndex(Array.from({ length: g.attributes.position.count }, (_, i) => i))
        const trim = tree(faces(car.group, wires[0]))
        for (let i = 0; i <= 100; i++) {
          car.setVoyage({ phase: 'leave', speed: 4, clock: 8, distance: 13 }, i / 100, false)
          car.group.updateMatrixWorld(true)
          for (const name of ['FendersParts', 'FendersParts_1']) {
            const mesh = car.group.getObjectByName(name)
            for (const face of faces(car.group, mesh))
              collisions(trim, face, (key) => assert.fail(i + ' / ' + key))
          }
        }
        g.setIndex(null)
      }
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
