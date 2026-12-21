import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Group, Vector3 } from 'three'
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
  function run(req, active = {}, frames = 1320) {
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
  for (const { id, runningLights: layout, indicators, route } of fleet) {
    if (route !== 'road') {
      assert.equal(layout, undefined)
      continue
    }
    assert.ok(layout, id)
    const root = new Group()
    const blink = turnSignals(root, indicators)
    const lights = runningLights(root, layout, id === 'poer')
    const count = (prefix) =>
      root.children.filter((m) => m.name.startsWith(prefix) && m.visible).length
    blink.indicate('right')
    for (const on of [false, 0.4, true, 0.2, false]) {
      lights.setNight(on)
      assert.equal(count('Running_'), id === 'poer' && on === true ? 2 : 4)
      for (const end of ['front', 'rear']) {
        const lamp = root.getObjectByName('Running_' + end + '_left')
        const { rear, power } = lamp.material.uniforms
        assert.equal(rear.value, Number(end === 'rear'))
        if (!on) {
          assert.ok(power.value > 0.8)
          assert.ok(lamp.scale.y < layout[end].height)
        }
        if (on === true && (id !== 'poer' || end === 'front')) {
          assert.equal(power.value, 1)
          assert.equal(lamp.scale.y, layout[end].height)
        }
      }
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

test('Янтарная пара следует за указателями на повороте, гаснет при отмене, обмене и рассвете', () => {
  for (const definition of fleet.filter((v) => v.route === 'road')) {
    const { update, uniforms } = pavementLights()
    const root = new Group()
    const frame = definition.id === 'moto' ? new Group() : root
    if (frame !== root) {
      root.add(frame)
      frame.rotation.set(0.02, 0, -0.35)
    }
    const signals = turnSignals(frame, definition.indicators)
    const car = { root, definition, ...definition.dimensions, signalLamps: signals.lenses }
    const second = { root: new Group(), ...primary.dimensions, definition: primary }
    const cars = { second, car }
    const axis = uniforms.signalAxis.value
    const points = uniforms.signalLights.value
    uniforms.headlights.value = 1
    for (const side of ['left', 'right']) {
      const sign = side === 'right' ? 1 : -1
      root.position.set(sign * 3.1, 0, -12)
      root.rotation.y = -sign * 0.91
      signals.indicate(side)
      update(cars)
      assert.deepEqual(axis.toArray(), [Math.sin(root.rotation.y), Math.cos(root.rotation.y), sign])
      for (const [i, end] of ['front', 'rear'].entries()) {
        const expected = new Vector3().fromArray(definition.indicators[end][side])
        frame.localToWorld(expected)
        assert.ok(points[i].distanceTo(expected) < 1e-8, definition.id + ' ' + end)
      }
      signals.indicate(null)
      update(cars)
      assert.equal(axis.z, 0)
      signals.indicate(side)
      root.visible = false
      update(cars)
      assert.equal(axis.z, 0)
      root.visible = true
      update(cars)
      assert.equal(axis.z, sign)
      uniforms.headlights.value = 0
      update(cars)
      assert.equal(axis.z, 0)
      uniforms.headlights.value = 1
    }
    signals.dispose()
    update(cars)
    assert.equal(axis.z, 0)
    update({})
    assert.equal(axis.z, 0)
  }
})

test('Ближний свет привязан к проекторам и задаёт разнос пятен, повторители синхронны', async () => {
  const { mountVehicle } = await import('../src/rendering/vehicleEffects.js')
  const { daylight } = await import('../src/simulation/conditions.ts')
  const hooks = { apply: () => () => {} }
  for (const definition of fleet.filter((v) => v.route === 'road')) {
    const [, model] = await geometry(definition)
    const car = mountVehicle({ ...model, mount: undefined }, new Group(), hooks, hooks)
    const { id, lowBeam } = definition
    const { update, uniforms } = pavementLights()
    car.root.visible = true
    update({ [id]: car })
    assert.equal(uniforms.spread.value.x, (lowBeam.right[0] - lowBeam.left[0]) / 2)
    for (const phase of [0, 0.6, 1, 0]) {
      const light = daylight(phase)
      car.illuminate(light)
      for (const mode of ['left', 'right', null]) {
        car.indicate(mode)
        for (const side of ['left', 'right']) {
          const lens = (role) => car.root.getObjectByName(role + '_front_' + side)
          assert.deepEqual(lens('LowBeam').position.toArray(), lowBeam[side])
          assert.equal(lens('LowBeam').visible, light.headlights > 0)
          assert.equal(lens('Running').visible, true)
          assert.equal(lens('Indicator').visible, side === mode)
          assert.equal(!!lens('Repeater'), id !== 'moto')
          if (lens('Repeater')) assert.equal(lens('Repeater').visible, side === mode)
          assert.equal(!!lens('Fog'), id !== 'moskvich')
          if (id === 'moskvich')
            assert.ok(lens('Running').position.y > lens('LowBeam').position.y + 0.2)
        }
      }
    }
    car.dispose()
  }
})
