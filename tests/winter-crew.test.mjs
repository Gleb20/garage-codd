import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Group, Vector3 } from 'three'
import { geometry } from './vehicle.mjs'
import { fleet } from '../src/vehicles/registry.ts'
import { mountVehicle } from '../src/rendering/vehicleEffects.js'
import { crews } from '../src/winter/coat.js'

const hooks = { apply: () => () => {} }
async function mount(definition) {
  const [, model] = await geometry(definition)
  return mountVehicle({ ...model, mount: undefined }, new Group(), hooks, hooks)
}

test('Зимняя одежда сохраняет скелет, хват, ноги и штатную экипировку на двух колёсах', async () => {
  for (const definition of fleet) {
    const car = await mount(definition)
    const { id } = definition
    const driver = car.root.getObjectByName('Driver')
    const [depth, figure] = driver.children
    const { geometry: original, skeleton, material } = figure
    const reach = () =>
      ['LeftHand', 'RightHand', 'LeftFoot', 'RightFoot'].map((name) =>
        driver.getObjectByName(name).getWorldPosition(new Vector3()).toArray(),
      )
    car.steer(0.17, 4, 1 / 30)
    const joints = reach()
    const season = crews({ vehicles: { [id]: car } })
    season.frame(0)
    const skin = figure.geometry
    assert.notEqual(skin, original, id)
    assert.equal(depth.geometry, skin)
    assert.equal(figure.skeleton, skeleton)
    assert.equal(figure.material.uniforms, material.uniforms)
    assert.deepEqual(reach(), joints)
    assert.ok(skin.index.count / 3 <= 4000, id)
    const hat = definition.seats.driver.hat
    if (hat === 'bicycle' || hat === 'motorcycle') {
      assert.deepEqual(skin.attributes.position.array, original.attributes.position.array)
      assert.deepEqual(skin.index.array, original.index.array)
    }
    if (hat !== 'cap') assert.equal(figure.material.defines[hat.toUpperCase()], 1)
    if (hat === 'tricorn') {
      const head = skeleton.bones.findIndex((b) => b.name === 'Head')
      function profile(mesh) {
        const { skinIndex, position } = mesh.attributes
        const top = []
        for (let i = 0; i < position.count; i++)
          if (skinIndex.getX(i) === head && position.getY(i) > 0)
            top.push(position.getX(i), position.getY(i), position.getZ(i))
        return top
      }
      assert.deepEqual(profile(skin), profile(original))
    }
    car.showCrew(0.27)
    assert.equal(figure.material.uniforms.fade.value, 0.27)
    car.showCrew(0)
    assert.equal(driver.visible, false)
    season.dispose()
    assert.equal(figure.geometry, original)
    assert.equal(depth.geometry, original)
    assert.equal(figure.material, material)
    car.dispose()
  }
})

test('У двух водителей при обмене свои комплекты. Зимняя сетка освобождается раньше штатной', async () => {
  const vehicles = {}
  const season = crews({ vehicles })
  for (const definition of fleet.slice(-2)) {
    vehicles[definition.id] = await mount(definition)
    season.frame(0.02)
  }
  const events = []
  for (const [id, car] of Object.entries(vehicles)) {
    const driver = car.root.getObjectByName('Driver')
    const skin = driver.children[1]
    skin.geometry.addEventListener('dispose', () => events.push(id + ' mesh'))
    skin.material.addEventListener('dispose', () => events.push(id + ' coat'))
    driver.addEventListener('removed', () => events.push(id + ' driver'))
  }
  const [a, b] = Object.keys(vehicles)
  vehicles[a].dispose()
  delete vehicles[a]
  assert.deepEqual(events, [a + ' mesh', a + ' coat', a + ' driver'])
  season.frame(0.02)
  season.dispose()
  season.dispose()
  assert.deepEqual(events.slice(3), [b + ' mesh', b + ' coat'])
  vehicles[b].dispose()
  assert.equal(events.at(-1), b + ' driver')
})
