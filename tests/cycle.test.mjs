import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cyclePoint, cycleLength, cycleStation } from '../src/world/cycle.ts'
import { cycleTrip, tripTime } from '../src/simulation/cycle.ts'

test('Велопетля — свободный подход, непрерывные курс и масштаб пути в метрах', () => {
  const { x, s } = cycleStation.cycle
  for (const lap of [-1, 0, 1, 2]) {
    const p = cyclePoint(lap * cycleLength)
    assert.deepEqual([p.x, p.s, p.dx, p.dz], [x, s, 0, -1])
  }
  let prior = cyclePoint(-0.1)
  for (let d = 0; d < cycleLength; d += 0.1) {
    const p = cyclePoint(d)
    assert.ok(Math.abs(Math.hypot(p.dx, p.dz) - 1) < 1e-10)
    assert.ok(Math.abs(Math.hypot(p.x - prior.x, p.s - prior.s) - 0.1) < 0.0001)
    assert.ok(Math.hypot(p.dx - prior.dx, p.dz - prior.dz) < 0.01, 'радиус меньше 10 м на ' + d)
    assert.ok(p.x >= x - 1e-8 && Math.abs(p.s - s) < 90)
    prior = p
  }
})
test('Отъезд и торможение сходятся на площадке, счётчик колёс не обнуляется', () => {
  for (const hz of [24, 60, 97]) {
    let prev = cycleTrip(0)
    assert.equal(prev.mode, 'park')
    for (let i = 1; i <= Math.ceil(hz * tripTime); i++) {
      const p = cycleTrip(i / hz)
      const dt = Math.min(1 / hz, tripTime - (i - 1) / hz)
      assert.ok(Math.abs(p.distance - prev.distance - dt * (p.speed + prev.speed) * 0.5) < 0.00003)
      assert.ok(p.speed >= 0 && p.distance >= prev.distance)
      prev = p
    }
    assert.deepEqual(prev, cycleTrip(0, 1))
    assert.equal(prev.distance, cycleLength)
  }
})
