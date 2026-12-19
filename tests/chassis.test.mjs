import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Group, AnimationClip } from 'three'
import { bindModel } from '../src/vehicles/loadFleet.ts'
import { rollingRig } from '../src/vehicles/wheels.ts'
import { moskvich } from '../src/vehicles/moskvich/index.ts'

const simple = { ...moskvich, clips: [], createRig: rollingRig }

function model(pivots) {
  const scene = new Group()
  for (const name of pivots) {
    const wheel = new Group()
    wheel.name = name
    wheel.userData.radius = 0.4
    scene.add(wheel)
  }
  return { scene, animations: [] }
}

for (const pivots of [[], ['WheelSpin_F', 'WheelSpin_R']]) {
  test('Шасси с числом колёс ' + pivots.length, () => {
    const gltf = model(pivots)
    const car = bindModel(
      {
        ...simple,
        chassis: { pivots, wheelbase: pivots.length ? 1.4 : 0 },
      },
      gltf,
    )
    car.roll(0.8)
    for (const node of gltf.scene.children) assert.equal(node.rotation.x, -2)
  })
}

test('Свой контроллер получает клипы, управляет механизмом и закрытием', () => {
  const gltf = model([])
  gltf.animations.push(new AnimationClip('Open', 1, []))
  let closed = true
  const car = bindModel(
    {
      ...moskvich,
      chassis: { pivots: [], wheelbase: 0 },
      clips: ['Open'],
      createRig({ animations }) {
        assert.equal(animations, gltf.animations)
        return {
          roll() {},
          step(dt, on) {
            closed = !on.open
            return !closed
          },
          closed: () => closed,
        }
      },
    },
    gltf,
  )
  assert.equal(car.animations, gltf.animations)
  assert.equal(car.step(0.1, { open: true }), true)
  assert.equal(car.closed(), false)
  car.step(0.1, {})
  assert.equal(car.closed(), true)
  assert.throws(
    () => bindModel({ ...moskvich, clips: ['Open'] }, model(moskvich.chassis.pivots)),
    /clip/i,
  )
})

test('Обычное шасси отвергает подмену осей и неверный радиус', () => {
  const names = moskvich.chassis.pivots
  for (const pivots of [names.slice(1), [...names.slice(1), names[1]], [...names, 'WheelSpin_X']])
    assert.throws(() => bindModel(simple, model(pivots)), /pivot/i)
  const gltf = model(names)
  gltf.scene.children[0].userData.radius = 0
  assert.throws(() => bindModel(simple, gltf), /radius/i)
})
