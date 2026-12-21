import test from 'node:test'
import assert from 'node:assert/strict'
import { Scene, Group } from 'three'
import { tyreWater, tracks } from '../src/rendering/tyreWater.js'
import { fleet } from '../src/vehicles/registry.ts'
import { geometry } from './vehicle.mjs'

const wet = { wet: 1, dusk: 0 }
function drive() {
  const field = tracks()
  const scene = new Scene()
  const water = tyreWater(scene, field)
  const road = { x: 0, s: 1294, speed: 20 }
  const car = (id, x, z) => {
    const root = new Group()
    const definition = { route: 'road', id, chassis: { pivots: ['FL', 'FR', 'RL', 'RR'] } }
    for (const name of definition.chassis.pivots) {
      const o = new Group()
      o.name = name
      o.position.set(name.endsWith('L') ? -x : x, 0.42, name.startsWith('R') ? z : -z)
      root.add(o)
    }
    return { root, definition }
  }
  const cars = { poer: car('poer', 0.8, 1.57) }
  function frame(dt = 0.05, sample = wet, reduced = false) {
    road.s += road.speed * dt
    water.frame(dt, { road }, cars, sample, reduced)
  }
  return { field, scene, car, cars, water, road, frame }
}

test('Вода вытесняется по реальным осям всех шести наземных моделей, катер не участвует', async () => {
  for (const definition of fleet) {
    const { field, scene, water, frame, cars } = drive()
    delete cars.poer
    const [id, car] = await geometry(definition)
    cars[id] = car
    for (let i = 0; i < 30; i++) frame()
    const spray = scene.children[0]
    if (id === 'kater') {
      assert.equal(spray.visible, false)
      assert.equal(field.tyreForm.value[0].z, 0)
    } else {
      const info = field.tyreForm.value[0]
      assert.equal(info.x === 0, ['moto', 'velo'].includes(id))
      assert.ok(info.y > 0 && info.y < 0.3)
      assert.ok(info.z > 10)
      assert.ok(Math.abs(info.w - (id === 'bus' ? 8.07 : definition.chassis.wheelbase)) < 0.015)
      assert.equal(spray.visible, true)
      assert.equal(spray.layers.isEnabled(0), false)
      assert.equal(spray.layers.isEnabled(1), true)
      assert.equal(spray.geometry.instanceCount, definition.chassis.pivots.length * 40)
    }
    water.dispose()
    assert.equal(scene.children.length, 0)
  }
})
test('След остаётся на асфальте при перестроении, стареет и закрывается при остановке', () => {
  const { field, scene, road, frame } = drive()
  for (let i = 0; i < 24; i++) frame()
  const form = field.tyreForm.value[0]
  assert.ok(form.z > 19)
  assert.ok(field.tyreLine.value[0].y > 0)
  for (let i = 0; i < 8; i++) {
    road.x += 0.1
    frame()
  }
  assert.ok(field.tyreLine.value.some((p) => p.x < -0.7))
  road.speed = 0
  frame()
  assert.equal(scene.children[0].visible, false)
  assert.ok(form.z > 0)
  for (let i = 0; i < 40; i++) frame()
  assert.equal(form.z, 0)
})
test('Перенос сцены не тянет полосы через кадр, сухая дорога и reduced motion без взвеси', () => {
  const { field, scene, road, frame } = drive()
  for (let i = 0; i < 24; i++) frame()
  road.s += 216
  frame()
  assert.equal(field.tyreForm.value[0].z, 0)
  frame(0.05, wet, true)
  assert.equal(scene.children[0].visible, false)
  frame(0.05, { wet: 0, dusk: 0 })
  assert.equal(field.tyreForm.value[0].z, 0)
  assert.equal(scene.children[0].visible, false)
})

test('Две машины в кадре используют один слой взвеси и независимые следы', () => {
  const { field, scene, frame, cars, car } = drive()
  const bus = car('bus', 1.06, 3.62)
  bus.root.position.z = 12
  cars.bus = bus
  for (let i = 0; i < 15; i++) frame()
  assert.equal(scene.children.length, 1)
  assert.equal(scene.children[0].geometry.instanceCount, 320)
  assert.equal(field.tyreForm.value[1].x, 1.06)
  assert.ok(Math.abs(field.tyrePose.value[1].y - 15.62) < 1e-6)
  cars.poer.root.visible = false
  frame()
  assert.equal(field.tyreForm.value[0].x, 1.06)
  assert.equal(field.tyreForm.value[1].z, 0)
  assert.equal(scene.children[0].geometry.instanceCount, 160)
})
