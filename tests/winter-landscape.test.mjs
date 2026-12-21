import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { bridge, bankLimit } from '../src/world/river.ts'
import { halfBlock } from '../src/world/ring.ts'
import { verge, depotDrifts } from '../src/winter/drifts.js'
import { lightsGeometry, welcome } from '../src/winter/station.js'
import { fireworks } from '../src/winter/fireworks.js'

test('Сугробы за отбойником обрываются перед съездом и рекой', () => {
  for (const service of [true, false]) {
    const geometry = verge(service)
    geometry.computeBoundingBox()
    const { min, max } = geometry.boundingBox
    const limit = service ? 62 : halfBlock - bankLimit
    assert.ok(min.x > 3.9)
    assert.ok(min.z > -limit && max.z < limit)
    assert.ok(geometry.index.count / 3 < 1500)
    geometry.dispose()
  }
  const station = depotDrifts()
  const p = station.attributes.position
  for (let i = 0; i < p.count; i++) {
    assert.ok(Math.abs(p.getX(i)) > 5 || Math.abs(p.getZ(i)) > 14)
  }
  station.dispose()
})

test('Обе ориентации надписи читаются слева направо, огни моста выше судовых сигналов', () => {
  for (const side of [-1, 1]) {
    const geometry = lightsGeometry(side)
    const p = geometry.attributes.position
    const uv = geometry.attributes.uv
    const placard = Array.from({ length: p.count }, (_, i) => i).filter((i) => p.getY(i) > 7.91)
    assert.equal(placard.length, 2)
    const [a, b] = placard
    assert.ok(p.getZ(a) < p.getZ(b) && uv.getX(a) < uv.getX(b))
    assert.ok(p.getZ(a) * side + p.getZ(b) * side < 0)
    geometry.dispose()
  }
  const geometry = lightsGeometry(1, false, bridge)
  const p = geometry.attributes.position
  for (let i = 0; i < p.count; i++) {
    assert.ok(p.getX(i) < bridge.minX || p.getX(i) > bridge.maxX)
    assert.ok(p.getY(i) > -0.78 && p.getY(i) < 0.03)
  }
  geometry.dispose()
})

test('Залпы следуют за местностью, гаснут при сокращённом движении и убираются при выходе', () => {
  const scene = new T.Scene()
  const ctrl = { reducedMotion: false }
  const camera = new T.PerspectiveCamera()
  const road = { x: 0, s: 1295 }
  const display = fireworks({ scene, ctrl, camera, sim: { road } })
  const stars = scene.children[0]
  for (let i = 0; i < 60; i++) display.frame(0.1, 0.5)
  assert.equal(stars.visible, false)
  for (let i = 0; i < 25; i++) display.frame(0.1, 1)
  assert.equal(stars.visible, true)
  const offset = stars.position.clone()
  road.s = 1
  road.x += 3
  display.frame(0.1, 1)
  assert.ok(Math.abs(stars.position.z - offset.z - 2) < 1e-5)
  assert.ok(Math.abs(stars.position.x - offset.x + 3) < 1e-5)
  ctrl.reducedMotion = true
  display.frame(0.1, 1)
  assert.equal(stars.visible, false)
  display.dispose()
  assert.equal(scene.children.length, 0)
})

test('Одна вечерняя волна идёт по фасаду к ели. Сокращение движения оставляет ровный свет', () => {
  const sim = {
    mode: 'enter',
    current: 'poer',
    road: { mode: 'enter', station: 324, remaining: 5 },
  }
  const lights = welcome()
  const idle = lights.centre.value
  lights.frame(sim, 0, false)
  assert.equal(lights.centre.value, idle)
  for (const id of ['velo', 'kater']) {
    sim.current = id
    lights.frame(sim, 1, false)
    assert.equal(lights.centre.value, idle)
  }
  sim.current = 'bus'
  sim.mode = 'swap'
  lights.frame(sim, 1, false)
  assert.equal(lights.centre.value, idle)
  sim.mode = 'enter'
  for (const [remaining, z] of [
    [7, -20],
    [6, -10],
    [5, 0],
    [4, 10],
    [3.1, 19],
  ]) {
    sim.road.remaining = remaining
    lights.frame(sim, 1, false)
    assert.equal(lights.centre.value, z)
  }
  sim.mode = sim.road.mode = 'park'
  lights.frame(sim, 1, false)
  sim.mode = sim.road.mode = 'enter'
  sim.road.remaining = 5
  lights.frame(sim, 1, false)
  assert.equal(lights.centre.value, idle)
  const fixed = welcome()
  fixed.frame(sim, 1, true)
  assert.equal(fixed.centre.value, idle)
  const interrupted = welcome()
  interrupted.frame(sim, 1, false)
  interrupted.frame(sim, 1, true)
  assert.equal(interrupted.centre.value, idle)
})
