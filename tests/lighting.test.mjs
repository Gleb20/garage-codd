import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fleet, primary } from '../src/vehicles/registry.ts'
import { geometry } from './vehicle.mjs'
import { traffic } from '../src/simulation/traffic.ts'

test('Фары, колёса и руль недоступны из действий, деталей и показа', async () => {
  const hidden = ['lights', 'wheels', 'steer']
  for (const model of fleet) {
    for (const [id] of model.actions) assert.ok(!hidden.includes(id))
    for (const [, view, active] of model.tour?.cues ?? [])
      for (const key of [view, ...Object.keys(active)]) assert.ok(!hidden.includes(key))
    if (model.actionFor) {
      const [, car] = await geometry(model)
      car.group.traverse((part) => assert.ok(!hidden.includes(model.actionFor(part)), part.name))
    }
  }
})

test('Ночью стоянка засыпает, выезд и смена ждут только механизмов', async () => {
  const cars = Object.fromEntries(await Promise.all(fleet.map(geometry)))
  const car = cars[primary.id]
  const lamps = car.group.getObjectByName('HeadlightsOn')
  const sim = traffic(cars, primary.id, { focus() {}, vehicle() {}, exchange() {} }, () => {})
  const park = { id: primary.id, park: true, name: 'home' }
  const drive = { id: primary.id, park: false, name: 'drive' }
  assert.equal(lamps.visible, false)
  car.setNight(true)
  function run(req, active = {}, frames = 1000) {
    let moving
    for (let i = 0; i < frames; i++) {
      moving = sim.frame(1 / 60, req, active)
      assert.ok(lamps.visible)
    }
    return moving
  }
  assert.equal(run(park), false)
  assert.ok(car.closed())
  assert.equal(run(drive, {}, 1), true)
  assert.equal(sim.mode, 'leave')
  run(drive)
  assert.equal(sim.mode, 'drive')
  run(park, { cargo: true, display: true, beacon: true })
  assert.equal(car.clips.Tray.t, car.clips.Tray.d)
  const next = { ...park, id: 'moskvich' }
  run(next, {}, 1)
  assert.equal(sim.mode, 'closing')
  for (let i = 0; i < 220 && sim.mode === 'closing'; i++) run(next, {}, 1)
  assert.equal(sim.mode, 'swap')
  assert.ok(car.closed())
  assert.equal(run(next), false)
  assert.equal(sim.current, next.id)
  car.setNight(false)
  assert.equal(lamps.visible, false)
})
