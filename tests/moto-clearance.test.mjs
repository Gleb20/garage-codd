import { test } from 'node:test'
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import assert from 'node:assert/strict'
import { Group, Texture, Vector3 } from 'three'
import { geometry } from './vehicle.mjs'
import { moto } from '../src/vehicles/moto/index.ts'
import { traffic } from '../src/simulation/traffic.ts'
import { mountVehicle } from '../src/rendering/vehicleEffects.js'

import { faces, intersections } from './clearance.mjs'

test('CF800-5 · задняя шина, маятник и цепь на прямой', async () => {
  const [, car] = await geometry(moto)
  const frame = car.group.getObjectByName('Frame')
  car.group.updateMatrixWorld(true)
  const tire = faces(frame, 'Spokes_RX')
  const arm = faces(frame, 'Swingarm').concat(faces(frame, 'DriveChain'))
  assert.deepEqual(intersections(tire, arm), {})
  // Профиль вращается вокруг X. Проверка по ширине остаётся верна при любом угле качения.
  const half = Math.max(...tire.map((t) => t.bounds.max.x))
  assert.ok(Math.abs(half - 0.075) < 1e-6)
  for (const { bounds } of arm)
    assert.ok(bounds.max.x < -half - 0.005 || bounds.min.x > half + 0.005)
})

test('CF800-5 · передняя шина и радиатор на двух участках торможения', async () => {
  const [, model] = await geometry(moto)
  const hooks = { apply: () => () => {} }
  const car = mountVehicle({ ...model, mount: undefined }, new Group(), hooks, hooks, new Texture())
  const sim = traffic({ moto: car }, 'moto', { focus() {} }, () => {})
  const frame = car.riderFrame
  const rest = frame.getObjectByName('Fork').position.y
  const park = { id: 'moto', name: 'home', park: true }
  sim.road.s = 47
  sim.frame(0, park, {})
  car.root.updateMatrixWorld(true)
  const fixed = faces(frame, 'Frame').concat(faces(frame, 'Engine'), faces(frame, 'Body'))
  const guard = frame.getObjectByName('Mudguard')
  assert.equal(guard.parent, frame.getObjectByName('Fork'))
  const points = faces(frame, guard).flatMap((t) => t.vertices)
  const axle = frame.getObjectByName('Steering_FX').getWorldPosition(new Vector3())
  // Длинная часть закрывает заднюю четверть шины, козырёк смотрит вперёд.
  assert.ok(Math.max(...points.map((p) => p.z)) - axle.z > 0.33)
  assert.ok(Math.min(...points.map((p) => p.z)) - axle.z > -0.13)
  assert.deepEqual(intersections(faces(frame, guard), faces(frame, 'Spokes_FX')), {})
  let first = false,
    second = false
  const collisions = []
  for (let i = 1; i <= 1000 && sim.mode !== 'park'; i++) {
    sim.frame(1 / 60, park, {})
    const r = sim.road.station - sim.road.s
    if (Math.abs(r - 70.114) < 0.15) {
      first = true
      assert.ok(Math.abs(frame.getObjectByName('Fork').position.y - rest - 0.018807) < 0.00001)
    }
    if (Math.abs(r - 31) < 0.1) second = true
    car.root.updateMatrixWorld(true)
    const pairs = intersections(faces(frame, 'Spokes_FX').concat(faces(frame, guard)), fixed)
    if (Object.keys(pairs).length) collisions.push({ i, r, pairs })
  }
  car.dispose()
  assert.ok(first && second)
  assert.deepEqual(collisions, [])
})

test('CF800-5 · дуга крепления не проходит сквозь стенки, полосы, оснащение и крышки', async () => {
  const [, car] = await geometry(moto)
  const frame = car.group.getObjectByName('Frame')
  car.group.updateMatrixWorld(true)
  const fixed = faces(frame, 'Body').concat(
    faces(frame, 'Frame'),
    faces(frame, 'Beam'),
    faces(frame, 'Recorder'),
  )
  const errors = {}
  for (const side of ['Left', 'Right', 'Top']) {
    for (const element of ['Box', 'Gear']) {
      const pairs = intersections(faces(frame, side + element), fixed)
      Object.assign(errors, pairs)
    }
  }
  for (const action of [{ left: true, right: true, top: true }, {}]) {
    for (let i = 0; i <= 60; i++) {
      if (i) car.step(0.96 / 60, action)
      car.group.updateMatrixWorld(true)
      for (const lid of ['LeftLid', 'RightLid', 'TopLid']) {
        const pairs = intersections(faces(frame, lid), fixed)
        for (const key in pairs) errors[key] = (errors[key] ?? 0) + 1
      }
    }
  }
  assert.deepEqual(errors, {})
})

test('CF800-5 · внутренние поверхности обоих бёдер не пересекают обтекатель у седла', async () => {
  const [, model] = await geometry(moto)
  const hooks = { apply: () => () => {} }
  const car = mountVehicle({ ...model, mount: undefined }, new Group(), hooks, hooks, new Texture())
  car.showCrew(1)
  car.steer(0, 22, 0)
  car.root.updateMatrixWorld(true)
  const frame = car.riderFrame
  const rider = frame.getObjectByName('Driver').children[0]
  rider.skeleton.update()
  const shell = faces(frame, 'Body')
  // У мягкого седла контакт нужен. Получаем его индекс до удаления материалов
  // в geometry(), чтобы не принять смену порядка примитивов за исправление.
  const source = await new NodeIO().registerExtensions(ALL_EXTENSIONS).read('public/' + moto.model)
  const body = source
    .getRoot()
    .listNodes()
    .find((n) => n.getName() === 'Body')
    .getMesh()
  const seat = body.listPrimitives().findIndex((p) => p.getMaterial().getName() === 'Saddle')
  assert.ok(seat >= 0)
  const seatName = body.getName() + (seat ? '_' + seat : '')
  const pairs = {}
  for (const side of ['LeftHip', 'RightHip']) {
    const leg = faces(frame, rider, side)
    const contacts = intersections(leg, shell)
    const saddle = side + ' × ' + seatName
    assert.ok(contacts[saddle] > 0, side)
    delete contacts[saddle]
    Object.assign(pairs, contacts)
  }
  car.dispose()
  assert.deepEqual(pairs, {})
})

test('CF800-5 · диск свободно проходит между щеками, цепь обходит картер при ходе маятника', async () => {
  const [, car] = await geometry(moto)
  const frame = car.riderFrame
  for (const key of ['FX', 'RX']) {
    const wheel = frame.getObjectByName('WheelSpin_' + key)
    const brake = frame.getObjectByName('BrakeCaliper_' + key)
    assert.equal(brake.parent, wheel.parent)
    for (let i = 0; i < 9; i++) {
      wheel.rotation.x = i * 0.081
      car.root.updateMatrixWorld(true)
      assert.deepEqual(intersections(faces(frame, brake), faces(frame, wheel)), {})
    }
  }
  const block = faces(frame, 'Engine')
  for (const speed of [0, 5, 12, 22, 22, 16, 7, 0]) {
    car.steer(0.02, speed, 0.12)
    car.root.updateMatrixWorld(true)
    const chain = frame.getObjectByName('DriveChain')
    assert.ok(Math.abs(chain.scale.z - 1) < 0.002)
    assert.deepEqual(intersections(faces(frame, chain), block.concat(faces(frame, 'Swingarm'))), {})
  }
})
