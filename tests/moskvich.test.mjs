import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Box3, DoubleSide, Raycaster, Vector3, Quaternion, PropertyBinding } from 'three'
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { moskvich } from '../src/vehicles/moskvich/index.ts'
import { fleet } from '../src/vehicles/registry.ts'
import { selectEquipment } from '../src/vehicles/equipment.ts'
import { traffic } from '../src/simulation/traffic.ts'
import { pixels } from '../tools/materials/vinyl.mjs'
import { geometry } from './vehicle.mjs'

const active = { charge: true, cargo: true, lightbar: true }
test('Москвич · габариты, радиус качения, колея и опора на дорогу', async () => {
  const [, car] = await geometry(moskvich)
  const size = new Box3().setFromObject(car.group, true).getSize(new Vector3())
  assert.ok(
    Math.abs(size.z - 4.41) < 0.005 &&
      Math.abs(size.y - 1.781) < 0.002 &&
      Math.abs(size.x - 2.025) < 0.002,
    size.toArray().join(','),
  )
  for (const id of ['FL', 'FR', 'RL', 'RR']) {
    const hub = car.group.getObjectByName('Steering_' + id)
    assert.equal(hub.position.x, (id[0] === 'F' ? 0.755 : 0.75) * (id[1] === 'L' ? -1 : 1))
    assert.equal(hub.position.y, 0.32985)
    for (let j = 0; j < 20; j++) {
      car.roll(0.005)
      assert.ok(Math.abs(new Box3().setFromObject(hub, true).min.y) < 0.0005)
    }
  }
  assert.equal(
    car.group.getObjectByName('Steering_RL').position.z -
      car.group.getObjectByName('Steering_FL').position.z,
    moskvich.chassis.wheelbase,
  )
})

test('Москвич · корпуса экранов, кнопка, селектор и клавиши опираются на панель', async () => {
  const [, { group }] = await geometry(moskvich)
  const parts = ['Cabin', 'Body'].map((name) => group.getObjectByName(name))
  group.updateMatrixWorld(true)
  group.traverse((o) => {
    if (o.isMesh) o.material.side = DoubleSide
  })
  // Луч проходит сквозь лицевую часть к опоре. Вход в опору должен
  // предшествовать выходу из корпуса, иначе между ними есть просвет.
  function attached(x, y, z, angle) {
    const axis = new Vector3(0, Math.sin(angle), -Math.cos(angle))
    const start = new Vector3(x, y, z).addScaledVector(axis, -0.02)
    const ray = new Raycaster(start, axis, 0, 0.1)
    const [front, base, back] = ray.intersectObjects(parts)
    assert.ok(
      front?.face.normal.dot(axis) < 0 &&
        base?.face.normal.dot(axis) < 0 &&
        back?.face.normal.dot(axis) > 0 &&
        base.distance > front.distance + 0.001 &&
        back.distance - base.distance < 0.004,
      `Крепление в точке ${x}, ${y}, ${z}`,
    )
  }
  attached(0.004, 1.063, -0.581, -0.101)
  attached(0, 0.847, -0.459, -0.68)
  attached(0, 0.966, -0.483, 0)
  attached(0.0375, 0.832, -0.261, -Math.PI / 2)
  for (const x of [-0.078, 0.078])
    for (let i = 0; i < 4; i++) attached(x, 0.8, -0.339 + 0.042 * i, -Math.PI / 2)
})

test('Москвич · AO кромки, рельеф протектора, приборы и общая ORM', async () => {
  const root = (
    await new NodeIO().registerExtensions(ALL_EXTENSIONS).read('public/' + moskvich.model)
  ).getRoot()
  for (const name of ['225/45 R18', 'Zelenka.001']) {
    const m = root.listMaterials().find((m) => m.getName() === name)
    assert.equal(m.getOcclusionTexture(), m.getMetallicRoughnessTexture())
    const ao = await pixels(m.getOcclusionTexture().getImage(), 512)
    assert.ok(ao.some((x, i) => i % 3 === 0 && x < 200))
    assert.ok(ao.some((x, i) => i % 3 === 0 && x === 255))
    const normals = await pixels(m.getNormalTexture().getImage(), 512)
    assert.ok(normals.some((x, i) => i % 3 !== 2 && x !== 128))
  }
  const displays = root.listMaterials().find((m) => m.getName() === 'Instruments')
  assert.equal(displays.getBaseColorTexture(), displays.getEmissiveTexture())
  assert.deepEqual(displays.getBaseColorTexture().getSize(), [1024, 512])
})

test('Москвич · все дорожки GLB вперёд и назад, промежуточный разворот механизмов', async () => {
  const [, car] = await geometry(moskvich)
  const get = (name) => car.group.getObjectByName(name)
  for (const clip of car.animations) {
    for (const track of clip.tracks) {
      const key = PropertyBinding.parseTrackName(track.name)
      assert.ok(get(key.nodeName)?.[key.propertyName], track.name)
      const sample = track.createInterpolant()
      const values = Array.from({ length: 101 }, (_, i) =>
        Array.from(sample.evaluate((i * clip.duration) / 100)),
      )
      for (let i = 100; i >= 0; i--) {
        assert.ok(values[i].every(Number.isFinite))
        assert.deepEqual(Array.from(sample.evaluate((i * clip.duration) / 100)), values[i])
        if (key.propertyName === 'quaternion')
          assert.ok(Math.abs(new Quaternion(...values[i]).length() - 1) < 1e-5)
      }
    }
  }
  for (const [name, id, part] of [
    ['ChargeDoor', 'charge', 'Charge'],
    ['Liftgate', 'cargo', 'Lift'],
  ]) {
    const clip = car.clips[name],
      n = get(part),
      on = { [id]: true },
      step = clip.d / 32
    const poses = []
    for (let i = 0; i < 32; i++) {
      poses.push(n.quaternion.clone())
      car.step(step, on)
      assert.ok(!car.closed())
      if (id === 'cargo') {
        for (const side of ['L', 'R']) {
          const x = side === 'L' ? -0.51 : 0.51
          const tip = get('Support' + side).localToWorld(new Vector3(0, 1, 0))
          const joint = n.localToWorld(new Vector3(x, 1.037 - 1.499, 1.983 - 1.595))
          assert.ok(tip.distanceTo(joint) < 0.003, 'конец упора')
        }
      }
    }
    assert.ok(n.quaternion.w < 0.72)
    for (let i = 31; i >= 0; i--) {
      car.step(step, {})
      assert.ok(Math.abs(n.quaternion.dot(poses[i])) > 0.99999)
      if (i === 14) {
        car.step(step, on)
        car.step(step, {})
        assert.ok(Math.abs(n.quaternion.dot(poses[i])) > 0.99999)
      }
    }
    assert.ok(car.closed())
  }
  const seen = new Set()
  for (let i = 0; i < 90; i++) {
    car.step(0.01, { lightbar: true })
    const states = ['BeaconLeft', 'BeaconRight'].filter((id) => get(id).visible)
    assert.ok(states.length <= 1)
    if (states.length) seen.add(states[0])
  }
  assert.equal(seen.size, 2)
  car.step(0.01, {})
  assert.ok(!get('BeaconLeft').visible && !get('BeaconRight').visible)
})

test('Москвич · показ ждёт створки, крупные планы доступны напрямую', async () => {
  const [, car] = await geometry(moskvich)
  for (const [id, key] of [
    ['socket', 'charge'],
    ['kit', 'cargo'],
  ]) {
    const selected = selectEquipment(moskvich, id, { name: 'home', active: {} })
    assert.deepEqual(selected.active, { [key]: true })
    assert.equal(car.interimView(id), key)
    car.step(2, selected.active)
    assert.equal(car.interimView(id), undefined)
    car.step(2, {})
  }
  const { cues, wait } = moskvich.tour
  for (const fps of [24, 60]) {
    car.step(2, active)
    car.step(wait(active) / 1000, {})
    assert.ok(car.closed())
    for (const [i, [at, name, on]] of cues.entries()) {
      assert.ok(car.views[name])
      assert.equal(car.interimView(name), undefined)
      if (name === 'cabin') assert.ok(car.closed())
      const n = Math.round((((cues[i + 1]?.[0] ?? at) - at) * fps) / 1000)
      for (let j = 0; j < n; j++) car.step(1 / fps, on)
    }
    assert.ok(car.closed())
    assert.equal(car.step(0.1, {}), false)
  }
})

test('Москвич · выезд и обмен с обоими соседями только после закрытия', async () => {
  const cars = Object.fromEntries(await Promise.all(fleet.map(geometry)))
  const car = cars.moskvich
  for (const id of ['moskvich', 'poer', 'kamaz']) {
    const sim = traffic(cars, 'moskvich', { focus() {}, vehicle() {}, exchange() {} }, () => {})
    const park = { id: 'moskvich', park: true, name: 'home' }
    for (let i = 0; i < 960; i++) sim.frame(1 / 60, park, active)
    assert.equal(sim.mode, 'park')
    assert.ok(!car.closed())
    const req = { id, park: id !== 'moskvich', name: id === 'moskvich' ? 'drive' : 'home' }
    for (let i = 0; i < 900; i++) {
      sim.frame(1 / 60, req, {})
      if (i === 0) assert.equal(sim.mode, 'closing')
      if (sim.mode !== 'closing') assert.ok(car.closed())
    }
    assert.equal(sim.current, id)
    assert.equal(sim.mode, req.park ? 'park' : 'drive')
    assert.equal(car.clips.Beacons.t, 0)
  }
})

test('Москвич · треугольники и развёртки текстур имеют ненулевую площадь', async () => {
  const doc = await new NodeIO().registerExtensions(ALL_EXTENSIONS).read('public/' + moskvich.model)
  for (const mesh of doc.getRoot().listMeshes())
    for (const prim of mesh.listPrimitives()) {
      const pos = prim.getAttribute('POSITION'),
        uv = prim.getAttribute('TEXCOORD_0')
      const index = prim.getIndices().getArray()
      for (let i = 0; i < index.length; i += 3) {
        const corners = [index[i], index[i + 1], index[i + 2]]
        const [a, b, c] = corners.map((j) => new Vector3(...pos.getElement(j, [])))
        assert.ok(b.sub(a).cross(c.sub(a)).lengthSq() >= 4e-20, mesh.getName())
        if (!uv) continue
        const [[x, y], [u, v], [s, t]] = corners.map((j) => uv.getElement(j, []))
        assert.ok(Math.abs((x - s) * (v - t) - (u - s) * (y - t)) > 1e-12, mesh.getName())
      }
    }
})
