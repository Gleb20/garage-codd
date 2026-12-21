import test from 'node:test'
import assert from 'node:assert/strict'
import { Box3, Euler, Group, Texture, Vector3 } from 'three'
import { NodeIO } from '@gltf-transform/core'
import { pavementLights } from '../src/world/night.js'
import { geometry } from './vehicle.mjs'
import { mountVehicle } from '../src/rendering/vehicleEffects.js'
import { kater } from '../src/vehicles/kater/index.ts'
import { traffic } from '../src/simulation/traffic.ts'
import { afloat, patrol, patrolPaths } from '../src/simulation/patrol.ts'
import { bankWidth, berth, bridge } from '../src/world/river.ts'

const drive = { id: kater.id, name: 'drive', park: false }
const stop = { id: kater.id, name: 'search', park: true }
const camera = { focus() {}, vehicle() {}, exchange() {} }
async function mount() {
  const hooks = { apply: () => () => {} }
  return mountVehicle((await geometry(kater))[1], new Group(), hooks, hooks, new Texture())
}

test('Водный патруль · комплект карт, UV, осадка и ширина на сечении поставки', async () => {
  const root = (await new NodeIO().read('public/' + kater.model)).getRoot()
  let tris = 0,
    max = 0
  for (const m of root.listMeshes())
    for (const p of m.listPrimitives()) {
      const a = p.getAttribute('POSITION'),
        idx = p.getIndices().getArray()
      tris += idx.length / 3
      const mat = p.getMaterial()
      if (mat.getBaseColorTexture()) {
        assert.ok(mat.getNormalTexture() && mat.getOcclusionTexture() && p.getAttribute('TANGENT'))
        assert.equal(mat.getOcclusionTexture(), mat.getMetallicRoughnessTexture())
        assert.ok(p.getAttribute('TEXCOORD_0').getArray().every(Number.isFinite))
      }
      if (m.getName() !== 'Shell') continue
      for (let i = 0; i < idx.length; i++) {
        const [x, y] = a.getElement(idx[i], []),
          [u, v] = a.getElement(idx[i % 3 === 2 ? i - 2 : i + 1], [])
        if (y > patrol.waterline !== v > patrol.waterline)
          max = Math.max(max, Math.abs(x + ((u - x) * (patrol.waterline - y)) / (v - y)))
      }
    }
  assert.equal(tris, 46680)
  assert.ok(tris <= 80000 && Math.abs(max * 2 - patrol.beam) < 0.004)
  assert.equal(root.listTextures().length, 20)
})

test('Оба борта, кранцы и мачта с качкой на четырёх ветвях, включая оба прохода под мостом', async () => {
  const [, car] = await geometry(kater)
  const box = new Box3()
  for (const state of [{ search: true, wipers: true }, {}])
    for (let i = 0; i < 36; i++) {
      car.step(1 / 25, state)
      box.expandByObject(car.root, true)
    }
  const { width, height, length } = kater.dimensions
  const d = box.getSize(new Vector3())
  assert.ok(d.distanceTo(new Vector3(width, height, length)) < 0.002)
  assert.ok(Math.abs(patrol.waterline - box.min.y - 0.528) < 0.001)
  const e = new Euler(),
    v = new Vector3()
  let gap = Infinity,
    clearance = Infinity,
    bank = Infinity,
    poses = 0
  for (const track of Object.values(patrolPaths())) {
    for (let i = 0; i <= Math.ceil(track.duration * 120); i++) {
      const p = afloat(track.at(i / 120), i / 120)
      poses++
      e.set(p.pitch, -Math.PI / 2 - p.heading, -p.roll, 'YXZ')
      for (const x of [box.min.x, box.max.x])
        for (const y of [box.min.y, box.max.y])
          for (let j = 0; j <= 24; j++) {
            v.set(x, y - patrol.waterline, box.min.z + (d.z * j) / 24).applyEuler(e)
            const X = p.x + v.x,
              Z = p.z + v.z
            if (X >= berth.from - 0.5 && X <= berth.to + 0.5) gap = Math.min(gap, berth.fender - Z)
            bank = Math.min(bank, bankWidth(X, Math.sign(Z)) - Math.abs(Z))
            if (X >= bridge.minX - 0.5 && X <= bridge.maxX + 0.5)
              clearance = Math.min(clearance, bridge.waterY + 5.62049 - p.y - v.y)
          }
    }
  }
  console.log({ poses, gap, bank, clearance })
  assert.ok(clearance > 0.85 && bank > 1.2 && gap > 0.035)
})

test('Руление в обе стороны, хват и стопы при крене, треуголка под обивкой', async () => {
  const car = await mount()
  const sim = traffic({ kater: car }, kater.id, camera, () => {})
  const driver = car.root.getObjectByName('Driver'),
    wheel = car.group.getObjectByName('SteeringWheel')
  const skin = driver.children.find((o) => o.isSkinnedMesh)
  const triangles = skin.geometry.index.count / 3
  assert.ok(triangles <= 4000)
  const turns = new Set()
  let height = 0
  for (let i = 0; i < 1200; i++) {
    sim.frame(0.1, i > 50 && i < 250 ? stop : drive, {})
    turns.add(Math.sign(sim.road.turn))
    for (const [side, label] of [
      [-1, 'Left'],
      [1, 'Right'],
    ]) {
      const joint = (name) => driver.getObjectByName(label + name).getWorldPosition(new Vector3())
      assert.ok(
        wheel.localToWorld(new Vector3(0.179 * side, 0, 0)).distanceTo(joint('Hand')) < 1e-6,
      )
      const anchor = kater.seats.driver[side < 0 ? 'leftFoot' : 'rightFoot']
      assert.ok(car.root.localToWorld(new Vector3(...anchor)).distanceTo(joint('Foot')) < 1e-6)
    }
    if (i % 15) continue
    car.root.updateMatrixWorld(true)
    for (let j = 0; j < skin.geometry.attributes.position.count; j++) {
      const v = skin.getVertexPosition(j, new Vector3())
      height = Math.max(
        height,
        driver.localToWorld(v).applyMatrix4(car.root.matrixWorld.clone().invert()).y,
      )
    }
  }
  console.log({ triangles, height })
  assert.ok(turns.has(-1) && turns.has(1))
  assert.ok(height < 2.535)
  car.dispose()
})

test('Щётки и прожектор · полный ход, возврат, реверс с середины и сброс до выхода', async () => {
  const car = await mount()
  for (const [name, id, node, angle] of [
    ['Sweep', 'wipers', 'WiperPort', 1.21],
    ['Sweep', 'wipers', 'WiperStarboard', 1.21],
    ['Search', 'search', 'Projector', 1.18],
  ]) {
    const half = car.clips[name].d / 2
    const read = () => car.group.getObjectByName(node).quaternion.angleTo(new Group().quaternion)
    car.step(half, { [id]: true })
    assert.ok(Math.abs(read() - angle / 2) < 0.002)
    car.step(half, {})
    assert.ok(car.closed() && read() < 0.001)
    car.step(half * 2, { [id]: true })
    assert.ok(Math.abs(read() - angle) < 0.001)
    car.step(half * 2, {})
  }
  let covered = 0
  const sim = traffic({ kater: car }, 'kater', { ...camera, cover: (a) => (covered = a) }, () => {})
  const driver = car.root.getObjectByName('Driver')
  for (let lap = 0; lap < 2; lap++) {
    sim.frame(0.1, stop, {})
    sim.frame(0.1, drive, {})
    assert.equal(covered, 0)
    // После повторной команды сначала заканчивается манёвр отхода.
    for (let i = 0; i < 26 * 60 && (sim.mode !== 'park' || car.closed()); i++) {
      const before = sim.road.travel
      sim.frame(1 / 60, stop, { wipers: true, search: true })
      assert.ok(sim.road.travel - before <= 5.51 / 60)
      assert.equal(covered, 0)
    }
    assert.equal(sim.mode, 'park')
    assert.ok(!driver.visible && !car.closed())
    const t = sim.boat.clock
    sim.frame(0, stop, { wipers: true, search: true })
    assert.equal(sim.boat.clock, t)
    for (let i = 0; i < 435; i++) {
      sim.frame(1 / 60, drive, {})
      if (sim.road.speed > 0) assert.ok(driver.visible && car.closed())
    }
    assert.equal(sim.mode, 'drive')
  }
  car.dispose()
})

test('Ходовые огни на воде не подсвечивают МКАД над рекой', () => {
  const { update, uniforms } = pavementLights()
  const boat = { definition: kater, ...kater.dimensions, root: new Group() }
  const car = { root: new Group(), width: 2, length: 5 }
  const beams = () => uniforms.beams.value.map((b) => b.w)
  update({ boat, car })
  assert.deepEqual(beams(), [2.5, 0])
  update({ boat })
  assert.deepEqual(beams(), [0, 0])
})

test('На пирсе при сокращении движения после исчезновения следа кадры нужны только механизмам', async () => {
  const car = await mount()
  const motion = { ...camera, reducedMotion: true }
  const sim = traffic({ kater: car }, 'kater', motion, () => {})
  for (let i = 0; i < 180; i++) sim.frame(0.1, stop, {})
  assert.equal(sim.mode, 'park')
  assert.equal(sim.frame(0.1, stop, {}), false)
  assert.equal(sim.frame(0.1, stop, { search: true }), true)
  motion.reducedMotion = false
  const y = car.root.position.y
  assert.ok(sim.frame(0.2, stop, {}))
  assert.notEqual(car.root.position.y, y)
  car.dispose()
})
