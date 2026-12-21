import assert from 'node:assert/strict'
import { geometry } from './vehicle.mjs'
import { test } from 'node:test'
import { Frustum, Matrix4, PerspectiveCamera, Vector3 } from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { cameraRig } from '../src/camera/controller.js'
import { traffic } from '../src/simulation/traffic.ts'
import { fleet, primary } from '../src/vehicles/registry.ts'

function inView(car, frustum) {
  if (!car.root.visible) return false
  car.root.updateMatrixWorld(true)
  let found = false
  const p = new Vector3()
  car.root.traverseVisible((mesh) => {
    if (found || !mesh.isMesh || !frustum.intersectsObject(mesh)) return
    const positions = mesh.geometry.attributes.position
    for (let i = 0; i < positions.count; i++) {
      p.fromBufferAttribute(positions, i).applyMatrix4(mesh.matrixWorld)
      if (frustum.containsPoint(p)) {
        found = true
        break
      }
    }
  })
  return found
}

test('At least one vehicle stays in frame throughout each portrait handover', async (t) => {
  setMotion(t)
  const cars = await loadCars()
  const failures = []
  const exchanges = [
    'moskvich',
    'kamaz',
    'poer',
    'kamaz',
    'moskvich',
    'poer',
    'bus',
    'kamaz',
    'bus',
    'moskvich',
    'bus',
    'poer',
    'moto',
    'bus',
    'moto',
    'kamaz',
    'moto',
    'moskvich',
    'moto',
    'poer',
  ]
  for (const touch of [false, true])
    for (const startView of ['home', 'drive', 'cabin']) {
      const park = startView !== 'drive'
      const cabin = startView === 'cabin'
      const touchFrame = cabin ? 24 : 7
      const { camera, orbit, step, sim } = setup(cars, 390, 844)
      const frustum = new Frustum(),
        matrix = new Matrix4()
      const name = park ? 'home' : 'drive'
      const start = { id: primary.id, park, name: startView }
      for (let i = 0; i < 990; i++) step(start)
      assert.equal(orbit.enabled, !cabin)
      for (const id of cabin ? ['moskvich'] : exchanges) {
        const from = sim.current
        const req = { id, park, name }
        const empty = []
        for (let frame = 1; frame <= 270; frame++) {
          step(req)
          if (touch && frame === touchFrame) {
            assert.equal(sim.mode, 'swap')
            // Exercise the guard even if a gesture already started before the lock.
            orbit.dispatchEvent({ type: 'start' })
          }
          if (sim.mode !== 'swap') continue
          assert.equal(orbit.enabled, false, 'Orbit must stay locked until the swap ends')
          frustum.setFromProjectionMatrix(
            matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
          )
          if (![cars[from], cars[id]].some((car) => inView(car, frustum))) empty.push(frame)
        }
        assert.equal(sim.current, id)
        assert.equal(orbit.enabled, true)
        if (empty.length) failures.push({ touch, startView, from, id, empty })
      }
    }
  assert.deepEqual(failures, [])
})

function setMotion(t, reduce = false) {
  const preference = { matches: reduce }
  const previous = globalThis.matchMedia
  globalThis.matchMedia = () => preference
  t.after(() => {
    if (previous) globalThis.matchMedia = previous
    else delete globalThis.matchMedia
  })
  return preference
}

function setup(cars, width, height) {
  const camera = new PerspectiveCamera(35.8, width / height, 0.045, 420)
  camera.position.set(-6, 3, -7)
  const orbit = new OrbitControls(camera, null)
  orbit.domElement = new EventTarget()
  const rig = cameraRig(orbit, camera, { width, height }, primary.views)
  const sim = traffic(cars, primary.id, rig, () => {})
  for (const id of Object.keys(cars)) cars[id].root.visible = id === primary.id
  function step(req, dt = 1 / 60, active = {}) {
    sim.frame(dt, req, active)
    const flying = rig.frame(dt, sim.road)
    camera.updateMatrixWorld()
    return flying
  }
  return { sim, camera, rig, orbit, step }
}

const drive = { id: 'poer', park: false, name: 'drive' }
const stop = { ...drive, park: true, name: 'home' }
const loadCars = async () => Object.fromEntries(await Promise.all(fleet.map(geometry)))

test('Poer → MAN · весь подлёт остаётся между рядами фонарей', async (t) => {
  setMotion(t)
  const cars = await loadCars()
  for (const [w, h] of [
    [320, 844],
    [390, 844],
    [1366, 820],
  ]) {
    for (const start of [46.63, 47, 47.37]) {
      const { camera, step, sim } = setup(cars, w, h)
      sim.road.s = start
      step(drive, 0)
      for (let i = 0; i < 160; i++) {
        step({ ...drive, id: 'bus' })
        const x = camera.position.x + sim.road.x
        assert.ok(x > -16 && x < 3.5, JSON.stringify({ w, start, i, x }))
      }
      assert.equal(sim.current, 'bus')
    }
  }
})

test('Смена ждёт манёвра, монтажа и закрытия, стоянка и режим движения сохраняются', async (t) => {
  setMotion(t)
  const cars = await loadCars()
  const { step, sim, orbit, rig, camera } = setup(cars, 1366, 820)
  step(stop)
  const next = { ...stop, id: 'moskvich' }
  step(next, sim.road.remaining - 0.1)
  assert.equal(sim.mode, 'enter')
  assert.equal(cars.moskvich.root.visible, false)
  step(next, 0.11)
  assert.equal(sim.mode, 'swap')
  step(next, 3)
  assert.equal(sim.mode, 'park')
  const depart = { ...drive, id: 'moskvich' }
  step(depart)
  step(drive, sim.road.remaining - 0.1)
  assert.equal(sim.mode, 'leave')
  step(drive, 0.11)
  assert.equal(sim.mode, 'swap')
  step(drive, 3)
  assert.equal(sim.mode, 'drive')
  const cargo = { ...stop, name: 'cargo' }
  for (let i = 0; i < 1000; i++) step(cargo, 1 / 60, { cargo: true })
  const current = camera.position.clone()
  const standby = cars.moskvich
  delete cars.moskvich
  step(next, 0.1)
  assert.equal(sim.mode, 'loading')
  assert.deepEqual(camera.position, current)
  cars.moskvich = standby
  step(next)
  assert.equal(sim.mode, 'closing')
  while (!cars.poer.closed()) {
    assert.equal(orbit.enabled, true)
    assert.equal(standby.root.visible, false)
    assert.deepEqual(camera.position, current)
    step(next)
  }
  assert.equal(sim.mode, 'swap')
  assert.equal(orbit.enabled, false)
  rig.resize({ width: 390, height: 844 })
  step(next, 3)
  assert.equal(sim.mode, 'park')
  assert.equal(orbit.enabled, true)
})

test('Уменьшение движения до и во время обмена, без промежуточного плана', async (t) => {
  const preference = setMotion(t, true)
  const cars = await loadCars()
  const { step, sim, orbit, camera } = setup(cars, 390, 844)
  const next = { ...drive, id: 'kamaz' }
  assert.equal(step(next), false)
  assert.equal(sim.current, 'kamaz')
  assert.equal(sim.mode, 'drive')
  assert.equal(orbit.enabled, true)
  const staticView = camera.position.clone()
  step(next, 8)
  // OrbitControls пересчитывает сферические координаты даже в покое.
  assert.ok(camera.position.distanceTo(staticView) < 1e-12, 'камера сдвинулась при остановке')
  preference.matches = false
  step(drive, 0.45)
  assert.equal(sim.mode, 'swap')
  preference.matches = true
  assert.equal(step(drive), false)
  assert.equal(sim.current, 'poer')
  assert.equal(cars.poer.root.position.z, 0)
  assert.equal(orbit.enabled, true)
  const cabin = { ...stop, name: 'cabin' }
  step(cabin)
  step(cabin, sim.road.remaining)
  assert.equal(orbit.enabled, false)
  assert.equal(step({ ...stop, id: 'moskvich' }), false)
  assert.equal(orbit.enabled, true)
  assert.equal(sim.mode, 'park')
  assert.equal(sim.current, 'moskvich')
})

for (const [width, height] of [
  [1366, 820],
  [390, 844],
  [320, 568],
]) {
  test(`Центр кузова между панелями при обмене, ${width} × ${height}`, async (t) => {
    setMotion(t)
    const cars = await loadCars()
    const { step, sim, camera, orbit } = setup(cars, width, height)
    const center = new Vector3()
    for (const park of [false, true]) {
      const start = park ? stop : drive
      for (let i = 0; i < 990; i++) step(start)
      for (const id of [
        'moskvich',
        'kamaz',
        'poer',
        'kamaz',
        'moskvich',
        'poer',
        'bus',
        'kamaz',
        'bus',
        'moskvich',
        'bus',
        'poer',
        'moto',
        'bus',
        'moto',
        'kamaz',
        'moto',
        'moskvich',
        'moto',
        'poer',
      ]) {
        const from = sim.current
        const req = { ...start, id }
        let middle = false
        for (let i = 1; i <= 180; i++) {
          const flying = step(req)
          if (sim.mode !== 'swap') {
            assert.equal(sim.current, id)
            assert.equal(sim.mode, park ? 'park' : 'drive')
            assert.equal(flying, false, 'Камера ещё летит после возврата управления')
            assert.equal(orbit.enabled, true)
            break
          }
          const visible = [from, id].filter((key) => {
            const car = cars[key]
            center.set(0, car.height / 2, car.root.position.z).project(camera)
            return Math.abs(center.x) < 0.92 && Math.abs(center.y) < 0.64 && Math.abs(center.z) < 1
          })
          const info = [from, id, park, i, visible].join(' ')
          assert.ok(visible.length, info)
          if (Math.abs(cars[from].root.position.z + cars[id].root.position.z) < 0.4) {
            assert.equal(visible.length, 2, info)
            // Весь силуэт пары, включая бамперы КамАЗа, в общем плане.
            for (const key of visible) {
              const root = cars[key].root
              root.updateMatrixWorld(true)
              let xmax = 0,
                ymax = 0
              root.traverseVisible((mesh) => {
                if (!mesh.isMesh) return
                const positions = mesh.geometry.attributes.position
                for (let j = 0; j < positions.count; j++) {
                  const pt = center
                    .fromBufferAttribute(positions, j)
                    .applyMatrix4(mesh.matrixWorld)
                    .project(camera)
                  xmax = Math.max(xmax, Math.abs(pt.x))
                  ymax = Math.max(ymax, Math.abs(pt.y))
                }
              })
              assert.ok(xmax < 0.98 && ymax < 0.68, [info, key, xmax, ymax].join(' '))
            }
            middle = true
          }
        }
        assert.ok(middle)
      }
    }
  })
}

test('Из салона и от оборудования на обе машины при разном времени кадра', async (t) => {
  setMotion(t)
  const cars = await loadCars()
  for (const [view, dt] of [
    ['cabin', 1 / 30],
    ['tools', 0.09],
    ['winch', 1 / 24],
    ['right', 1 / 120],
  ]) {
    for (const id of ['kamaz', 'moskvich']) {
      const { sim, step, orbit, camera } = setup(cars, 390, 844)
      const req = { ...stop, name: view },
        next = { ...stop, id }
      const active = view === 'tools' ? { cargo: true } : { [view]: true }
      step(req, 0)
      step(req, 14)
      for (let i = 0; i < 42; i++) step(req, 0.1, active)
      const frustum = new Frustum(),
        matrix = new Matrix4()
      let elapsed = 0
      for (let i = 0; sim.current !== id && i * dt < 7; i++) {
        const flying = step(next, dt)
        if (sim.mode === 'closing') continue
        elapsed += dt
        assert.ok(cars.poer.closed())
        assert.equal(orbit.enabled, sim.current === id)
        if (sim.current === id) assert.equal(flying, false)
        frustum.setFromProjectionMatrix(
          matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
        )
        assert.ok(
          [cars.poer, cars[id]].some((car) => inView(car, frustum)),
          [view, id, i].join(' '),
        )
      }
      assert.equal(sim.current, id)
      assert.ok(elapsed >= 2.6 - 1e-8 && elapsed < 2.6 + dt + 1e-8)
    }
  }
})

test('Все точки GLB и возврат назад с учётом шапки и карточки', async (t) => {
  setMotion(t)
  const cars = await loadCars()
  const marker = new Vector3(),
    matrix = new Matrix4(),
    frustum = new Frustum()
  for (const [width, height, top, bottom] of [
    [1366, 820, 109, 631],
    [390, 844, 121, 594],
    [320, 568, 74, 332],
  ]) {
    const { rig, camera, orbit } = setup(cars, width, height)
    for (const car of Object.values(cars)) {
      car.root.visible = true
      rig.vehicle(car.length, car.height, car.views)
      rig.focus('home', true)
      const home = camera.position.clone()
      for (const [id, point] of Object.entries(car.definition.points)) {
        const active = point.action ? { [id]: true } : point.access ? { [point.access]: true } : {}
        if (point.access) for (let i = 0; i < 40; i++) car.step(0.1, active)
        const label = [width, car.definition.id, id].join(' ')
        for (const open of [true, false]) {
          const name = open ? point.view : 'home'
          rig.card(open ? { top, bottom } : undefined, name)
          rig.focus(name)
          for (let i = 0; i < 100; i++) {
            car.step?.(1 / 60, active)
            const flying = rig.frame(1 / 60)
            camera.updateMatrixWorld()
            if (i >= 78) assert.equal(flying, false, label)
            if (!flying) continue
            frustum.setFromProjectionMatrix(
              matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
            )
            assert.ok(inView(car, frustum), label + ' ' + i)
          }
          if (!open) {
            assert.ok(camera.position.distanceTo(home) < 1e-6, label)
            assert.ok(orbit.enabled)
          } else if (name === 'cabin') {
            assert.equal(orbit.enabled, false)
          } else {
            car.group
              .getObjectByName(point.node)
              .localToWorld(marker.fromArray(point.position))
              .project(camera)
            const y = (height * (1 - marker.y)) / 2
            assert.ok(
              Math.abs(marker.x) < 0.95 && y > top && y < bottom,
              [label, marker.x, y].join(' '),
            )
          }
        }
        for (let i = 0; i < 42; i++) car.step?.(0.1, {})
      }
    }
  }
})

test('Поздний resize на 100-м кадре не перескакивает с пары на конечный ракурс', async (t) => {
  setMotion(t)
  const cars = await loadCars()
  const center = new Vector3()
  const losses = []
  const portrait = { width: 390, height: 844 },
    landscape = { width: 844, height: 390 }
  for (const start of [{ ...stop, name: 'cabin' }, drive]) {
    for (const [before, after] of [
      [portrait, { ...portrait, height: 845 }],
      [portrait, landscape],
      [landscape, portrait],
    ]) {
      const { rig, camera, orbit, step, sim } = setup(cars, before.width, before.height)
      step(start, 0)
      step(start, 15)
      step(start, 2)
      const next = { ...(start.park ? stop : drive), id: 'moskvich' }
      for (let frame = 1; frame <= 165; frame++) {
        const flying = step(next)
        if (frame === 100) {
          assert.equal(sim.mode, 'swap')
          const eye = camera.position.clone()
          rig.resize(after)
          camera.updateMatrixWorld()
          if (before.width === after.width && eye.distanceTo(camera.position) > 0.1)
            losses.push([start.name, 'скачок', eye.distanceTo(camera.position)])
        }
        if (frame < 100) continue
        if (sim.mode !== 'swap') {
          assert.equal(flying, false)
          break
        }
        assert.equal(orbit.enabled, false)
        const seen = [cars.poer, cars.moskvich].some((car) => {
          center.set(0, car.height / 2, car.root.position.z).project(camera)
          return Math.abs(center.x) < 0.92 && Math.abs(center.y) < 0.64 && Math.abs(center.z) < 1
        })
        if (!seen) losses.push([start.name, after.height, frame])
      }
      assert.equal(sim.current, next.id)
      assert.equal(orbit.enabled, true)
      assert.equal(sim.mode, start.park ? 'park' : 'drive')
      assert.equal(camera.aspect, after.width / after.height)
    }
  }
  assert.deepEqual(losses, [])
})

test('MAN · позднее изменение высоты не сужает план пары до размера следующей машины', async (t) => {
  setMotion(t)
  const cars = await loadCars()
  for (const start of [drive, stop]) {
    for (const [width, height] of [
      [390, 844],
      [1366, 820],
    ]) {
      const { step, sim, rig, camera } = setup(cars, width, height)
      const req = { ...start, id: 'bus' }
      for (let i = 0; i < 1100; i++) step(req)
      assert.equal(sim.current, 'bus')
      assert.equal(sim.mode, start.park ? 'park' : 'drive')
      for (let i = 0; i < 102; i++) step(start)
      assert.equal(sim.mode, 'swap')
      const eye = camera.position.clone()
      rig.resize({ width, height: height + 1 })
      assert.ok(
        eye.distanceTo(camera.position) < 0.1,
        'смещение камеры ' + eye.distanceTo(camera.position),
      )
    }
  }
})

test('MAN · из рабочих мест в переговорную без выхода на улицу и возврат до обмена', async (t) => {
  setMotion(t)
  const cars = await loadCars()
  const { rig, camera, step, sim } = setup(cars, 1366, 820)
  const desks = { ...stop, id: 'bus', name: 'desks' }
  const meeting = { ...desks, name: 'meeting' }
  const both = { entry: true, middle: true }
  for (let i = 0; i < 1250; i++) step(desks, 1 / 60, { entry: true })
  assert.ok(rig.inRoom)
  for (let i = 0; i < 180; i++) {
    step(meeting, 1 / 60, both)
    assert.ok(Math.abs(camera.position.x) < 1.17, 'Камера вышла за борт')
  }
  assert.ok(rig.inRoom)
  assert.ok(camera.position.z > 2)
  step(stop)
  assert.equal(sim.mode, 'closing')
  for (let i = 0; i < 87; i++) step(stop)
  assert.ok(camera.position.x > 1.5, 'Створка закрывается перед камерой')
  for (let i = 0; i < 200; i++) step(stop)
  assert.equal(sim.current, 'poer')
})
