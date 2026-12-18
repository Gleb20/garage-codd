import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fleet, primary } from '../src/vehicles/registry.ts'
import { selectEquipment } from '../src/vehicles/equipment.ts'
import { geometry } from './vehicle.mjs'

test('Точки привязаны к реальным узлам парка, действия есть только у механизмов и маячков', async () => {
  for (const model of fleet) {
    const [, car] = await geometry(model)
    const actions = []
    assert.ok(Object.keys(model.points).length)
    for (const [id, point] of Object.entries(model.points)) {
      assert.ok(point.label && point.description && point.icon, id)
      assert.ok(car.group.getObjectByName(point.node), point.node)
      assert.ok(model.views[point.view], id)
      if (point.action) actions.push(id)
    }
    assert.deepEqual(
      actions.sort(),
      model === primary ? ['beacon', 'cargo', 'display', 'left', 'right'] : [],
    )
  }
  assert.equal(primary.points.winch.action, undefined)
})

test('Осмотр не меняет механизмы. Повторный выбор возвращает общий план', () => {
  const active = { cargo: true }
  for (const car of fleet) {
    for (const [id, point] of Object.entries(car.points)) {
      if (point.action) continue
      const start = { name: 'home', active }
      const detail = selectEquipment(car, id, start)
      assert.deepEqual(detail, { name: point.view, active })
      assert.deepEqual(selectEquipment(car, id, detail), start)
    }
    for (const id of ['steer', 'lights', 'wheels', 'tools'])
      assert.equal(selectEquipment(car, id, { name: 'home', active: {} }), undefined)
  }
})
test('Совместный показ табло и платформы сохраняет управление механизмами', () => {
  const cargo = selectEquipment(primary, 'cargo', { name: 'home', active: {} })
  const all = selectEquipment(primary, 'display', cargo)
  assert.deepEqual(all, { name: 'all', active: { cargo: true, display: true } })
  assert.equal(selectEquipment(primary, 'tools', all).name, 'tools')
  assert.deepEqual(selectEquipment(primary, 'display', all), {
    name: 'cargo',
    active: { cargo: true, display: false },
  })
})
