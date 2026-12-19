import { traffic } from '../src/simulation/traffic.ts'
import { cruise } from '../src/simulation/journey.ts'
import { sectors, loop } from '../src/world/ring.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fleet, primary } from '../src/vehicles/registry.ts'
import { Vector3 } from 'three'
import { pointAtHit, selectEquipment } from '../src/vehicles/equipment.ts'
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
      model === primary
        ? ['beacon', 'cargo', 'display', 'left', 'right']
        : model.id === 'moskvich'
          ? ['cargo', 'charge', 'lightbar']
          : model.id === 'moto'
            ? ['left', 'lightbar', 'right', 'top']
            : model.id === 'kater'
              ? ['search', 'wipers']
              : model.id === 'velo'
                ? ['case']
                : model.id === 'bus'
                  ? ['entry', 'lightbar', 'mast', 'middle']
                  : [
                      'air',
                      'cargo',
                      'entry',
                      'lightbar',
                      'locker',
                      'mast',
                      'power',
                      'rescue',
                      'service',
                    ],
    )
  }
  assert.equal(primary.points.winch.action, undefined)
})

test('Осмотр не меняет механизмы. Повторный выбор возвращает общий план', () => {
  const active = { cargo: true }
  for (const car of fleet) {
    for (const [id, point] of Object.entries(car.points)) {
      if (point.action || point.access) continue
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

test('На общей сетке кузова зоны выбора локальны даже после поворота', async () => {
  for (const model of fleet.slice(1)) {
    const [, car] = await geometry(model)
    car.root.rotation.y = 1.2
    for (const [id, p] of Object.entries(model.points)) {
      const body = car.group.getObjectByName(p.node)
      const hit = body.localToWorld(new Vector3(...p.position))
      assert.equal(pointAtHit(model, body.children[0] ?? body, hit), id)
      if (p.bounds)
        assert.equal(pointAtHit(model, body.children[0] ?? body, new Vector3()), undefined)
    }
  }
})

test('Конусы и курвиметр открывают только свой отсек и выбираются на реальной сетке', async () => {
  const [, car] = await geometry(primary)
  for (const [id, access] of [
    ['cones', 'cargo'],
    ['meter', 'right'],
  ]) {
    const start = { name: 'home', active: { beacon: true } }
    const selected = selectEquipment(primary, id, start)
    assert.deepEqual(selected, { name: id, active: { beacon: true, [access]: true } })
    assert.deepEqual(selectEquipment(primary, id, selected), { ...selected, name: 'home' })
    const point = primary.points[id]
    assert.equal(point.action, undefined)
    const node = car.group.getObjectByName(point.node)
    const hit = node.localToWorld(new Vector3(...point.position))
    assert.equal(pointAtHit(primary, node.children[0], hit), id)
  }
})

test('Показ Poer проходит оба борта и ждёт механизмы перед крупными планами', async () => {
  const [, car] = await geometry(primary)
  const { cues, wait } = primary.tour
  const visit = cues.map(([, name]) => name)
  for (const name of ['left', 'right', 'beacon', 'display', 'tools', 'winch', 'cones', 'meter'])
    assert.ok(visit.includes(name))
  const all = { display: true, beacon: true, left: true, right: true, cargo: true }
  for (const fps of [24, 60]) {
    const play = (ms, state) => {
      for (let i = 0; i < Math.round((ms * fps) / 1000); i++) car.step(1 / fps, state)
    }
    for (const active of [all, { display: true }, { left: true }, { right: true }]) {
      play(4000, active)
      play(wait(active), {})
      assert.ok(car.closed())
    }
    for (let i = 0; i < cues.length; i++) {
      const [ms, name, active] = cues[i]
      if (['cones', 'tools'].includes(name)) assert.equal(car.clips.Tray.t, car.clips.Tray.d)
      if (name === 'meter') assert.equal(car.clips.SideRight.t, car.clips.SideRight.d)
      if (name === 'rear') assert.equal(car.clips.Hatch.t, 0)
      for (const k of Object.keys(active)) assert.ok(primary.points[k].action)
      play((cues[i + 1]?.[0] ?? ms) - ms, active)
    }
    assert.ok(car.closed())
    assert.equal(car.clips.Beacons.t, 0)
    assert.equal(car.clips.Warning.t, 0)
  }
})

test('Выбор детали с дороги на каждом съезде, открытие после остановки и закрытие до старта', async () => {
  for (const model of fleet.filter((v) => v.route === 'road')) {
    const [id, car] = await geometry(model)
    const detail = {
      poer: 'cones',
      moskvich: 'socket',
      kamaz: 'generator',
      bus: 'meeting',
      moto: 'starter',
    }[id]
    const { name, active } = selectEquipment(model, detail, { name: 'drive', active: {} })
    const inspect = { id, park: true, name }
    const drive = { id, park: false, name: 'drive' }
    let focus
    const sim = traffic(
      { [id]: car },
      id,
      {
        focus(view) {
          focus = view
        },
      },
      () => {},
    )
    const { road } = sim
    for (const sector of sectors) {
      // По обе стороны порога выбираем одну и ту же площадку с разных расстояний.
      for (const distance of [149.001, 364.999]) {
        const stop = sector.stop + loop * Math.ceil((road.s + distance - sector.stop) / loop)
        sim.frame((stop - distance - road.s) / cruise, drive, {})
        sim.frame(0, inspect, active)
        const duration = road.remaining
        for (let i = 0; i < 400 && road.mode === 'enter'; i++) {
          assert.ok(!sim.inspectable && car.closed() && focus !== name)
          sim.frame(Math.min(1 / 30, road.remaining), inspect, active)
        }
        assert.ok(sim.inspectable)
        assert.deepEqual([road.s, road.speed, road.elapsed], [stop, 0, duration])
        assert.equal(focus, model.points[detail].access)
        for (let i = 0; i < 180 && focus !== name; i++) sim.frame(1 / 30, inspect, active)
        assert.ok(!car.closed() && focus === name)
        for (let i = 0; i < 180 && road.mode === 'park'; i++) sim.frame(1 / 30, drive, {})
        assert.equal(road.mode, 'leave')
        assert.ok(car.closed())
        sim.frame(road.remaining, drive, {})
        assert.deepEqual([road.mode, road.s, road.indicator], ['drive', stop + 149, null])
      }
    }
  }
})
