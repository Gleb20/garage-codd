import test from 'node:test'
import assert from 'node:assert/strict'
import { Box3, DoubleSide, Raycaster, Vector3 } from 'three'
import { geometry } from './vehicle.mjs'
import { kater } from '../src/vehicles/kater/index.ts'

async function ship() {
  const [, car] = await geometry(kater)
  car.group.updateMatrixWorld(true)
  car.group.traverse((o) => {
    if (o.isMesh) o.material.side = DoubleSide
  })
  return { car, part: (name) => car.group.getObjectByName(name) }
}

function vertices(mesh) {
  const a = mesh.geometry.attributes.position
  return Array.from({ length: a.count }, (_, i) =>
    mesh.localToWorld(new Vector3().fromBufferAttribute(a, i)),
  )
}

test('Посадка трафарета на оба борта, петель на кожух и свободный объём для ног', async () => {
  const { part } = await ship()
  const mark = vertices(part('Mark'))
  const down = new Vector3(0, -1, 0)
  const hinges = vertices(part('CoverParts_3')).filter(
    (p) =>
      Math.abs(p.y - 1.597) < 0.00001 &&
      [0.439, 0.521].some((x) => Math.abs(Math.abs(p.x) - x) < 0.00001),
  )
  for (const side of [-1, 1]) {
    const dir = new Vector3(-side, 0, 0)
    const points = mark.filter((p) => side * p.x > 0)
    assert.equal(
      Array.from(part('Mark').geometry.index.array).filter((i) => mark[i].x * side > 0).length,
      324 * 3,
    )
    const distances = points.map((p) => {
      const ray = new Raycaster(p.clone().addScaledVector(dir, -0.1), dir, 0, 0.11)
      return ray.intersectObject(part('Shell_1'))[0]?.distance - 0.1
    })
    console.log({ side, min: Math.min(...distances), max: Math.max(...distances) })
    assert.ok(
      distances.every((d) => Math.abs(d - 0.0012) < 0.00001 || Math.abs(d + 0.0008) < 0.00001),
    )
    const row = hinges.filter((p) => side * p.x > 0)

    const zSet = [...new Set(row.map((p) => p.z))].sort((a, b) => a - b)
    assert.equal(zSet.length, 6)
    for (let i = 0; i < 6; i += 2) {
      const v = new Vector3(0.48 * side, 1.64, (zSet[i] + zSet[i + 1]) / 2)
      const surface = new Raycaster(v, down).intersectObjects([
        part('CoverParts_1'),
        part('CoverParts_2'),
      ])[0]
      assert.ok(surface?.point.y >= 1.597 && surface.point.y < 1.611)
    }
    const foot = kater.seats.driver[side < 0 ? 'leftFoot' : 'rightFoot']
    for (const z of [-2.065, -1.98, -1.86]) {
      const p = new Vector3(foot[0], 1.51, z)
      assert.equal(new Raycaster(p, down, 0, 0.235).intersectObject(part('Body')).length, 0)
    }
  }
})

test('Обе рабочие кромки по всей дуге Sweep касаются конечных стёкол', async () => {
  const { part, car } = await ship()
  const glass = part('WindshieldParts')
  const s = new Vector3(0, 0, 1)
  let max = 0,
    contacts = 0
  for (let i = 0; i <= 84; i++) {
    car.step(i ? car.clips.Sweep.d / 42 : 0, { wipers: i <= 42 })
    car.group.updateMatrixWorld(true)
    for (const name of ['WiperPort', 'WiperStarboard']) {
      const blade = vertices(part(name + 'Parts'))
      const hits = blade.map(
        (v) =>
          new Raycaster(v.clone().addScaledVector(s, -0.08), s, 0, 0.12).intersectObject(glass)[0]
            ?.distance - 0.08,
      )
      const line = hits.filter((d) => Math.abs(d) < 0.0001)
      assert.ok(
        line.length >= 4,
        [name, i, line.length, hits.filter((d) => !Number.isFinite(d)).length].join(' '),
      )
      max = Math.max(max, ...line.map(Math.abs))
      contacts += line.length
    }
  }
  console.log({ max, contacts })
})

test('В Search целиком движутся основание, кожух и линзы, нижний прибор остаётся на мачте', async () => {
  const { part, car } = await ship()
  const head = part('Projector'),
    fixed = part('Radar')
  const bounds = new Box3().setFromObject(head, true)
  assert.ok(bounds.min.y > 3.84)
  assert.equal(part('ProjectorParts').geometry.index.count / 3, 122)
  assert.equal(part('ProjectorParts_1').geometry.index.count / 3, 400)
  const points = vertices(part('RadarParts_2'))
  assert.equal(
    points.filter(
      (p) => p.y > 3.89 && p.y < 4.06 && p.z >= 0.08 && p.z < 0.25 && p.x < 0.03 && p.x > -0.22,
    ).length,
    0,
  )
  const lamp = vertices(part('RadarParts_3')).filter((p) => p.y < 3.83 && p.z < 0.1)
  assert.ok(lamp.length)
  const original = head.children.map(vertices)
  const anchor = fixed.matrixWorld.clone()
  for (let i = 0; i < 64; i++) {
    car.step(car.clips.Search.d / 32, { search: i < 32 })
    car.group.updateMatrixWorld(true)
    assert.ok(fixed.matrixWorld.equals(anchor))
    for (const [j, obj] of head.children.entries())
      for (const [k, v] of vertices(obj).entries()) {
        const expect = original[j][k]
          .clone()
          .sub(head.position)
          .applyQuaternion(head.quaternion)
          .add(head.position)
        assert.ok(expect.distanceTo(v) < 0.00001)
      }
  }
})

test('Кормовая дверь · обе створки петель утоплены в обшивку. Опоры кранцев доходят до крыши и переднего рейлинга', async () => {
  const { part } = await ship()
  const steel = part('Shell_4'),
    body = part('Shell_1')
  for (const y of [1.573, 2.431]) {
    for (const x of [-0.342, -0.26])
      for (const dy of [-0.017, 0.017]) {
        const probe = new Raycaster(new Vector3(x, y + dy, 0.82), new Vector3(0, 0, -1), 0, 0.45)
        const panel = probe.intersectObject(body)[0].distance
        const hits = probe.intersectObject(steel)
        assert.ok(hits[0].distance < panel && hits[1].distance > panel)
      }
  }
  for (const z of [-2.781, -0.134]) {
    const probe = new Raycaster(new Vector3(1.025, 3.15, z), new Vector3(0, -1, 0), 0, 0.6)
    const [cap, base] = probe.intersectObject(part('FendersParts_2'))
    const roof = probe.intersectObject(body)[0]
    assert.ok(base.distance > roof.distance && cap.distance < roof.distance)
    if (z < -2) {
      const [top, bottom] = probe.intersectObject(steel)
      assert.ok(top.distance < cap.distance && cap.distance < bottom.distance)
    }
  }
})

test('Пост управления · две большие и пять малых шкал без перекрытий, три дисплея и ниши полки', async () => {
  const { car, part } = await ship()
  const face = part('ConsoleParts_4')
  const bezel = part('ConsoleParts_3')
  const wood = part('SaloonParts_3')
  const axis = new Vector3(1, 0, 0)
  const normal = new Vector3(0, 0, 1).applyAxisAngle(axis, -0.29)
  const front = new Vector3(0, 1.936, -2.793)
  const first = (position, direction) =>
    new Raycaster(position, direction).intersectObject(car.group)[0]
  // Лучи с передней стороны проверяют края циферблатов и ободки по всей окружности.
  for (const [x, y, radius] of [
    [0.645, 0.03, 0.059],
    [0.745, 0.002, 0.033],
    [0.845, 0.03, 0.059],
    ...[0.619, 0.703, 0.787, 0.871].map((x) => [x, -0.063, 0.033]),
  ]) {
    for (let i = 0; i < 32; i++) {
      const a = (i * Math.PI) / 16
      for (const [k, mesh] of [
        [0.8, face],
        [0.91, bezel],
      ]) {
        const p = new Vector3(x + k * radius * Math.cos(a), y + k * radius * Math.sin(a), 0.19)
          .applyAxisAngle(axis, -0.29)
          .add(front)
        const hit = first(p, normal.clone().negate())
        assert.equal(hit?.object.name, mesh.name, [x, y, i, k].join(' / '))
      }
    }
  }
  const forward = new Vector3(0, 0, -1)
  for (const [x, y, z] of [
    [0.32, 1.94, -2.5],
    [-0.696, 1.94, -2.5],
    [-0.96, 2.4, -2.5],
  ])
    assert.equal(first(new Vector3(x, y, z), forward)?.object.name, face.name)
  const depth = (x) => first(new Vector3(x, 2.45, -2.84), forward)
  assert.equal(depth(0.315)?.object.name, wood.name)
  for (const x of [-0.71, -0.32]) {
    const back = depth(x)
    assert.equal(back?.object.name, part('SaloonParts_5').name)
    assert.ok(back.distance - depth(0.315).distance > 0.04)
  }
})
