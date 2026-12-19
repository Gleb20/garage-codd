import { test } from 'node:test'
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import assert from 'node:assert/strict'
import { Box3, Group, Ray, Texture, Vector3 } from 'three'
import { geometry } from './vehicle.mjs'
import { moto } from '../src/vehicles/moto/index.ts'
import { traffic } from '../src/simulation/traffic.ts'
import { mountVehicle } from '../src/rendering/vehicleEffects.js'

// Сравниваем в системе рамы. Берём только собственные примитивы узла,
// чтобы не посчитать шину препятствием для самой себя или крышку частью стенки.
function faces(frame, name, bone) {
  const local = frame.matrixWorld.clone().invert()
  const node = typeof name === 'string' ? frame.getObjectByName(name) : name
  const result = []
  for (const mesh of node.isMesh
    ? [node]
    : node.children.filter((o) => o.isMesh && !['Stand', 'TopGear'].includes(o.name))) {
    const {
      index,
      attributes: { position },
    } = mesh.geometry
    const matrix = local.clone().multiply(mesh.matrixWorld)
    const points = Array.from({ length: position.count }, (_, i) =>
      mesh.getVertexPosition(i, new Vector3()).applyMatrix4(matrix),
    )
    for (let i = 0; i < index.count; i += 3) {
      const ids = [index.getX(i), index.getX(i + 1), index.getX(i + 2)]
      if (
        bone &&
        !ids.some(
          (j) => mesh.skeleton.bones[mesh.geometry.attributes.skinIndex.getX(j)].name === bone,
        )
      )
        continue
      const vertices = ids.map((j) => points[j])
      result.push({ vertices, bounds: new Box3().setFromPoints(vertices), name: bone ?? mesh.name })
    }
  }
  assert.ok(result.length, name)
  return result
}

// Только сквозное пересечение. Касание концом ребра и общая плоскость
// не означают проникновения. AABB здесь служит только для отсечения.
const ray = new Ray(),
  hit = new Vector3()
function cuts(edges, [a, b, c]) {
  for (let i = 0; i < 3; i++) {
    ray.origin.copy(edges[i])
    ray.direction.subVectors(edges[(i + 1) % 3], ray.origin)
    const length = ray.direction.length()
    ray.direction.normalize()
    if (!ray.intersectTriangle(a, b, c, false, hit)) continue
    const d = hit.distanceTo(ray.origin)
    if (d > 1e-8 && d < length - 1e-8) return true
  }
  return false
}
function intersections(moving, fixed) {
  const area = new Box3()
  for (const a of moving) area.union(a.bounds)
  const nearby = fixed.filter((b) => area.intersectsBox(b.bounds))
  const pairs = {}
  for (const a of moving)
    for (const b of nearby) {
      if (!a.bounds.intersectsBox(b.bounds)) continue
      if (cuts(a.vertices, b.vertices) || cuts(b.vertices, a.vertices)) {
        const key = a.name + ' × ' + b.name
        pairs[key] = (pairs[key] ?? 0) + 1
      }
    }
  return pairs
}

test('CF800-5 · задняя шина, маятник и цепь на прямой', async () => {
  const [, car] = await geometry(moto)
  const frame = car.group.getObjectByName('Frame')
  car.group.updateMatrixWorld(true)
  const tire = faces(frame, 'Spokes_RX')
  const arm = faces(frame, 'Swingarm')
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
  let first = false,
    second = false
  const collisions = []
  for (let i = 1; i <= 1000 && sim.mode !== 'park'; i++) {
    sim.frame(1 / 60, park, {})
    const r = sim.road.station - sim.road.s
    if (i === 281) {
      first = true
      assert.ok(Math.abs(r - 70.114) < 0.001, String(r))
      assert.ok(Math.abs(frame.getObjectByName('Fork').position.y - rest - 0.02214) < 0.00001)
    }
    if (Math.abs(r - 31) < 0.1) second = true
    car.root.updateMatrixWorld(true)
    const pairs = intersections(faces(frame, 'Spokes_FX'), fixed)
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
