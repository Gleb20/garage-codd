import { test } from 'node:test'
import { hash } from 'node:crypto'
import assert from 'node:assert/strict'
import { DoubleSide, Group, Raycaster, Vector3 } from 'three'
import { daylight } from '../src/simulation/conditions.ts'
import { mountVehicle } from '../src/rendering/vehicleEffects.js'
import { vehicleById } from '../src/vehicles/registry.ts'
import { geometry } from './vehicle.mjs'
import { faces as triangles, intersections } from './clearance.mjs'

// Имена примитивов в фактических GLB. Статические щётки входят в общий
// материал с другими деталями, кроме отдельного примитива у Москвича.
const cars = {
  poer: ['Body_5', 105, 'Glass_2', 'Headlamps_1', 2, 'fe041be459ce'],
  moskvich: ['Shell_16', 754, 'WindowsParts_1', 'Shell_22', 2, '714ecb215c7a'],
  kamaz: ['Shell_5', 1929, 'Windows', 'Shell_14', 3, 'b8d8e6605821'],
  bus: ['Shell_6', 448, 'Windscreen', 'Shell_7', 2, 'e1b6c7964ce2'],
}
const hooks = { apply: () => () => {} }
function faces(group) {
  let total = 0
  group.traverse((o) => {
    if (o.isMesh) total += (o.geometry.index ?? o.geometry.attributes.position).count / 3
  })
  return total
}

for (const [id, [name, removed, windowName, lampName, blades, order]] of Object.entries(cars)) {
  test(id + ' · щётки на стекле, дневная оптика и демонтаж', async () => {
    const [, model] = await geometry(vehicleById[id])
    const original = faces(model.group)
    const source = model.group.getObjectByName(name)
    const initial = source.geometry
    assert.equal(
      hash('sha256', initial.index.array).slice(0, 12),
      order,
      'Порядок граней изменился. Проверьте диапазоны неподвижных щёток в roadEquipment.ts',
    )
    const car = mountVehicle({ ...model, mount: undefined }, new Group(), hooks, hooks)
    const { root, group } = car
    root.updateMatrixWorld(true)
    const wipers = root.getObjectByName('Wipers')
    assert.ok(wipers, 'Должен быть один подвижный комплект')
    assert.equal(faces(group) - faces(wipers), original - removed)
    const lights = root.children.filter((o) => o.name.startsWith('Fog_'))
    const beams = root.children.filter((o) => o.name.startsWith('LowBeam_'))
    assert.equal(beams.length, 2)
    assert.equal(lights.length, id === 'moskvich' ? 0 : 2)
    assert.ok(faces(group) + lights.reduce((sum, o) => sum + faces(o), 0) <= 80000)
    assert.equal(
      root.children.some((o) => o.isLight),
      false,
    )
    const ray = new Raycaster(new Vector3(), new Vector3(0, 0, 1))
    const lens = group.getObjectByName(lampName)
    lens.material.side = DoubleSide
    for (const light of id === 'moskvich' ? beams : lights) {
      ray.ray.origin.copy(light.position)
      const hit = ray.intersectObject(lens)[0]
      assert.ok(hit && hit.distance < 0.011, 'Центр на линзе нижней секции')
    }
    for (const phase of [0, 0.595, 1, 0.595, 0]) {
      const sample = daylight(phase)
      car.illuminate(sample)
      for (const light of beams) {
        assert.equal(light.visible, sample.headlights > 0)
        assert.equal(light.material.uniforms.power.value, sample.headlights)
      }
      for (const light of lights) {
        assert.equal(light.visible, phase !== 1)
        assert.equal(light.material.uniforms.power.value, 1 - sample.headlights)
      }
      assert.ok(root.getObjectByName('Running_front_left').visible)
      if (id === 'poer') assert.equal(group.getObjectByName('HeadlightsOn').visible, phase !== 0)
    }
    const p = wipers.geometry.attributes.position
    const park = p.array.slice()
    const glass = group.getObjectByName(windowName)
    glass.material.side = DoubleSide
    const screen = triangles(group, glass)
    let contacts = 0
    for (let i = 0; i < 72; i++) {
      car.wipe(1 / 60, 1, false)
      if (i === 35) {
        // У каждого узла своя ось и своя рабочая дуга.
        const stride = p.count / blades
        for (let arm = 0; arm < blades; arm++) {
          let rise = 0
          for (let j = arm * stride; j < (arm + 1) * stride; j++)
            rise = Math.max(rise, p.getY(j) - park[j * 3 + 1])
          assert.ok(rise > 0.23, 'Щётка ' + arm + ' должна подняться выше нижней кромки')
        }
      }
      const sweep = triangles(group, wipers)
      assert.deepEqual(intersections(sweep, screen), {}, 'Пересечение со стеклом на шаге ' + i)
      const perArm = sweep.length / blades
      for (let k = perArm; k < sweep.length; k += perArm)
        assert.deepEqual(
          intersections(sweep.slice(k - perArm, k), sweep.slice(k)),
          {},
          'Рычаги задели друг друга на шаге ' + i,
        )
      for (let j = 0; j < p.count; j++) {
        ray.ray.origin.fromBufferAttribute(p, j)
        const z = ray.ray.origin.z
        ray.ray.origin.z = -10
        const hit = ray.intersectObject(glass)[0]
        if (!hit) continue
        const gap = hit.point.z - z
        assert.ok(gap > 0, id + ' · стекло, шаг ' + i + ', вершина ' + j + ', зазор ' + gap)
        if (gap < 0.02) contacts++
      }
    }
    assert.ok(contacts > blades * 600)
    assert.deepEqual(p.array, park)
    const revision = p.version
    car.wipe(0.2, 1, false)
    assert.equal(p.version, revision, 'Пауза в нижней точке')
    car.wipe(0.45, 1, false)
    assert.notDeepEqual(p.array, park)
    assert.equal(car.wipe(0.1, 0, false), true)
    assert.notDeepEqual(p.array, park, 'Дождь закончился на взмахе')
    assert.equal(car.wipe(1, 0, false), false)
    assert.deepEqual(p.array, park)
    car.wipe(0.4, 1, false)
    assert.equal(car.wipe(0.1, 1, true), false)
    assert.deepEqual(p.array, park)
    let disposed = 0
    for (const resource of [
      source.geometry,
      wipers.geometry,
      wipers.material,
      beams[0].geometry,
      beams[0].material,
      ...lights.slice(0, 1).flatMap((light) => [light.geometry, light.material]),
    ])
      resource.addEventListener('dispose', () => disposed++)
    car.dispose()
    assert.equal(disposed, 5 + lights.length)
    assert.equal(source.geometry, initial)
    assert.equal(faces(group), original)
    for (const mesh of [wipers, ...lights, ...beams]) assert.equal(mesh.parent, null)
  })
}
