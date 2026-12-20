import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Group } from 'three'
import { traffic } from '../src/simulation/traffic.ts'
import { fleet } from '../src/vehicles/registry.ts'
import { turnSignals } from '../src/rendering/turnSignals.ts'

test('Четыре указателя на каждой машине, общая фаза, очистка после обмена', () => {
  for (const { indicators } of fleet.filter((v) => v.route === 'road')) {
    const root = new Group()
    const lamps = turnSignals(root, indicators)
    const meshes = root.children
    assert.equal(meshes.length, 4)
    for (const side of [null, 'right', null, 'left', null]) {
      lamps.indicate(side)
      const visible = meshes.filter((m) => m.visible)
      assert.equal(visible.length, side ? 2 : 0)
      if (!side) continue
      assert.deepEqual(visible.map((m) => Math.sign(m.position.z)).sort(), [-1, 1])
      for (const m of visible) {
        assert.equal(Math.sign(m.position.x), side === 'right' ? 1 : -1)
        assert.ok(m.material.depthTest)
        assert.ok(!m.castShadow && !m.material.depthWrite)
      }
    }
    let disposed = 0
    for (const item of [meshes[0].geometry, meshes[0].material])
      item.addEventListener('dispose', () => disposed++)
    lamps.dispose()
    assert.equal(disposed, 2)
    assert.equal(root.children.length, 0)
  }
})

test('Указатель ведёт манёвр при контррулении, смене запроса, закрытии и обмене', () => {
  for (const dt of [1 / 120, 1 / 60, 1 / 30, 1 / 24, 0.09]) {
    const cars = {}
    let closed = true
    for (const { id, chassis } of fleet)
      cars[id] = {
        root: new Group(),
        wheelbase: chassis.wheelbase,
        roll() {},
        closed: () => closed,
        indicate(side) {
          this.lit = side
        },
      }
    const sim = traffic(cars, 'poer', { focus() {}, vehicle() {}, exchange() {} }, () => {})
    function frame(park, id = 'poer') {
      const car = cars[sim.current]
      sim.frame(dt, { id, park, name: park ? 'home' : 'drive' }, { beacon: true })
      const { mode, elapsed, indicator } = sim.road
      const side = mode === 'enter' ? 'right' : mode === 'leave' ? 'left' : null
      assert.equal(indicator, side)
      assert.equal(car.lit, Math.floor(elapsed / 0.36) % 2 === 0 ? side : null)
      return car.lit
    }
    assert.equal(frame(false), null)
    assert.equal(frame(true), 'right')
    function follow(park, id) {
      let toggles = 0
      const signs = new Set()
      for (let i = 0; i < Math.ceil(16 / dt); i++) {
        const car = cars[sim.current],
          prev = car.lit
        const lit = frame(park, id)
        if (prev !== lit) toggles++
        if (sim.mode !== 'enter' && sim.mode !== 'leave') break
        if (lit && sim.road.turn) signs.add(Math.sign(sim.road.turn))
      }
      assert.equal(signs.size, 2)
      assert.ok(toggles >= 20)
    }
    follow(true, 'poer')
    assert.equal(sim.mode, 'park')
    closed = false
    assert.equal(frame(false), null)
    assert.equal(sim.mode, 'closing')
    closed = true
    assert.equal(frame(false), 'left')
    follow(false, 'moskvich')
    assert.equal(sim.mode, 'swap')
    assert.equal(cars.poer.lit, null)
    for (let i = 0; i < Math.ceil(4 / dt); i++) frame(false, 'moskvich')
    assert.equal(sim.current, 'moskvich')
    assert.equal(cars.moskvich.lit, null)
  }
})
