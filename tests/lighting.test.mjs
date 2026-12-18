import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Group } from 'three'
import { runningLights, turnSignals } from '../src/rendering/turnSignals.ts'
import { pavementLights } from '../src/world/night.js'
import { fleet, primary } from '../src/vehicles/registry.ts'
import { geometry } from './vehicle.mjs'
import { traffic } from '../src/simulation/traffic.ts'

test('Фары, колёса и руль недоступны из действий, деталей и показа', async () => {
  const hidden = ['lights', 'wheels', 'steer']
  for (const model of fleet) {
    for (const id of Object.keys(model.points)) assert.ok(!hidden.includes(id))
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

test('Габариты и фары не меняют указатели, обе пары снимаются при обмене', () => {
  for (const { runningLights: layout, indicators } of fleet) {
    if (!layout) continue
    const root = new Group()
    const blink = turnSignals(root, indicators)
    const lights = runningLights(root, layout)
    const count = (prefix) =>
      root.children.filter((m) => m.name.startsWith(prefix) && m.visible).length
    blink.indicate('right')
    for (const on of [false, true, true, false]) {
      lights.setNight(on)
      assert.equal(count('Running_'), on ? 4 : 0)
      assert.equal(count('Indicator_'), 2)
    }
    lights.dispose()
    assert.equal(root.children.length, 4)
    blink.dispose()
    assert.equal(root.children.length, 0)
  }
})

test('Луч следует за кузовом, при обмене учитываются только видимые машины', () => {
  const { update, uniforms } = pavementLights()
  const [a, b] = uniforms.beams.value
  const cars = Object.fromEntries(
    fleet.slice(0, 2).map(({ id, dimensions }) => [id, { root: new Group(), ...dimensions }]),
  )
  cars.poer.root.position.z = -8
  cars.moskvich.root.position.z = 12
  cars.moskvich.root.visible = false
  cars.poer.root.rotation.y = 0.72
  update(cars)
  assert.deepEqual(a.toArray(), [Math.cos(0.72), Math.sin(0.72), -8, cars.poer.length * 0.5])
  assert.equal(b.w, 0)
  cars.moskvich.root.visible = true
  update(cars)
  assert.deepEqual(b.toArray(), [1, 0, 12, cars.moskvich.length * 0.5])
  cars.poer.root.visible = false
  update(cars)
  assert.equal(b.w, 0)
  assert.equal(a.z, 12)
})
