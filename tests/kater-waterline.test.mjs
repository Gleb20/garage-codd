import test from 'node:test'
import assert from 'node:assert/strict'
import { Box3, DoubleSide, Group, Raycaster, Texture, Vector3 } from 'three'
import { kater } from '../src/vehicles/kater/index.ts'
import { patrol } from '../src/simulation/patrol.ts'
import { voyage } from '../src/simulation/voyage.ts'
import { bridge } from '../src/world/river.ts'
import { bowVertices } from '../src/world/bow.ts'
import { createWake } from '../src/world/wake.ts'
import { geometry } from './vehicle.mjs'

test('Кормовой движитель скрыт ватерлинией, выше киля и примыкает к транцу', async () => {
  const [, car] = await geometry(kater)
  const jet = car.root.getObjectByName('Jet')
  const cover = car.root.getObjectByName('Cover')
  const box = new Box3().setFromObject(jet, true)
  const body = new Box3().setFromObject(car.root.getObjectByName('Body'), true)
  assert.ok(box.max.y < patrol.waterline && box.min.y > body.min.y)
  assert.ok(box.min.z < patrol.stern && box.max.z > patrol.stern)
  assert.equal(kater.actionFor(jet), 'jet')
  assert.equal(kater.actionFor(cover), 'jet')
})

test('Две полосы пены идут от форштевня в общей сетке с неизменной кормовой лентой', async () => {
  const [, car] = await geometry(kater)
  const hull = car.group.getObjectByName('Shell_1')
  hull.material.side = DoubleSide
  const trail = () => createWake(new Texture(), new Texture(), { value: 0 }, patrol.beam)
  const ref = trail()
  const wake = trail()
  car.wake = wake
  const trip = voyage(car, { focus() {} })
  const g = wake.mesh.geometry
  const { position, strength, uv } = g.attributes
  const ray = new Raycaster()
  const tip = new Vector3(),
    forward = new Vector3()
  assert.ok(!wake.mesh.visible)
  const start = trip.pose.stern
  ref.update(start.x, start.z, start.heading, start.speed, trip.pose.clock)
  for (let frame = 0; frame < 940; frame++) {
    trip.step(1 / 30)
    const p = trip.pose
    const { x, z, heading, speed } = p.stern
    ref.update(x, z, heading, speed, p.clock)
    const stern = ref.mesh.geometry
    assert.ok(wake.mesh.visible && g.drawRange.start === 0)
    assert.equal(wake.sternIndices, stern.drawRange.count)
    const indices = g.drawRange.count - stern.drawRange.count
    assert.ok(indices > 0 && indices <= 300)
    const first = g.index.getX(0)
    if (frame % 10 === 0) {
      for (let j = 0; j < indices; j += 3) {
        const a = g.index.getX(j),
          b = g.index.getX(j + 1),
          c = g.index.getX(j + 2)
        const signed =
          (position.getX(b) - position.getX(a)) * (position.getZ(c) - position.getZ(a)) -
          (position.getZ(b) - position.getZ(a)) * (position.getX(c) - position.getX(a))
        assert.ok(signed > 0, 'Складка носовой волны в ' + p.clock + ' с')
      }
      const half = bowVertices / 2
      const second = first + half
      for (const field of ['getX', 'getY', 'getZ'])
        assert.equal(position[field](first + 1), position[field](second + 1))
      // Гребень предпоследнего сечения, последний ряд уже без пены.
      const left = first + half - 5,
        right = second + half - 5
      const across = (i) =>
        (position.getZ(i) - p.z) * Math.cos(heading) - (position.getX(i) - p.x) * Math.sin(heading)
      assert.ok(across(left) < -patrol.beam / 2 && across(right) > patrol.beam / 2)
      assert.ok(
        strength.getX(left) < strength.getX(first + 1) &&
          strength.getX(right) < strength.getX(second + 1),
      )
      car.root.updateMatrixWorld(true)
      forward.set(Math.cos(heading), 0, Math.sin(heading))
      const q = tip.fromBufferAttribute(position, first + 1)
      q.x -= p.x
      q.z -= p.z
      assert.ok(q.y > bridge.waterY && q.y < bridge.waterY + 0.2)
      q.y = bridge.waterY
      ray.set(q, forward.clone().negate())
      const d = ray.intersectObject(hull)[0]?.distance
      assert.ok(d > 0 && d < 0.32, 'Нет контакта носа с пеной на ' + p.clock + ' с, ' + d + ' м')
      for (const [name, buffer] of Object.entries({ position, strength, uv })) {
        const used = (stern.drawRange.count / 3 + 2) * buffer.itemSize
        assert.deepEqual(
          buffer.array.subarray(0, used),
          stern.attributes[name].array.subarray(0, used),
        )
      }
    }
  }
})

test('У причала носовая волна исчезает раньше кильватера, на отходе возвращается', () => {
  const wake = createWake(new Texture(), new Texture(), { value: 0 }, patrol.beam)
  const car = { root: new Group(), wake }
  const trip = voyage(car, { focus() {}, flyover() {} })
  trip.target(true)
  let aftOnly = false
  const g = wake.mesh.geometry
  const ridge = g.index.getX(0) + 1
  let phase
  for (let i = 0; i < 30 * 30; i++) {
    trip.step(1 / 30)
    if (g.drawRange.start === 0 && wake.mesh.visible) {
      const current = g.attributes.uv.getY(ridge)
      const delta = current - phase
      if (phase !== undefined) assert.ok(Math.abs(delta - Math.round(delta)) < 0.025)
      phase = current
    }
    if (trip.pose.speed < 0.2 && wake.mesh.visible) {
      assert.ok(wake.mesh.geometry.drawRange.start > 0)
      aftOnly = true
    }
  }
  assert.ok(aftOnly && !wake.mesh.visible)
  trip.target(false)
  for (let i = 0; i < 30 * 8; i++) trip.step(1 / 30)
  assert.ok(wake.mesh.visible && wake.mesh.geometry.drawRange.start === 0)
  wake.reset()
  assert.equal(wake.mesh.geometry.drawRange.count, 0)
  assert.equal(wake.sternIndices, 0)
})
