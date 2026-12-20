import { test } from 'node:test'
import assert from 'node:assert/strict'
import { geometry } from './vehicle.mjs'
import { vehicleById } from '../src/vehicles/registry.ts'

for (const [id, actions] of Object.entries({
  poer: { cargo: 'TrayEquipment', left: 'EquipmentShelves', right: 'EquipmentShelves' },
  kamaz: { air: 'Compressor', power: 'Generator', rescue: 'Extinguishers', locker: 'Cables' },
})) {
  test(id + ' · снаряжение видно с первого движения люка до полного закрытия', async () => {
    const [, vehicle] = await geometry(vehicleById[id])
    const visible = (name) => vehicle.group.getObjectByName(name).visible
    for (const [key, name] of Object.entries(actions)) {
      assert.equal(visible(name), false, name)
      vehicle.step(0.016, { [key]: true })
      assert.equal(visible(name), true, name)
      vehicle.step(0.64, { [key]: true })
      vehicle.step(0.05, {})
      assert.equal(visible(name), true, name)
      vehicle.step(4, {})
      vehicle.step(4, {})
      vehicle.step(4, {})
      assert.equal(visible(name), false, name)
    }
    if (id === 'kamaz') assert.equal(visible('Recovery'), true)
    if (id === 'poer') {
      vehicle.step(2, { left: true, right: true })
      vehicle.step(2, { right: true })
      assert.equal(visible('EquipmentShelves'), true)
    }
  })
}
