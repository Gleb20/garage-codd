import test from 'node:test'
import assert from 'node:assert/strict'
import { patrolJourney, patrolPaths, afloat, patrol } from '../src/simulation/patrol.ts'
import { bankWidth, berth, bridge } from '../src/world/river.ts'
import { Euler, Vector3 } from 'three'
import { getBounds, NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'

const { channel, bypass, approach, leave } = patrolPaths()
const lap = channel.duration + bypass.duration
test('Петля в обоих направлениях под мостом, плавный курс и скорость через стыки', () => {
  const boat = patrolJourney()
  let last = boat.read()
  const crossings = []
  for (let i = 1; i <= lap * 120 + 1; i++) {
    const p = boat.step(1 / 120)
    if (p.x < -16 !== last.x < -16) crossings.push(Math.sign(p.x - last.x))
    assert.ok(Math.abs(p.heading - last.heading) < 0.003)
    assert.ok(Math.abs(p.speed - last.speed) < 0.009)
    assert.ok(Math.abs(Math.hypot(p.x - last.x, p.z - last.z) * 120 - p.speed) < 0.006)
    assert.ok(Math.abs(p.curvature) < 1 / 9.6 && p.speed >= 3.199)
    last = p
  }
  assert.deepEqual(crossings, [-1, 1])
  const j = patrolJourney()
  const a = j.read(),
    b = j.step(lap * 7)
  assert.ok(Math.hypot(b.x - a.x, b.z - a.z) < 1e-8)
  assert.ok(Math.abs(b.heading - a.heading + 14 * Math.PI) < 1e-8)
  assert.ok(Math.abs(b.distance - 7 * (channel.length + bypass.length)) < 1e-8)
})

test('Остановка с каждого участка, повторы, отмена и смена цели во время манёвра', () => {
  for (let t = 0; t < lap; t += 0.71) {
    const boat = patrolJourney()
    const start = boat.step(t)
    boat.request(true)
    boat.request(true)
    assert.deepEqual(boat.read(), { ...start, target: true })
    const end = boat.step(lap + approach.duration + 0.1)
    assert.equal(end.phase, 'park')
    assert.equal(end.speed, 0)
    assert.equal(end.x, berth.x)
    assert.equal(end.z, berth.z)
    assert.ok(end.distance > start.distance)
    boat.request(false)
    const away = boat.step(leave.duration + 0.1)
    assert.equal(away.phase, 'channel')
    assert.ok(away.distance > end.distance + leave.length)
    boat.request(true)
    assert.equal(boat.step(channel.duration + approach.duration).phase, 'park')
  }
  const j = patrolJourney()
  j.request(true)
  j.step(channel.duration - 0.2)
  j.request(false)
  assert.equal(j.step(0.3).phase, 'bypass')
  j.request(true)
  const entering = j.step(lap)
  assert.equal(entering.phase, 'approach')
  j.request(false)
  assert.equal(j.step(approach.duration).phase, 'leave')
  j.request(true)
  assert.equal(j.step(leave.duration).phase, 'channel')
  assert.equal(j.step(channel.duration + approach.duration).phase, 'park')
  const k = patrolJourney(true)
  assert.equal(k.step(60).distance, 0)
  k.request(false)
  assert.ok(k.step(0.5).distance > 0)
})

test('Восемь углов 12 × 3,2 × 5,55 м с качкой на каждом участке при 120 Гц', async () => {
  const doc = await new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .read('assets/vehicles/kater/source/kater.gltf')
  const box = getBounds(doc.getRoot().listScenes()[0])
  const lower = [-1.6, -0.9, -6],
    upper = [1.6, 4.65, 6]
  for (let i = 0; i < 3; i++) {
    const zero = i === 1 ? patrol.waterline : 0
    assert.ok(patrol.scale * box.min[i] - zero >= lower[i])
    assert.ok(patrol.scale * box.max[i] - zero <= upper[i])
  }
  const corner = new Vector3(),
    e = new Euler()
  let bank = Infinity,
    gap = Infinity,
    clearance = Infinity,
    reference = Infinity
  for (const track of [channel, bypass, approach, leave]) {
    let last
    for (let i = 0; i <= Math.ceil(track.duration * 120); i++) {
      const p = afloat(track.at(i / 120), i / 120)
      if (last) {
        if (track === approach) assert.ok(p.speed <= last.speed + 1e-9)
        if (track === leave) assert.ok(p.speed >= last.speed - 1e-9)
        assert.ok(Math.abs(p.speed - last.speed) < 0.009)
        assert.ok(Math.abs(p.heading - last.heading) < 0.003)
      }
      assert.ok(Math.abs(p.roll) < 0.07 && Math.abs(p.pitch) < 0.014)
      assert.ok(Math.abs(p.curvature * p.speed ** 2) < 1.07)
      last = p
      e.set(-p.pitch, Math.PI / 2 - p.heading, p.roll, 'YXZ')
      for (const w of [-1.6, 1.6])
        for (const y of [-0.9, 4.3, 4.65])
          for (let u = -6; u <= 6; u += 0.5) {
            corner.set(w, y, u).applyEuler(e)
            const x = p.x + corner.x,
              z = p.z + corner.z
            const left = Math.floor(x)
            const edge =
              bankWidth(left, Math.sign(z)) * (1 - x + left) +
              bankWidth(left + 1, Math.sign(z)) * (x - left)
            bank = Math.min(bank, edge - Math.abs(z))
            if (x >= berth.from - 0.5 && x <= berth.to + 0.5) gap = Math.min(gap, berth.fender - z)
            if (x >= bridge.minX - 0.5 && x <= bridge.maxX + 0.5) {
              const air = 5.62049 + bridge.waterY - p.y - corner.y
              clearance = Math.min(clearance, air)
              if (y <= 4.3) reference = Math.min(reference, air)
            }
          }
    }
  }
  console.log({ bank, gap, clearance })
  assert.ok(bank > 1.3 && gap > 0.08 && reference > 1.1 && clearance > 0.78)
})
