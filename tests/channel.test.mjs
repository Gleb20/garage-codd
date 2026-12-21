import { test } from 'node:test'
import assert from 'node:assert/strict'
import { banks, waterfront } from '../src/world/banks.js'
import { streetLights } from '../src/world/night.js'
import { bankWidth, berth, bridge, promenade } from '../src/world/river.ts'
import {
  Group,
  Texture,
  MeshBasicMaterial,
  PlaneGeometry,
  BoxGeometry,
  Vector3,
  Raycaster,
} from 'three'
import { voyage } from '../src/simulation/voyage.ts'
import { createWake } from '../src/world/wake.ts'
import { kater } from '../src/vehicles/kater/index.ts'

test('На ходу несколько километров прямо, без потери скорости и истории кормы', () => {
  const wake = createWake(new Texture(), new Texture(), { value: 0 })
  const trip = voyage({ root: new Group(), views: kater.views, wake }, { focus() {} })
  const first = trip.pose
  for (let i = 0; i < 12000; i++) {
    const dt = 0.075
    trip.step(dt)
    const p = trip.pose
    assert.equal(p.speed, 5.5)
    assert.equal(p.heading, 0)
    assert.equal(p.z, first.z)
    assert.ok(Math.abs(p.x - first.x - p.distance) < 1e-6)
    if (i > 100) assert.ok(wake.mesh.visible && wake.sternIndices >= 185)
  }
})

test('Замкнуты обе кромки, общие сетки кварталов и непрерывные координаты ряби. Пирс один', () => {
  const parent = new Group()
  const lights = streetLights()
  const m = {
    trees: [0, 1, 2].map(() => new MeshBasicMaterial()),
    plane: new PlaneGeometry(),
    box: new BoxGeometry(),
    solid: new MeshBasicMaterial(),
    lights,
  }
  const { template, shore } = banks(parent, null, m, {
    shadowFade: { value: 0 },
    lampsPower: { value: 0 },
  })
  shore.update(berth.x, -berth.z)
  const pier = shore.lamps.value.filter((p) => p.w > 0 && p.y < 0)
  assert.equal(pier.length, 2)
  for (const p of pier) {
    assert.ok(Math.abs(Math.abs(p.x) - 6.65) < 1e-5)
    assert.ok(Math.abs(p.z - 12.65 + berth.z) < 1e-5)
  }
  assert.equal(shore.repeat.length, 80)
  lights.finish()
  const scroll = waterfront(parent, template, lights)
  const tiles = parent.children.filter((c) => c.name === template.name)
  const { start, length } = promenade
  assert.equal(tiles.length, 3)
  assert.equal(parent.getObjectsByProperty('name', 'Пирс').length, 1)
  const quay = template.getObjectByName('Центральная набережная')
  const count = template.children.reduce(
    (n, p) => n + ((p.geometry.index?.count ?? 0) / 3) * (p.count ?? 1),
    0,
  )
  assert.ok(count < 31000)
  for (const tile of tiles) assert.equal(tile.getObjectByName(quay.name).geometry, quay.geometry)
  lights.toggle(1)
  for (const tile of tiles) assert.equal(tile.getObjectByName('Street_glow').visible, true)
  const samples = [
    start,
    start + length,
    start + length * 2,
    start + length * 5,
    start + length * 100,
    start + length,
  ]
  for (const x of samples) {
    scroll(x - 0.01)
    const previous = tiles.map((t) => t.position.x)
    scroll(x + 0.01)
    tiles.forEach((tile, i) => {
      if (tile.position.x !== previous[i]) {
        assert.ok(x - previous[i] - start - length >= length)
        assert.ok(tile.position.x + start - x >= length)
      }
    })
    lights.update([], x)
    assert.ok(lights.nearest.value.some((p) => p.w > 0 && Math.abs(p.x) < 12))
    parent.updateMatrixWorld(true)
    const rivers = parent.getObjectsByProperty('name', 'Река')
    for (const dir of [-1, 1]) {
      const ray = new Raycaster(new Vector3(x + dir * 0.01, 8, 2), new Vector3(0, -1, 0))
      const [hit, ...others] = ray.intersectObjects(rivers)
      assert.ok(hit && !others.length)
      assert.equal(hit.object.matrixWorld.elements[12], 0)
      assert.ok(Math.abs(hit.point.y - bridge.waterY) < 1e-6)
      const edge = bankWidth(x, dir)
      assert.ok(Math.abs(edge - bankWidth(x + length, dir)) < 1e-6)
      const walls = parent
        .getObjectsByProperty('name', quay.name)
        .concat(parent.getObjectByName('Набережные'))
      for (const dx of [-0.01, 0.01]) {
        ray.ray.origin.set(x + dx, 8, dir * (edge + 2))
        const floor = ray.intersectObjects(walls)[0]
        assert.ok(Math.abs(floor.point.y - bridge.waterY - berth.deck) < 1e-5)
      }
    }
  }
  lights.toggle(0)
  for (const tile of tiles) assert.equal(tile.getObjectByName('Street_glow').visible, false)
  lights.dispose()
})
