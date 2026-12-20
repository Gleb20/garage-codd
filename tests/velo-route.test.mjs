import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Box3, Group, PerspectiveCamera, Raycaster, Vector2, Vector3 } from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { cameraRig } from '../src/camera/controller.js'
import { cycleJourney, cycleTrip, tripTime } from '../src/simulation/cycle.ts'
import { cruise, journey } from '../src/simulation/journey.ts'
import { traffic } from '../src/simulation/traffic.ts'
import { cycleLength, cyclePoint, cycleStation } from '../src/world/cycle.ts'
import { pavementLights } from '../src/world/night.js'
import { approach, laneLead, relativeZ } from '../src/world/ring.ts'
import { vehicleById } from '../src/vehicles/registry.ts'

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-8, a + ' ≠ ' + b)

test('Велопетля · непрерывные круги, оба поворота и остановка по запросу с любого участка', () => {
  const base = vehicleById.velo.chassis.wheelbase
  for (const dt of [1 / 24, 1 / 60, 0.09]) {
    const { road, step } = cycleJourney()
    const signs = new Set()
    for (let i = 0; road.travel < cycleLength * 2; i++) {
      near(step(dt, base), 6 * dt)
      near(road.distance, road.travel)
      const p = cyclePoint(road.travel)
      near(road.x, p.x)
      near(road.s, p.s)
      near(-Math.sin(road.yaw), p.dx)
      near(-Math.cos(road.yaw), p.dz)
      near(road.speed, 6)
      if (road.turn) signs.add(Math.sign(road.turn))
      assert.equal(road.mode, 'drive')
    }
    assert.equal(signs.size, 2)
    for (const distance of [-12.001, -12, -11.999, 0, 85, 150, 290, 365, cycleLength * 2 + 290]) {
      const { road, step, begin } = cycleJourney(distance)
      const stop = begin()
      assert.ok(stop >= 4.96 && stop <= 8.96)
      let wheel = 0
      while (road.remaining > 0) {
        const delta = step(dt, base)
        assert.ok(delta >= -1e-8 && delta <= 6 * dt + 1e-8)
        wheel += delta
        if (road.elapsed > road.approach)
          near(road.speed, cycleTrip(tripTime - road.remaining + 0.96).speed)
      }
      near(wheel, 6 * road.approach + 12)
      near(road.travel, wheel)
      near(road.distance, distance + wheel)
      near(road.s, 540)
      near(road.x, 76)
      near(road.speed, 0)
      near(road.turn, 0)
      assert.equal(road.mode, 'park')
      assert.equal(step(8, base), 0)
      begin()
      step(2, base)
      near(road.travel - wheel, cycleTrip(2).distance)
      step(2.2, base)
      assert.equal(road.mode, 'drive')
      near(road.travel - wheel, 13.2)
    }
  }
})

function setup(t, width, initial = 'poer') {
  const pref = { matches: false }
  const prev = globalThis.matchMedia
  globalThis.matchMedia = () => pref
  t.after(() => {
    if (prev) globalThis.matchMedia = prev
    else delete globalThis.matchMedia
  })
  const height = width === 1366 ? 820 : 844
  const camera = new PerspectiveCamera(35.8, width / height, 0.045, 420)
  const orbit = new OrbitControls(camera, null)
  orbit.domElement = new EventTarget()
  const { views, dimensions } = vehicleById[initial]
  const ctrl = cameraRig(orbit, camera, { width, height }, views, dimensions)
  const cars = {}
  for (const id of [initial, 'velo']) {
    const definition = vehicleById[id]
    cars[id] = {
      definition,
      ...definition.dimensions,
      wheelbase: definition.chassis.wheelbase,
      views: definition.views,
      rolled: 0,
      root: new Group(),
      roll(d) {
        assert.ok(Number.isFinite(d) && d >= -1e-8)
        this.rolled += d
      },
    }
  }
  cars.velo.root.visible = false
  const sim = traffic(cars, initial, ctrl, () => {})
  function frame(req, dt = 1 / 60) {
    sim.frame(dt, req, {})
    ctrl.frame(dt, sim.road)
    camera.updateMatrixWorld()
  }
  return { sim, orbit, ctrl, frame, camera, pref, cars }
}
const target = (id, park = false) => ({ id, park, name: park ? 'home' : 'drive' })

for (const width of [320, 390, 1366])
  test('Переход из двора за станцию и обратно без входа в остекление · ' + width, (t) => {
    const { sim, camera, frame, orbit } = setup(t, width)
    const park = target('poer', true)
    frame(park, 0)
    frame(park, 16)
    frame(park, 2)
    assert.equal(sim.road.s, 324)
    // Наружная поверхность шести створок входа в cyclePark, включая переплёты.
    const glass = new Box3(new Vector3(70.97, 0.125, -3.22), new Vector3(71.03, 3.055, 3.22))
    const point = new Vector3(),
      ray = new Raycaster()
    for (const id of ['velo', 'poer']) {
      const req = target(id, true)
      let height = 0
      for (let i = 0; i < 800 && sim.current !== id; i++) {
        const prev = camera.quaternion.clone()
        frame(req)
        const { x, s } = sim.origin ?? sim.road
        assert.equal(orbit.enabled, sim.mode !== 'swap')
        assert.ok(camera.quaternion.angleTo(prev) < 0.14)
        height = Math.max(height, camera.position.y)
        ray.setFromCamera(new Vector2(), camera)
        ray.ray.origin.add(new Vector3(x, 0, relativeZ(540, s)))
        const eye = ray.ray.origin
        assert.ok(glass.distanceToPoint(eye) > 1)
        if (ray.ray.intersectBox(glass, point)) assert.ok(point.distanceTo(eye) > 4)
      }
      assert.ok(height > 13)
      assert.equal(sim.current, id)
      assert.equal(sim.mode, 'park')
      near(sim.road.x, id === 'velo' ? 76 : 46)
      near(sim.road.s, 540)
    }
    frame(target('poer'), 1)
    frame(target('poer'), 0.001)
    assert.ok(Math.abs(sim.road.s - 540) < 0.01, 'Выезд с фактической площадки')
  })

test('Переход из движения при повороте экрана, внекадровом шве кольца и обратном курсе велопатруля', (t) => {
  const { sim, ctrl, camera, frame, orbit, cars } = setup(t, 390)
  const velo = target('velo')
  const drive = target('poer')
  sim.road.s = 1190
  frame(drive, 0)
  for (const req of [velo, drive]) {
    if (req === drive) frame(velo, (144.6 - sim.road.distance) / 6)
    const previous = new Vector3(),
      position = new Vector3()
    let reveals = 0,
      high = 0,
      rotated = false
    for (let i = 0; i < 1200 && sim.current !== req.id; i++) {
      const q = camera.quaternion.clone()
      const eye = camera.position.clone()
      const { mode, travel } = sim.road
      frame(req)
      assert.ok(camera.quaternion.angleTo(q) < 0.15)
      const { s, x } = sim.origin ?? sim.road
      position.copy(camera.position).add(new Vector3(x, 0, -s))
      if (req === velo && mode === 'drive' && sim.road.mode === 'enter') {
        reveals++
        near(s, cycleStation.s - approach - laneLead)
        near(sim.road.travel - travel, cruise / 60)
        near(camera.position.distanceTo(eye), 0)
        assert.ok(camera.quaternion.angleTo(q) < 1e-6)
      } else if (i)
        assert.ok(
          Math.hypot(
            position.x - previous.x,
            position.y - previous.y,
            relativeZ(position.z, previous.z),
          ) < 6,
        )
      previous.copy(position)
      high = Math.max(high, position.y)
      if (!rotated && high > 11) {
        ctrl.resize(req === velo ? { width: 1366, height: 820 } : { width: 390, height: 844 })
        rotated = true
      }
      assert.equal(orbit.enabled, sim.mode !== 'swap')
      assert.ok(cars[sim.current].root.visible || cars[req.id].root.visible)
    }
    assert.equal(reveals, Number(req === velo))
    assert.ok(high > 14)
    assert.equal(sim.current, req.id)
    assert.equal(sim.mode, 'drive')
    near(sim.road.speed, req === velo ? 6 : 80 / 3.6)
    assert.equal(cars[req.id].root.position.length(), 0)
  }
})

for (const id of ['poer', 'moskvich', 'kamaz', 'bus', 'moto'])
  test('Передача велосипеду · настоящий съезд и однократный ход колёс · ' + id, (t) => {
    const { sim, frame, cars, camera } = setup(t, 390, id)
    const source = sim.road
    const car = cars[id]
    const ramp = journey(cycleStation.s - approach - laneLead)
    const velo = target('velo')
    let started = false,
      turn = 0,
      roof = false
    for (let i = 0; i < 360 && sim.current === id; i++) {
      const dt = i % 2 ? 1 / 24 : 0.05
      frame(velo, dt)
      if (sim.current !== id) break
      assert.equal(sim.mode, 'swap')
      near(car.rolled, source.travel)
      if (source.mode !== 'enter') continue
      if (!started) {
        started = true
        ramp.begin(id === 'bus')
      } else ramp.step(dt, car.wheelbase)
      near(source.s, ramp.road.s)
      near(source.x, ramp.road.x)
      near(car.root.rotation.y, ramp.road.yaw)
      assert.equal(source.indicator, 'right')
      turn = Math.max(turn, Math.abs(source.yaw))
      const x = sim.origin.x + camera.position.x
      if (x >= 55 && x <= 71) {
        assert.ok(camera.position.y > 10)
        roof = true
      }
    }
    assert.ok(roof && turn > 0.65)
    assert.equal(source.station, cycleStation.s)
    assert.equal(sim.current, 'velo')
    near(cars.velo.rolled, sim.road.travel)
    near(sim.road.speed, 6)
  })

test('Одна дуга к велосипеду с передачей вдоль касательной', (t) => {
  const { frame, camera, orbit, cars } = setup(t, 320, 'bus')
  const velo = target('velo')
  const delta = new Vector3()
  const { length, width, root } = cars.bus
  let previous,
    turn = 0
  for (let i = 1; i <= 602; i++) {
    frame(velo)
    if (i < 65) continue
    if (i <= 292) {
      // До начала ухода над крышей видны оба свеса поворачивающего MAN.
      for (const x of [-width / 2, width / 2])
        for (const z of [-length / 2, length / 2]) {
          delta.set(x, 2, z).applyQuaternion(root.quaternion).add(root.position).project(camera)
          assert.ok(Math.abs(delta.x) < 0.96, 'MAN · ' + [i, delta.x])
        }
    }
    delta.subVectors(camera.position, orbit.target)
    const yaw = Math.atan2(delta.x, delta.z)
    if (previous !== undefined) {
      const angle = yaw - previous
      const step = Math.atan2(Math.sin(angle), Math.cos(angle))
      assert.ok(step < 1e-7 && step > -0.003)
      turn += Math.abs(step)
    }
    previous = yaw
  }
  near(turn, Math.PI - 3.08)
})

test('У съезда и велосипеда опора следует за перестановкой даже при сбросе часов дороги', (t) => {
  for (const id of ['poer', 'velo']) {
    const { frame, sim, pref, cars } = setup(t, 390)
    const request = target(id, id === 'poer')
    frame(request, 0)
    const initial = sim.road.s
    for (const dt of [0.97, 0.09, 0.05, 0.02, 0, 0.08]) {
      frame(request, dt)
      const now = cars.poer.rolled / cruise
      near(sim.cutOffset, now - 1.12)
      assert.equal(Math.abs(sim.road.s - initial - cars.poer.rolled) > 1, now >= 1.12)
      near(sim.road.speed, cruise)
    }
    pref.matches = true
    frame(request, 0)
    assert.equal(sim.cutOffset, undefined)
  }
  const short = setup(t, 390)
  short.sim.road.s = 170
  short.frame(target('poer', true), 0)
  short.frame(target('poer', true), 1.12)
  assert.equal(short.sim.road.staging, 0)
  assert.equal(short.sim.cutOffset, undefined)
})

test('Подготовка велосипеда ждёт загрузки и закрытия. При сокращении движения перелёт заканчивается сразу', (t) => {
  const { sim, frame, orbit, cars, pref } = setup(t, 390)
  const park = target('poer', true)
  const velo = target('velo', true)
  frame(park, 0)
  frame(park, 16)
  const bike = cars.velo
  delete cars.velo
  frame(velo)
  assert.equal(sim.mode, 'loading')
  assert.ok(cars.poer.root.visible)
  cars.velo = bike
  cars.poer.closed = () => false
  frame(velo)
  assert.equal(sim.mode, 'closing')
  assert.equal(bike.root.visible, false)
  cars.poer.closed = () => true
  frame(velo, 3)
  assert.equal(sim.mode, 'swap')
  pref.matches = true
  frame(velo)
  assert.equal(sim.current, 'velo')
  assert.ok(orbit.enabled)
  assert.equal(sim.road.speed, 0)
  frame(park)
  assert.equal(sim.current, 'poer')
  assert.ok(orbit.enabled)
})

test('Велофара не оставляет автомобильный конус на МКАД', () => {
  const { update, uniforms } = pavementLights()
  const cars = {}
  for (const id of ['poer', 'velo']) {
    const definition = vehicleById[id]
    cars[id] = { definition, ...definition.dimensions, root: new Group() }
  }
  cars.poer.root.position.set(-18, 0, 23)
  update(cars)
  assert.equal(uniforms.lateral.value.x, -18)
  assert.ok(uniforms.beams.value[0].w > 0)
  assert.equal(uniforms.beams.value[1].w, 0)
  cars.poer.root.visible = false
  update(cars)
  assert.ok(uniforms.beams.value.every((beam) => !beam.w))
})

test('Подъём камеры с велопетли не задевает консоль фонаря на внутренней дуге', (t) => {
  const { sim, frame, camera, pref } = setup(t, 390)
  pref.matches = true
  const velo = target('velo')
  const drive = target('poer')
  frame(velo)
  pref.matches = false
  frame(velo, (197.76 - sim.road.distance) / 6)
  // Верхняя консоль 13-го фонаря, в локальных координатах дорожки.
  const p = cyclePoint((12.5 * cycleLength) / 24)
  const head = new Box3(
    new Vector3(2.06 - 0.885, 4.6 - 0.061, -0.12),
    new Vector3(2.06 + 0.885, 4.6 + 0.061, 0.12),
  )
  let clearance = Infinity
  for (let i = 0; i < 130; i++) {
    frame(drive)
    const { s, x } = sim.origin
    const dx = x + camera.position.x - p.x
    const dz = p.s - s + camera.position.z
    const eye = new Vector3(-dx * p.dz + dz * p.dx, camera.position.y, dx * p.dx + dz * p.dz)
    clearance = Math.min(clearance, head.distanceToPoint(eye))
  }
  assert.ok(clearance > 0.5 && clearance < 3, clearance)
})

for (const width of [320, 390, 1366])
  test('Остановка и выезд · шлем в кадре до исчезновения и после посадки · ' + width, (t) => {
    const { sim, frame, camera, pref } = setup(t, width)
    pref.matches = true
    frame(target('velo'))
    pref.matches = false
    const park = target('velo', true)
    const drive = target('velo')
    const helmet = new Vector3()
    function check() {
      helmet.set(0, 1.9, -0.15).project(camera)
      assert.ok(Math.abs(helmet.y) < 0.9, 'Шлем, Y = ' + helmet.y)
    }
    for (let i = 0; i < 960 && sim.mode !== 'park'; i++) {
      frame(park)
      if (sim.mode === 'enter' && sim.road.remaining > 0.1) check()
    }
    assert.equal(sim.mode, 'park')
    frame(park, 2)
    for (let i = 0; i < 180; i++) {
      frame(drive)
      if (i > 20) check()
    }
  })

test('Подача станции · колёса идут по одометру даже при пропуске кадров и повторном выезде', () => {
  for (let d = -12; d < cycleLength; d += 1.37) {
    const { road, step, begin } = cycleJourney(d)
    const stop = begin()
    assert.ok(stop >= 4.96 && stop <= 8.96)
    const distance = road.approach * 6 + 12
    near(step(stop + 0.7, 1.24), distance)
    assert.equal(road.mode, 'park')
    near(road.travel, distance)
    begin()
    step(6, 1.24)
    near(road.s, cyclePoint(24).s)
    near(road.x, cyclePoint(24).x)
    const again = begin()
    step(again, 1.24)
    assert.equal(road.mode, 'park')
    near(road.travel, distance + 24 + road.approach * 6 + 12)
    near(road.s, 540)
    near(road.x, 76)
  }
})

for (const width of [320, 390, 844, 1366, 2060])
  test(
    'Подача станции · в момент смены участка видны только велосипед и велодорожка · ' + width,
    (t) => {
      const { sim, frame, camera, pref, orbit } = setup(t, width)
      pref.matches = true
      const drive = target('velo')
      frame(drive)
      pref.matches = false
      frame(drive, (194 - sim.road.distance) / 6)
      const park = target('velo', true)
      frame(park, 0)
      const ray = new Raycaster()
      const helmet = new Vector3()
      let switched = false
      for (let i = 0; i < 600 && sim.mode !== 'park'; i++) {
        const { x, s, yaw, travel } = sim.road
        const prior = helmet.clone()
        frame(park)
        const road = sim.road
        helmet
          .set(0, 1.9, -0.15)
          .applyAxisAngle(new Vector3(0, 1, 0), road.yaw)
          .project(camera)
        assert.ok(road.travel - travel <= 0.100001)
        if (Math.hypot(x - road.x, s - road.s) > 1) {
          assert.ok(!switched)
          switched = true
          assert.ok(!orbit.enabled)
          assert.ok(Math.abs(road.yaw - yaw) > 0.1)
          assert.ok(prior.distanceTo(helmet) < 0.001)
          near(road.travel - travel, 0.1)
          for (const x of [-1, 1])
            for (const y of [-1, 1]) {
              ray.setFromCamera(new Vector2(x, y), camera)
              const { origin, direction } = ray.ray
              assert.ok(direction.y < 0)
              const p = ray.ray.at(-origin.y / direction.y, new Vector3())
              p.applyAxisAngle(new Vector3(0, 1, 0), -road.yaw)
              assert.ok(Math.abs(p.x) < 1.6 && Math.abs(p.z) < 2.5)
            }
        }
      }
      assert.ok(switched)
      assert.equal(sim.mode, 'park')
      assert.ok(orbit.enabled)
    },
  )
