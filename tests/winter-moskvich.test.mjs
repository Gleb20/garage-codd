import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Box3, Vector3, Group } from 'three'
import { geometry } from './vehicle.mjs'
import { moskvich } from '../src/vehicles/moskvich/index.ts'
import { parcels } from '../src/winter/parcels.js'
import { screens } from '../src/winter/screens.js'

test('Москвич · багажник на рейлингах не заслоняет камеры и не входит в ход двери', async () => {
  const [, car] = await geometry(moskvich)
  const { luggage, lamps } = parcels('moskvich')
  const box = new Box3().setFromObject(luggage, true).union(new Box3().setFromObject(lamps, true))
  const cameras = new Box3().setFromObject(car.group.getObjectByName('Cameras'), true)
  assert.ok(cameras.min.y - box.max.y > 0.001, 'Нижняя кромка камер')
  assert.ok(box.min.x < -0.48 && box.max.x > 0.48)
  assert.ok(luggage.geometry.attributes.position.count / 3 + 2 <= 2000)
  const lift = car.group.getObjectByName('Lift')
  for (let i = 0; i < 100; i++) {
    car.step(0.025, { cargo: i < 50, lightbar: true })
    car.root.updateMatrixWorld(true)
    assert.ok(new Box3().setFromObject(lift, true).min.z > box.max.z + 0.2)
  }
  for (const item of [lamps, luggage]) {
    item.geometry.dispose()
    item.material.map?.dispose()
    item.material.dispose()
  }
})

test('Праздничные полосы оставляют проекты на месте и освобождают мониторы при обмене', (t) => {
  const original = globalThis.document
  globalThis.document = {
    createElement: () => ({ getContext: () => ({ fillRect() {}, fillText() {} }) }),
  }
  t.after(() => {
    if (original) globalThis.document = original
    else delete globalThis.document
  })
  const mount = () => ({ group: new Group() })
  const vehicles = { moskvich: mount(), kater: mount() }
  const boards = [{ root: new Group() }, { root: new Group() }]
  const pack = screens({ vehicles, road: { billboard: { boards } } })
  pack.frame()
  const mosaic = vehicles.moskvich.group.children[0]
  assert.ok(new Box3().setFromObject(mosaic).containsPoint(mosaic.position))
  for (const { root } of boards) assert.ok(new Box3().setFromObject(root).max.y < -1.5)
  let disposed = 0
  mosaic.material.map.addEventListener('dispose', () => disposed++)
  delete vehicles.moskvich
  pack.frame()
  assert.equal(mosaic.parent, null)
  assert.equal(disposed, 1)
  const monitor = vehicles.kater.group.children[0]
  assert.ok(monitor.position.distanceTo(new Vector3(-0.964, 2.4, -2.788)) < 0.07)
  pack.dispose()
  for (const { root } of boards) assert.equal(root.children.length, 0)
  assert.equal(vehicles.kater.group.children.length, 0)
  assert.equal(disposed, 1)
})
