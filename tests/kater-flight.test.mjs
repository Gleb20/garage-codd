import test from 'node:test'
import assert from 'node:assert/strict'
import { geometry } from './vehicle.mjs'
import { ConvexHull } from 'three/addons/math/ConvexHull.js'
import { DoubleSide, Group, Matrix4, PerspectiveCamera, Raycaster, Vector3 } from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { cameraRig } from '../src/camera/controller.js'
import { traffic } from '../src/simulation/traffic.ts'
import { relativeZ, serviceActive, sectors } from '../src/world/ring.ts'
import { patrolPaths } from '../src/simulation/patrol.ts'
import { bridge, bankWidth } from '../src/world/river.ts'
import { primary, vehicleById } from '../src/vehicles/registry.ts'

const target = (id, park = false) => ({ id, park, name: park ? 'home' : 'drive' })
function rig(width, boat) {
  const height = width === 1366 ? 820 : 844
  const camera = new PerspectiveCamera(35.8, width / height, 0.045, 420)
  const orbit = new OrbitControls(camera, null)
  orbit.domElement = new EventTarget()
  orbit.domElement.style = {}
  const ctrl = cameraRig(orbit, camera, { width, height }, primary.views)
  const cars = {}
  for (const id of ['poer', 'velo', 'kater']) {
    const v = vehicleById[id]
    cars[id] = {
      ...v.dimensions,
      views: v.views,
      root: new Group(),
      wheelbase: v.chassis.wheelbase,
      roll() {},
    }
  }
  if (boat) cars.kater = boat
  const sim = traffic(cars, 'poer', ctrl, () => {})
  function frame(req, dt = 1 / 60, active = {}) {
    sim.frame(dt, req, active)
    ctrl.frame(dt, sim.road)
    camera.updateMatrixWorld()
  }
  function reach(req) {
    // Совмещённый запрос — сначала пролёт МКАД → река, затем подход к пирсу.
    const limit = req.park && req.id === 'kater' && sim.current !== req.id ? 1440 : 1000
    for (
      let i = 0;
      i < limit && (sim.current !== req.id || sim.mode !== (req.park ? 'park' : 'drive'));
      i++
    )
      frame(req)
    assert.equal(sim.current, req.id)
    assert.equal(sim.mode, req.park ? 'park' : 'drive')
  }
  function eye() {
    const { s, x } = sim.origin ?? sim.road
    return new Vector3(x, 0, relativeZ(bridge.s, s)).add(camera.position)
  }
  return { sim, camera, frame, reach, eye, style: orbit.domElement.style }
}

function ahead(clock, at) {
  const { channel, bypass } = patrolPaths()
  const lap = channel.duration + bypass.duration
  return (at - (clock % lap) + lap) % lap
}

function check(width, from, id, time) {
  const { frame, sim, camera, eye, reach } = rig(width)
  const drive = target(from),
    next = target(id)
  reach(drive)
  frame(drive, from === 'kater' ? ahead(sim.boat.clock, time) : (time - sim.road.distance) / 6)
  frame(drive, 0)
  let angle = 0,
    shift = 0,
    below = 0,
    wall = 0
  let q = camera.quaternion.clone(),
    p = eye()
  for (let i = 0; i < 900; i++) {
    frame(next)
    const v = eye()
    angle = Math.max(angle, q.angleTo(camera.quaternion))
    shift = Math.max(shift, p.distanceTo(v))
    if (
      v.x >= bridge.minX - 0.5 &&
      v.x <= bridge.maxX + 0.5 &&
      Math.abs(v.z) < 10.5 &&
      v.y > -1.6 &&
      v.y < 0.2
    )
      below++
    if (v.y < -1.65 && Math.abs(v.z) >= bankWidth(v.x, Math.sign(v.z))) wall++
    q.copy(camera.quaternion)
    p = v
    if (sim.current === id) break
  }
  assert.equal(sim.current, id)
  return { width, from, id, time, angle, shift, below, wall }
}

function normalMotion(t) {
  const old = globalThis.matchMedia
  globalThis.matchMedia = () => ({ matches: false })
  t.after(() => {
    if (old) globalThis.matchMedia = old
    else delete globalThis.matchMedia
  })
}

for (const width of [320, 390, 1366])
  test('Переходы у пролёта, непрерывный азимут и ранний монтаж площадки · ' + width, (t) => {
    normalMotion(t)
    for (const [from, id, time] of [
      ['kater', 'velo', 43],
      ['kater', 'velo', 49],
      ['velo', 'kater', 288],
      ['kater', 'poer', 105.785096],
      ['kater', 'poer', 36],
      ['kater', 'poer', 80],
    ]) {
      const pass = check(width, from, id, time)
      console.log(pass)
      assert.ok(
        pass.angle < 0.14 && pass.shift < 7 && !pass.below && !pass.wall,
        JSON.stringify(pass),
      )
    }
    const { reach, sim, frame, camera } = rig(width)
    const drive = target('kater'),
      park = target('kater', true)
    reach(drive)
    frame(drive, ahead(sim.boat.clock, 48))
    frame(drive, 0)
    for (let i = 0; i < 15; i++) frame(park)
    for (let i = 0; i < 120; i++) {
      const q = camera.quaternion.clone(),
        p = camera.position.clone()
      frame(drive)
      assert.ok(
        q.angleTo(camera.quaternion) < 0.05 && p.distanceTo(camera.position) < 0.6,
        'Отмена на изгибе ' + i,
      )
    }
    reach(park)
    const next = target('poer', true)
    for (let i = 0; i < 900 && sim.current !== 'poer'; i++) {
      frame(next)
      assert.ok(serviceActive(sectors[5], sim.station, 0, false))
    }
    assert.equal(sim.current, 'poer')
    assert.equal(sim.road.station, 1188)
  })

test('Корму, нос и надстройки видно на всём круге, на подходе, стоянке и отходе', async (t) => {
  normalMotion(t)
  const [, boat] = await geometry(vehicleById.kater)
  // При положительной глубине экстремумы проекции лежат на выпуклой оболочке.
  const hull = new ConvexHull().setFromObject(boat.root)
  const points = new Set(
    hull.faces.flatMap((f) => [f.edge, f.edge.next, f.edge.prev].map((e) => e.head().point)),
  )
  const v = new Vector3(),
    m = new Matrix4()
  for (const width of [320, 390, 768, 1366]) {
    const { frame, reach, sim, camera, eye, style } = rig(width, boat)
    const drive = target('kater'),
      home = target('kater', true)
    reach(drive)
    let gap = Infinity,
      small = 1,
      big = 0,
      margin = Infinity
    function sample(req, dt) {
      frame(req, dt)
      if (style.opacity === '0') return
      boat.root.updateMatrixWorld(true)
      m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(
        boat.root.matrixWorld,
      )
      let min = Infinity,
        max = -Infinity,
        top = -Infinity,
        bottom = Infinity
      for (const point of points) {
        v.copy(point).applyMatrix4(m)
        min = Math.min(min, v.x)
        top = Math.max(top, v.y)
        bottom = Math.min(bottom, v.y)
        max = Math.max(max, v.x)
      }
      margin = Math.min(margin, ((1 + min) * width) / 2, ((1 - max) * width) / 2)
      // При виде строго с кормы или носа масштаб на широком экране
      // задаёт высота с мачтой. На стоянке и в портрете проверяем ширину.
      const fill = (max - min) / 2
      small = Math.min(
        small,
        camera.aspect > 1 && sim.mode === 'drive' ? Math.max(fill, (top - bottom) / 2) : fill,
      )
      big = Math.max(big, (max - min) / 2)
      const p = eye()
      gap = Math.min(gap, bankWidth(p.x, Math.sign(p.z)) - Math.abs(p.z))
      if (p.x >= bridge.minX - 0.5 && p.x <= bridge.maxX + 0.5) assert.ok(p.y <= -2.14)
    }
    for (let i = 0; i < 1000; i++) sample(drive, 0.1)
    // В последнюю секунду перед развилкой проходит весь естественный заход.
    frame(drive, ahead(sim.boat.clock, patrolPaths().channel.duration - 1))
    for (let i = 0; i < 1100; i++) sample(home)
    assert.equal(sim.mode, 'park')
    for (let i = 0; i < 1200; i++) sample(drive)
    console.log({ width, margin, small, big, gap })
    assert.ok(margin > width * 0.032 && gap > 1.5)
    assert.ok(small > (width <= 390 ? 0.76 : 0.42) && big < 0.94)
  }
})

test('Остановка показа и смена на Poer через 0,15 с после начала выхода из рубки', async (t) => {
  normalMotion(t)
  const { kater } = vehicleById
  for (const width of [320, 390, 1366])
    for (const id of ['kater', 'poer']) {
      const [, boat] = await geometry(kater)
      const { frame, reach, camera, style, sim } = rig(width, boat)
      const home = target('kater', true)
      reach(home)
      for (let i = 0; i < 90; i++) frame(home)
      let req, active
      for (let i = 0; i < 657; i++) {
        const cue = kater.tour.cues.find(([ms]) => Math.ceil(ms * 0.06) === i)
        if (cue) {
          req = { ...home, name: cue[1] }
          active = cue[2]
        }
        frame(req, 1 / 60, active)
      }
      assert.equal(req.name, 'radar')
      assert.ok(boat.closed() && +style.opacity > 0 && +style.opacity < 1)
      const next = target(id, true)
      const ray = new Raycaster()
      // Загрузчик теста убирает материалы. Смотрим выход изнутри по обеим сторонам граней.
      boat.root.traverse((o) => {
        if (o.isMesh) o.material.side = DoubleSide
      })
      const local = () => boat.root.worldToLocal(camera.position.clone())
      let muted = false
      for (let i = 0; i < 76; i++) {
        const before = local(),
          q = camera.quaternion.clone(),
          alpha = Number(style.opacity || 1)
        frame(next)
        const after = local(),
          visible = Number(style.opacity || 1)
        if (!visible) muted = true
        if (!alpha || !visible) continue
        assert.ok(q.angleTo(camera.quaternion) < 0.05, 'Открытый поворот ' + [width, id, i])
        ray.far = after.distanceTo(before)
        ray.set(before, after.sub(before).normalize())
        ray.ray.applyMatrix4(boat.root.matrixWorld)
        boat.root.updateMatrixWorld(true)
        const hit = ray.intersectObject(boat.root)[0]
        assert.ok(!hit, 'Камера прошла через ' + hit?.object.name)
      }
      assert.ok(muted && +style.opacity > 0.99)
      reach(next)
      assert.equal(sim.current, id)
    }
})
