import { test } from 'node:test'
import assert from 'node:assert/strict'
import { NodeIO } from '@gltf-transform/core'
import sharp from 'sharp'
import { Box3, Vector3, Quaternion } from 'three'
import { geometry } from './vehicle.mjs'
import { faces, tree, collisions } from './clearance.mjs'
import { velo } from '../src/vehicles/velo/index.ts'
import { traffic } from '../src/simulation/traffic.ts'
import { selectEquipment } from '../src/vehicles/equipment.ts'

const near = (x, y, tol = 1e-6) => assert.ok(Math.abs(x - y) < tol, x + ' ≠ ' + y)
const radius = 0.378,
  ratio = 2.5
test('Gelbert · метрический масштаб, габарит и атласы', async () => {
  const [, car] = await geometry(velo)
  const b = new Box3().setFromObject(car.root, true)
  const size = b.getSize(new Vector3())
  near(size.z, velo.dimensions.length, 0.002)
  near(size.y, velo.dimensions.height, 0.04)
  near(b.min.y, 0, 0.001)
  let count = 0
  car.group.traverse((o) => {
    if (o.isMesh) count += o.geometry.index.count / 3
  })
  assert.equal(count, 48318)
  assert.ok(count <= 80000)
  const root = (await new NodeIO().read('public/' + velo.model)).getRoot()
  assert.equal(root.listTextures().length, 9)
  for (const name of ['Gelbert', 'Tread', 'Links']) {
    const m = root.listMaterials().find((m) => m.getName() === name)
    assert.ok(m)
    assert.equal(m.getOcclusionTexture(), m.getMetallicRoughnessTexture())
    for (const t of [m.getBaseColorTexture(), m.getNormalTexture(), m.getOcclusionTexture()]) {
      const pixels = await sharp(t.getImage()).raw().toBuffer()
      assert.ok(new Set(pixels).size > 5)
      if (name === 'Gelbert' && t === m.getBaseColorTexture())
        assert.ok(pixels.includes(Buffer.from([81, 188, 51, 255])))
    }
    for (const p of root
      .listMeshes()
      .flatMap((m) => m.listPrimitives())
      .filter((p) => p.getMaterial() === m)) {
      assert.ok(p.getAttribute('TEXCOORD_0') && p.getAttribute('TANGENT'))
    }
  }
})
test('Gelbert · общие буферы шин и металла, раздельные катафоты, точность цвета', async () => {
  const root = (await new NodeIO().read('public/' + velo.model)).getRoot()
  const primitives = root.listMeshes().flatMap((mesh) => mesh.listPrimitives())
  assert.equal(primitives.length, 62)
  const colors = primitives.map((p) => p.getAttribute('COLOR_0')).filter(Boolean)
  assert.ok(colors.length > 0)
  for (const color of colors) {
    assert.ok(color.getNormalized())
    assert.ok(color.getArray() instanceof Uint16Array)
  }
  const [front, rear] = ['FX', 'RX'].map((tag) => {
    const wheel = root.listNodes().find((node) => node.getName() === 'WheelSpin_' + tag)
    const parts = wheel.getMesh().listPrimitives()
    assert.equal(
      parts.reduce((sum, p) => sum + p.getIndices().getCount() / 3, 0),
      12568,
    )
    return (name) => parts.find((p) => p.getMaterial().getName() === name)
  })
  for (const name of ['Tread', 'Machined']) {
    assert.ok(front(name).getIndices() === rear(name).getIndices())
    for (const key of ['POSITION', 'NORMAL']) {
      assert.ok(front(name).getAttribute(key) === rear(name).getAttribute(key))
    }
  }
  for (const name of ['Graphite', 'Lens']) {
    assert.ok(front(name).getAttribute('POSITION') !== rear(name).getAttribute('POSITION'))
  }
})
test('Gelbert · руль, наклон, колёса, неподвижные суппорты и контакт с покрытием', async () => {
  const [, car] = await geometry(velo)
  const q = new Quaternion(),
    axis = new Vector3(0, 1, 0.36).normalize()
  const get = (n) => car.group.getObjectByName(n)
  let distance = 0
  for (const a of [-0.14, -0.06, 0, 0.06, 0.14]) {
    car.steer(a, 6)
    car.roll(0.158)
    distance += 0.158
    car.group.updateMatrixWorld(true)
    near(get('SteeringWheel').quaternion.angleTo(q.setFromAxisAngle(axis, a)), 0)
    assert.equal(Math.sign(get('Frame').rotation.z), Math.sign(a))
    for (const tag of ['FX', 'RX']) {
      const wheel = get('WheelSpin_' + tag)
      const brake = get('BrakeCaliper_' + tag)
      assert.equal(wheel.parent, brake.parent)
      near(brake.rotation.x, 0)
      near(wheel.rotation.x, -distance / radius)
      near(new Box3().setFromObject(wheel, true).min.y, 0, 0.0015)
    }
    near(get('Crank').rotation.x, -distance / (radius * ratio))
    near(get('Cassette').rotation.x, -distance / radius)
  }
})
test('Gelbert · зазоры у перьев, троса, кассеты и цепи на каждом градусе оборота', async () => {
  const [, c] = await geometry(velo)
  const f = c.riderFrame
  c.support(1)
  c.root.updateMatrixWorld(true)
  const read = (n) => faces(f, n)
  const fixed = tree(
    ['Body', 'Derailleur', 'Chain', 'Rack', 'Battery', 'Fender_RX', 'Bags', 'Kickstand'].flatMap(
      read,
    ),
  )
  const clash = (key) => assert.fail(key)
  const chain = read('Chain')
  const around = tree(
    ['Body', 'Derailleur', 'Rack', 'Fender_RX', 'Bags', 'Kickstand'].flatMap(read),
  )
  for (const tri of chain) collisions(around, tri, clash)
  for (let i = 0; i < 360; i++) {
    c.steer(0, 6)
    c.roll((radius * ratio * Math.PI) / 180)
    c.root.updateMatrixWorld(true)
    for (const name of ['Crank', 'Cassette', 'Pedal_L', 'Pedal_R'])
      for (const tri of read(name))
        collisions(fixed, tri, (key) => assert.fail(key + ' при угле ' + (i + 1)))
  }
})
test('Gelbert · неподвижные опоры, крылья и тормоза вне вращающихся колёс', async () => {
  const [, c] = await geometry(velo)
  const f = c.riderFrame
  for (let i = 0; i < 8; i++) {
    c.steer(0.14 * Math.sin(i), 6)
    c.roll(0.117)
    c.support(i / 7)
    c.root.updateMatrixWorld(true)
    const fixed = tree(
      [
        'Body',
        'Rack',
        'Bags',
        'Fork',
        'Chain',
        'Derailleur',
        'Battery',
        'Kickstand',
        'Fender_FX',
        'Fender_RX',
        'BrakeCaliper_FX',
        'BrakeCaliper_RX',
      ].flatMap((n) => faces(f, n)),
    )
    for (const name of velo.chassis.pivots)
      for (const t of faces(f, name)) collisions(fixed, t, (key) => assert.fail(key))
  }
})
test('Gelbert · реверс крышки и управление через вложенную точку', async () => {
  const [, c] = await geometry(velo)
  const f = c.riderFrame
  const get = (n) => f.getObjectByName(n)
  const { active } = selectEquipment(velo, 'kit', { name: 'drive', active: {} })
  assert.ok(active.case)
  assert.equal(c.interimView('kit'), 'case')
  for (const [on, expected] of [
    [true, 0.917],
    [false, 0],
    [true, 0.917],
    [true, 1.834],
    [false, 0.917],
    [true, 1.834],
    [false, 0.917],
    [false, 0],
  ]) {
    c.step(0.48, on ? active : {})
    near(get('CaseLid').rotation.x, expected)
    assert.equal(c.closed(), expected === 0)
    assert.equal(c.interimView('kit'), expected === 1.834 ? undefined : 'case')
    c.root.updateMatrixWorld(true)
    const fixed = tree(['Kit', 'Bags', 'Rack', 'Saddle'].flatMap((n) => faces(f, n)))
    for (const tri of faces(f, 'CaseLid')) collisions(fixed, tri, (key) => assert.fail(key))
  }
  for (const [key, p] of Object.entries(velo.points)) assert.equal(velo.actionFor(get(p.node)), key)
})
test('Gelbert · накат при торможении и первое движение с педалями при старте', async () => {
  const [, car] = await geometry(velo)
  const sim = traffic({ velo: car }, 'velo', { focus() {} }, () => {})
  const crank = car.riderFrame.getObjectByName('Crank')
  for (const park of [true, false]) {
    const req = { id: 'velo', name: park ? 'home' : 'drive', park }
    let moved = 0
    for (let i = 0; i < 1000; i++) {
      const before = crank.rotation.x,
        start = sim.road.travel
      sim.frame(1 / 60, req, {})
      const delta = sim.road.travel - start
      if (sim.road.speed === 6) {
        near(delta, 0.1, 1e-10)
        near(before - crank.rotation.x, 0.1 / (radius * ratio), 1e-10)
      }
      if (delta > 0 && sim.road.speed <= 2.6) {
        near(before - crank.rotation.x, park ? 0 : delta / (radius * ratio), 1e-10)
        moved += delta
      }
      if (sim.mode === (park ? 'park' : 'drive')) break
    }
    assert.ok(moved > 1.5)
  }
})

test('Gelbert · пять клипов поставки вперёд, назад и с разворотом в середине', async () => {
  const [, car] = await geometry(velo)
  const turns = {
    WheelSpin_FX: -ratio,
    WheelSpin_RX: -ratio,
    Crank: -1,
    Cassette: -ratio,
    Guide: -4,
    Tension: -4,
    PedalAxle_L: 1,
    PedalAxle_R: 1,
  }
  const axes = new Set()
  for (const clip of car.animations) {
    for (const track of clip.tracks) {
      const node = track.name.split('.')[0]
      axes.add(node)
      const curve = track.createInterpolant()
      const axis =
        node === 'SteeringWheel' ? new Vector3(0, 1, 0.36).normalize() : new Vector3(1, 0, 0)
      for (const u of [0, 0.25, 0.5, 0.25, 0, 0.25, 0.5, 0.75, 1, 0.75, 0.5, 0.75, 1, 0.5, 0]) {
        const q = new Quaternion().fromArray(curve.evaluate(clip.duration * u)).normalize()
        let angle = 2 * Math.PI * u * turns[node]
        if (node === 'SteeringWheel') angle = 0.115 * Math.sin(2 * Math.PI * u)
        if (node === 'Kickstand') angle = -1.6 * (1 - u)
        if (node === 'CaseLid') angle = 0.917 * (1 - Math.cos(Math.PI * u))
        near(q.angleTo(new Quaternion().setFromAxisAngle(axis, angle)), 0, 1e-5)
      }
    }
  }
  assert.deepEqual(axes, new Set([...Object.keys(turns), 'SteeringWheel', 'Kickstand', 'CaseLid']))
})
