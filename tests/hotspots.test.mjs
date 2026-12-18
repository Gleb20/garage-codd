import { test } from 'node:test'
import assert from 'node:assert/strict'
import { BoxGeometry, Group, Mesh, PerspectiveCamera, Spherical } from 'three'
import { bindHotspots } from '../src/rendering/hotspots.ts'
import { primary } from '../src/vehicles/registry.ts'
import { geometry } from './vehicle.mjs'
import { traffic } from '../src/simulation/traffic.ts'

test('Луч, границы экрана, скрытый узел и приоритет ближайшей кнопки', () => {
  const group = new Group()
  const obstacle = new Mesh(new BoxGeometry(1, 1, 1))
  const node = new Group()
  node.name = 'hinge'
  group.add(node, obstacle)
  const camera = new PerspectiveCamera(45, 1, 0.05, 30)
  camera.position.z = 5
  const project = bindHotspots(group, {
    far: { node: 'hinge', position: [0, 0, -2] },
    near: { node: 'hinge', position: [0.1, 0, -1] },
    behind: { node: 'hinge', position: [0, 0, 6] },
    outside: { node: 'hinge', position: [-6, 0, 0] },
  })
  const ids = () => project(camera, 390, 390).map((p) => p.id)
  assert.deepEqual(ids(), [])
  obstacle.visible = false
  assert.deepEqual(ids(), ['near'])
  node.visible = false
  assert.deepEqual(ids(), [])
})

test('По обе стороны Poer виден ближний люк. Точки следуют за клипами и возвращаются на место', async () => {
  const [, car] = await geometry(primary)
  const project = bindHotspots(car.group, primary.points)
  for (const [w, h] of [
    [1366, 820],
    [390, 844],
    [320, 568],
  ]) {
    const c = new PerspectiveCamera(w === 390 ? 54 : 35.8, w / h, 0.045, 420)
    const pose = (name) => {
      const v = primary.views[name]
      const r = Math.max(
        (v.radius * 35.8) / c.fov,
        v.width / ((2 * Math.tan((c.fov * Math.PI) / 360) * w) / h),
      )
      c.position
        .setFromSpherical(new Spherical(r, Math.PI / 2 - v.elevation, v.azimuth))
        .add(v.target)
      c.lookAt(v.target)
      return Object.fromEntries(project(c, w, h).map((p) => [p.id, p.y]))
    }
    assert.ok(pose('home').winch)
    assert.equal(pose('rear').winch, undefined)
    for (const id of ['left', 'right', 'cargo', 'display']) {
      const before = pose(id)
      assert.ok(before[id])
      if (id === 'left' || id === 'right')
        assert.equal(before[id === 'left' ? 'right' : 'left'], undefined)
      for (let n = 0; n < 240; n++) car.step(1 / 60, { [id]: true })
      const open = pose(id)
      assert.ok(open[id] < before[id] - 25, id + ' ' + w)
      if (id === 'right') assert.ok(!before.meter && open.meter)
      if (id === 'cargo') assert.ok(!before.cones && pose('tools').cones)
      for (let n = 0; n < 240; n++) car.step(1 / 60, {})
      assert.deepEqual(pose(id), before)
    }
  }
})

test('При отмене выезда осмотр ждёт полного исчезновения водителя', async () => {
  const [, car] = await geometry(primary)
  let visibility = 1
  car.showCrew = (v) => {
    visibility = v
  }
  const sim = traffic({ poer: car }, 'poer', { focus() {} }, () => {})
  const park = { id: 'poer', park: true, name: 'home' }
  const drive = { id: 'poer', park: false, name: 'drive' }
  for (let n = 0; n < 160; n++) {
    sim.frame(0.1, park, {})
    assert.equal(sim.inspectable, sim.mode === 'park' && visibility === 0)
  }
  assert.equal(sim.inspectable, true)
  sim.frame(0.3, drive, {})
  sim.frame(0.1, park, {})
  assert.ok(visibility > 0)
  assert.equal(sim.inspectable, false)
  sim.frame(0.3, park, {})
  assert.equal(sim.inspectable, true)
})

test('Камера ждёт выезда платформы и не возвращается к отменённой детали', async () => {
  const [, car] = await geometry(primary)
  const shots = []
  const camera = { focus: (name) => shots.push(name) }
  const sim = traffic({ poer: car }, 'poer', camera, () => {})
  const cones = { id: 'poer', park: true, name: 'cones' }
  const cargo = { cargo: true }
  sim.frame(0, cones, cargo)
  sim.frame(sim.road.remaining - 1, cones, cargo)
  assert.equal(shots.at(-1), 'cargo')
  for (let i = 0; i < 300; i++) {
    sim.frame(1 / 60, cones, cargo)
    const { Tray } = car.clips
    assert.equal(shots.at(-1), Tray.t >= Tray.d - 0.0001 ? 'cones' : 'cargo')
  }
  assert.equal(shots.filter((name) => name === 'cones').length, 1)
  const meter = { ...cones, name: 'meter' }
  const home = { ...cones, name: 'home' }
  sim.frame(0, meter, { right: true })
  assert.equal(shots.at(-1), 'right')
  for (let i = 0; i < 80; i++) sim.frame(1 / 60, home, { right: true })
  assert.equal(shots.at(-1), 'home')
  assert.ok(!shots.includes('meter'))
})
