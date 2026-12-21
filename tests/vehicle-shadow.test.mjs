import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DirectionalLight, Group, ShaderLib, Vector3 } from 'three'
import { fitVehicleShadow, mountVehicle } from '../src/rendering/vehicleEffects.js'
import { fleet } from '../src/vehicles/registry.ts'
import { wetSurface } from '../src/world/wet.js'
import { geometry } from './vehicle.mjs'

const hooks = { apply: () => () => {} }

function checkShadow(cars) {
  const sun = new DirectionalLight()
  for (const height of [7.44, 0.5, 46.5]) {
    const direction = new Vector3(5.55, height, -3.76).normalize()
    sun.position.copy(direction).multiplyScalar(sun.shadow.camera.top + 2).add(sun.target.position)
    fitVehicleShadow(sun, cars)
    sun.updateMatrixWorld()
    sun.shadow.updateMatrices(sun)
    assert.ok(
      sun.position.clone().sub(sun.target.position).normalize().distanceTo(direction) < 1e-8,
    )
    for (const { root, definition } of cars) {
      if (!root.visible) continue
      root.updateMatrixWorld(true)
      const point = new Vector3()
      let count = 0
      let extent = 0
      root.traverseVisible((mesh) => {
        if (!mesh.isMesh) return
        const positions = mesh.geometry.attributes.position
        count += positions.count
        for (let i = 0; i < positions.count; i++) {
          point
            .fromBufferAttribute(positions, i)
            .applyMatrix4(mesh.matrixWorld)
            .project(sun.shadow.camera)
          extent = Math.max(extent, Math.abs(point.x), Math.abs(point.y), Math.abs(point.z))
        }
      })
      assert.ok(count > 0 && extent < 1, definition.id + ' · граница карты тени ' + extent)
    }
  }
  return sun.shadow.camera.top
}

test('Силуэты шести моделей и поднятых мачт целиком в одной динамической тени', async () => {
  for (const def of fleet.filter((d) => d.route !== 'water')) {
    const [, model] = await geometry(def)
    const car = mountVehicle({ ...model, mount: undefined }, new Group(), hooks, hooks)
    car.root.visible = true
    assert.ok(
      !car.root.children.some(
        (o) => o.geometry?.type === 'PlaneGeometry' && o.material.isMeshBasicMaterial,
      ),
    )
    checkShadow([car])
    if (def.points.mast) {
      for (let i = 0; i < 80; i++) car.step(0.1, { mast: true })
      assert.equal(car.clips.MastLift.t, car.clips.MastLift.d)
      car.root.rotation.y = -1.32
      checkShadow([car])
    }
    car.dispose()
  }
})

test('Одна карта следует за обеими машинами при обмене и возвращается к обычному охвату', async () => {
  const cars = []
  for (const definition of fleet.filter((d) => ['bus', 'moskvich'].includes(d.id))) {
    const [, model] = await geometry(definition)
    const car = mountVehicle({ ...model, mount: undefined }, new Group(), hooks, hooks)
    car.root.visible = true
    cars.push(car)
  }
  const bus = cars.find((car) => car.definition.id === 'bus')
  const compact = cars.find((car) => car !== bus)
  for (const u of [0, 0.5, 0.99]) {
    bus.root.position.z = -31 * u ** 2
    compact.root.position.z = 31 * (1 - u) ** 2
    checkShadow(cars)
  }
  bus.root.position.z = -320
  compact.root.position.z = 320
  checkShadow(cars)
  compact.root.position.z = 0
  bus.root.visible = false
  assert.equal(checkShadow(cars), 6)
  for (const car of cars) car.dispose()
})

test('Пятна фонарей, блики дождя и прямой свет используют один отсчёт PCF на покрытии', () => {
  for (const road of [true, false]) {
    const shader = { uniforms: {}, fragmentShader: ShaderLib.standard.fragmentShader }
    wetSurface(shader, {}, '1.', road, {})
    const code = shader.fragmentShader
    assert.equal(code.match(/getShadow\( directionalShadowMap/g)?.length, 1)
    assert.match(code, /pavementShade = 1\. - .*getShadow/)
    assert.match(code, /totalEmissiveRadiance\*=.*occlusion/)
  }
})
