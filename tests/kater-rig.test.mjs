import assert from 'node:assert/strict'
import test from 'node:test'
import { ShaderLib, Vector3 } from 'three'
import { geometry } from './vehicle.mjs'
import { kater } from '../src/vehicles/kater/index.ts'
import { voyage } from '../src/simulation/voyage.ts'
import { berth } from '../src/world/river.ts'
import { closed } from '../src/camera/mooring.ts'
import { faces, tree, collisions } from './clearance.mjs'

const camera = { focus() {}, flyover() {} }
const points = (mesh) => mesh.geometry.attributes.position
const low = (mesh) => mesh.geometry.boundingBox.min.y

test('Кранцы опускаются до пирса и поднимаются после отхода, сохраняют просвет при качке', async () => {
  const [, car] = await geometry(kater)
  const part = (name) => car.group.getObjectByName(name)
  const body = part('FendersParts')
  const down = low(body)
  const trip = voyage(car, camera, false, 352)
  const up = low(body)
  assert.ok(up > 1.42)
  trip.target(true)
  let previous = up,
    gap = Infinity
  const p = new Vector3()
  const phases = new Set()
  for (let i = 0; i < 1800; i++) {
    trip.step(1 / 60)
    const { phase, x, z } = trip.pose
    phases.add(phase)
    const height = low(body)
    assert.ok(Math.abs(height - previous) < 0.055)
    previous = height
    if (x >= berth.from - 3.2 && x <= berth.to + 1) assert.equal(height, down)
    for (const mesh of part('Fenders').children) {
      const vertices = points(mesh)
      for (let j = 0; j < vertices.count; j++) {
        p.fromBufferAttribute(vertices, j)
          .applyQuaternion(car.root.quaternion)
          .add(car.root.position)
        if (x + p.x >= berth.from - 0.5 && x + p.x <= berth.to + 0.5)
          gap = Math.min(gap, berth.fender - z - p.z)
      }
    }
    if (phase === 'park') trip.begin()
    if (phase === 'channel' && phases.has('leave')) break
  }
  assert.deepEqual([...phases], ['channel', 'approach', 'park', 'leave'])
  assert.equal(previous, up)
  assert.ok(gap > 0.035 && gap < 0.11)
  console.log({ gap })
})

test('Оба кранца и тросы не пересекают борт, рубку и поручни на 101 положении', async () => {
  const [, car] = await geometry(kater)
  const frame = car.group
  frame.updateMatrixWorld(true)
  const fixed = []
  const support = frame.getObjectByName('FendersParts_2')
  const before = faces(frame, support)
  const skins = ['FendersParts', 'FendersParts_1'].map((name) => frame.getObjectByName(name))
  frame.traverse((mesh) => {
    if (mesh.isMesh && mesh !== support && !skins.includes(mesh))
      fixed.push(...faces(frame, mesh).filter((f) => f.bounds.max.x > 0.98))
  })
  const hull = tree(fixed)
  const tether = () => faces(frame, skins[1]).filter((f) => f.bounds.min.y > 2.74)
  const anchors = tether()
  assert.ok(anchors.length > 0)
  for (let i = 0; i <= 100; i++) {
    car.setVoyage({ phase: 'leave', speed: 4, clock: 8, distance: 13 }, i / 100, false)
    frame.updateMatrixWorld(true)
    assert.deepEqual(faces(frame, support), before)
    assert.deepEqual(tether(), anchors)
    for (const mesh of skins) {
      for (const f of faces(frame, mesh)) {
        collisions(hull, f, (key) => assert.fail(i + ' / ' + key))
        if (i === 100) {
          assert.ok(f.bounds.min.y > 1.424)
          assert.ok(f.bounds.max.x < 1.46)
        }
      }
    }
  }
})

test('Сопровождение с носа, отмена до и после раскрытия, мгновенный переход на пирс', async () => {
  const [, car] = await geometry(kater)
  const body = car.group.getObjectByName('FendersParts')
  const down = low(body)
  const trip = voyage(car, camera)
  const up = low(body)
  trip.target(true)
  trip.step(1.13)
  assert.equal(low(body), up)
  trip.target(false)
  trip.step(0.8)
  assert.equal(low(body), up)
  trip.target(true)
  trip.step(closed)
  assert.equal(low(body), up)
  trip.step(0.02)
  assert.equal(trip.pose.phase, 'approach')
  trip.step(2)
  assert.ok(low(body) > down && low(body) < up)
  trip.target(false)
  trip.step(9.5)
  assert.equal(trip.pose.phase, 'leave')
  assert.equal(low(body), down)
  trip.step(12)
  assert.equal(low(body), up)
  const reduced = voyage(car, { ...camera, reducedMotion: true })
  reduced.target(true)
  reduced.step(0)
  assert.equal(reduced.pose.phase, 'park')
  assert.equal(low(body), down)
  reduced.begin()
  reduced.step(8.7)
  assert.equal(low(body), up)
})

test('Три полосы и тень флага используют общую фазу, швы совпадают, у фала закреплена вся кромка', async () => {
  const [, car] = await geometry(kater)
  const stripes = car.group.getObjectByName('Flag').children
  assert.equal(stripes.length, 3)
  const release = car.mount()
  function shader(material, source) {
    const program = { vertexShader: source.vertexShader, uniforms: {} }
    material.onBeforeCompile(program)
    assert.ok(program.vertexShader.includes('flagPoint(position)'))
    return program.uniforms.flagWind
  }
  const depth = stripes[0].customDepthMaterial
  const wind = shader(depth, ShaderLib.depth)
  const columns = stripes.map((o) => {
    assert.equal(o.customDepthMaterial, depth)
    assert.equal(shader(o.material, ShaderLib.standard), wind)
    const p = points(o)
    const rows = new Map()
    for (let i = 0; i < p.count; i++) {
      const z = p.getZ(i)
      if (!rows.has(z)) rows.set(z, new Set())
      rows.get(z).add(p.getY(i))
      if (Math.abs(z - 0.661) < 1e-6) assert.ok(Math.abs(p.getX(i) + 0.098) < 1e-6)
    }
    assert.equal(rows.size, 14)
    return rows
  })
  for (const [z, white] of columns[0]) {
    assert.equal(Math.min(...white), Math.max(...columns[1].get(z)))
    assert.equal(Math.min(...columns[1].get(z)), Math.max(...columns[2].get(z)))
  }
  const motion = { ...camera, reducedMotion: false }
  const trip = voyage(car, motion)
  assert.equal(wind.value.x, 1)
  trip.step(0.1)
  const phase = wind.value.y
  assert.ok(phase > 0)
  trip.step(0)
  assert.equal(wind.value.y, phase)
  motion.reducedMotion = true
  trip.target(true)
  trip.step(0.1)
  assert.deepEqual(wind.value.toArray(), [0, 0])
  trip.step(0.5)
  assert.deepEqual(wind.value.toArray(), [0, 0])
  let freed = 0
  depth.addEventListener('dispose', () => freed++)
  release()
  assert.equal(freed, 1)
  assert.ok(stripes.every((o) => !o.customDepthMaterial))
})
