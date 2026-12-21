import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Box3, Group, Triangle, Vector3 } from 'three'
import { mountVehicle } from '../src/rendering/vehicleEffects.js'
import { poer } from '../src/vehicles/poer/index.ts'
import { crews } from '../src/winter/coat.js'
import { patrol } from '../src/winter/patrol.js'
import { geometry } from './vehicle.mjs'

async function winter() {
  const [, model] = await geometry(poer)
  const hooks = { apply: () => () => {} }
  const car = mountVehicle({ ...model, mount: undefined }, new Group(), hooks, hooks)
  const driver = car.root.getObjectByName('Driver')
  const ctx = {
    vehicles: {},
    environment: { sample: { dusk: 0 } },
    gl: { domElement: { height: 844 } },
    ctrl: { reducedMotion: false },
  }
  const decor = patrol(ctx)
  const drivers = crews(ctx)
  const pack = {
    frame(dt) {
      decor.frame(dt)
      drivers.frame(dt)
    },
    dispose() {
      drivers.dispose()
      decor.dispose()
    },
  }
  return { car, driver, ctx, pack }
}

test('Зимний Poer · штатный скелет, отдельные бюджеты, повторная установка и снятие', async () => {
  const { car, driver, ctx, pack } = await winter()
  const [depth, figure] = driver.children
  const { skeleton, geometry, material } = figure
  pack.frame(0.5)
  for (let i = 0; i < 2; i++) {
    ctx.vehicles.poer = car
    pack.frame(0.1)
    const lights = car.root.getObjectByName('WinterLights')
    const rack = car.root.getObjectByName('WinterRack')
    const trim = car.root.getObjectsByProperty('name', 'WinterTinsel')
    assert.equal(trim.length, 5)
    assert.equal(new Set(trim.map((item) => item.material)).size, 1)
    assert.equal(trim[0].material.uniforms, lights.material.uniforms)
    const points = trim.reduce((n, item) => n + item.geometry.attributes.position.count, 0)
    assert.ok(points <= 1600)
    const body = trim.find((item) => item.parent === car.root)
    const edges = new Box3().setFromObject(body, true)
    assert.ok(edges.min.z < -2.29 && edges.max.y > 1.7)
    assert.ok(edges.min.x < -0.84 && edges.max.x > 0.84)
    const greeting = car.root.getObjectByName('WinterGreeting')
    assert.ok(
      rack.geometry.attributes.position.count / 3 + greeting.geometry.index.count / 3 <= 4000,
    )
    assert.ok(figure.geometry.index.count / 3 <= 4000)
    assert.notEqual(figure.geometry, geometry)
    assert.equal(depth.geometry, figure.geometry)
    assert.equal(figure.skeleton, skeleton)
    car.showCrew(0.39)
    assert.equal(figure.material.uniforms.fade.value, 0.39)
    car.steer(0.23, 10, 0.1)
    const grip = car.group.getObjectByName('SteeringWheel').localToWorld(new Vector3(-0.165, 0, 0))
    assert.ok(
      grip.distanceTo(driver.getObjectByName('LeftHand').getWorldPosition(new Vector3())) < 1e-6,
    )
    ctx.ctrl.reducedMotion = true
    pack.frame(1)
    assert.equal(lights.material.uniforms.time.value, 0)
    const disposed = []
    const items = [
      ...trim.map((item) => item.geometry),
      trim[0].material,
      lights.geometry,
      lights.material,
      rack.geometry,
      rack.material,
      rack.material.map,
      greeting.geometry,
      greeting.material,
      greeting.material.map,
      figure.material,
      figure.geometry,
    ]
    for (const item of items) item.addEventListener('dispose', () => disposed.push(item.uuid))
    if (i === 0) {
      delete ctx.vehicles.poer
      pack.frame(0.1)
    } else {
      pack.dispose()
      pack.dispose()
    }
    assert.equal(figure.geometry, geometry)
    assert.equal(depth.geometry, geometry)
    assert.equal(figure.material, material)
    assert.equal(disposed.length, items.length)
    assert.equal(new Set(disposed).size, items.length)
    assert.ok(!lights.parent && !rack.parent && !greeting.parent)
    assert.ok(trim.every((item) => !item.parent))
  }
  car.dispose()
})

test('Зимний Poer · подарки не входят в объём поворота табло, гирлянды не касаются створок', async () => {
  const { car, pack, ctx } = await winter()
  ctx.vehicles.poer = car
  pack.frame(0)
  const greeting = car.root.getObjectByName('WinterGreeting')
  const { position } = car.root.getObjectByName('WinterRack').geometry.attributes
  const boxes = Array.from({ length: 4 }, () => new Box3())
  for (let i = 0; i < position.count; i++) {
    const p = new Vector3().fromBufferAttribute(position, i)
    if (p.z < 0) continue
    boxes[p.z < 1 ? 0 : p.z > 2.385 ? 1 : p.x > 0 ? 2 : 3].expandByPoint(p)
  }
  for (const box of boxes) box.expandByScalar(0.009)
  const moving = [
    'DisplayHinge',
    'HatchHinge',
    'SideRightHinge',
    'SideLeftHinge',
    'BeaconLenses',
  ].map((name) => car.group.getObjectByName(name))
  const garlands = ['SideLeftHinge', 'SideRightHinge', 'HatchHinge', 'TailgateHinge'].map(
    (name) => {
      const hinge = car.group.getObjectByName(name)
      const strip = hinge.getObjectByName('WinterTinsel')
      assert.equal(strip.parent, hinge)
      return strip
    },
  )
  const centers = garlands.map((item) =>
    new Box3().setFromObject(item, true).getCenter(new Vector3()),
  )
  const triangle = new Triangle()
  let shown = false,
    warning = false
  for (let frame = 0; frame < 270; frame++) {
    const dt = 1 / 24
    car.step(
      dt,
      frame < 160 ? { cargo: true, left: true, right: true, display: true, beacon: true } : {},
    )
    car.root.updateMatrixWorld(true)
    pack.frame(dt)
    if (frame === 159 || frame === 269) {
      for (const [i, strip] of garlands.entries()) {
        const center = new Box3().setFromObject(strip, true).getCenter(new Vector3())
        const travel = center.distanceTo(centers[i])
        assert.ok(frame === 159 ? travel > 0.2 : travel < 1e-6, strip.parent.name + ' · ' + travel)
      }
    }
    if (greeting.visible) {
      shown = true
      assert.equal(car.clips.Display.t, car.clips.Display.d)
    } else if (shown && car.clips.Display.t === car.clips.Display.d) warning = true
    // Закрытая, частично и полностью поднятая крышка. Проверяем треугольники
    // в системе машины, включая возврат. Пропускаем неподвижную выдержку.
    if (frame > 40 && frame < 160) continue
    for (const assembly of moving)
      assembly.traverseVisible((mesh) => {
        if (!mesh.isMesh || mesh === greeting) return
        const { geometry: g, matrixWorld } = mesh
        const bounds = new Box3().setFromObject(mesh, true)
        for (const box of boxes) {
          if (!box.intersectsBox(bounds)) continue
          for (let i = 0; i < g.index.count; i += 3) {
            triangle.setFromAttributeAndIndices(
              g.attributes.position,
              g.index.getX(i),
              g.index.getX(i + 1),
              g.index.getX(i + 2),
            )
            triangle.a.applyMatrix4(matrixWorld)
            triangle.b.applyMatrix4(matrixWorld)
            triangle.c.applyMatrix4(matrixWorld)
            assert.ok(!box.intersectsTriangle(triangle), mesh.name + ' · ' + frame)
          }
        }
      })
  }
  assert.ok(shown && warning && car.closed())
  assert.equal(greeting.visible, false)
  pack.dispose()
  car.dispose()
})
