import { test } from 'node:test'
import assert from 'node:assert/strict'
import { branch, cruise, journey } from '../src/simulation/journey.ts'
import { sectors, loop, approach } from '../src/world/ring.ts'
import { fleet } from '../src/vehicles/registry.ts'

test('Две полосы соединены гладко, до и после ответвления есть прямая', () => {
  for (const [r, x] of [
    [149, -3.75],
    [101, 0],
    [96, 0],
  ]) {
    for (const dr of [-1e-5, 0, 1e-5]) {
      const p = branch(r + dr)
      assert.ok(Math.abs(p.x - x) < 1e-10)
      assert.ok(Math.abs(p.angle) < 1e-10)
      assert.ok(Math.abs(p.curvature) < 2e-7)
    }
  }
  assert.equal(branch(125).x, -1.875)
  // Запас по ширине двух полос до крайних линий с учётом свеса и разворота.
  for (let i = 96 * 40; i <= 149 * 40; i++) {
    const { x, cos, sin } = branch(i / 40)
    const extent = 1.4 * cos + 3.5 * Math.abs(sin)
    assert.ok(x - extent > -5.625 + 0.08 && x + extent < 1.98 - 0.085)
  }
})

test('Оба манёвра на каждом участке и шве кольца зависят от шасси, путь не зависит от FPS', () => {
  // Независимая сверка длины по хордам с шагом 1 мм.
  let length = 0,
    previous = 46
  for (let i = 1; i <= 149000; i++) {
    const x = branch(i / 1000).x
    length += Math.hypot(0.001, x - previous)
    previous = x
  }
  assert.ok(length > 149)
  for (const { chassis } of fleet) {
    for (const { stop, exit, merge } of sectors) {
      for (const lap of [0, loop]) {
        for (const dt of [1 / 120, 1 / 60, 1 / 30, 1 / 24, 0.09]) {
          const { road, begin, step } = journey(lap + exit - 53)
          assert.deepEqual([road.mode, road.x, road.speed], ['drive', -3.75, cruise])
          for (const entering of [true, false]) {
            const start = road.travel
            const duration = begin()
            const turns = new Set()
            let straight = false,
              extra = 0
            for (let n = 0; n <= Math.ceil(duration / dt); n++) {
              if (!entering) extra = Math.max(0, dt - road.remaining) * cruise
              const d = step(dt, chassis.wheelbase)
              const r = Math.abs(road.s - lap - stop)
              const { angle, curvature, x } = branch(r)
              assert.ok(Math.abs(x - road.x) < 1e-9)
              assert.ok(Math.abs(road.turn + Math.atan(chassis.wheelbase * curvature)) < 1e-9)
              assert.ok(Math.abs(road.yaw - (entering ? -angle : angle)) < 1e-9)
              if (r > approach) {
                assert.equal(road.speed, cruise)
                if (r < 101) {
                  assert.equal(road.x, 0)
                  straight = true
                }
                if (road.turn) turns.add(Math.sign(road.turn))
                if (!entering && r > 99) assert.ok(Math.abs(d / dt - cruise) < 1e-8)
              }
              if (road.mode === (entering ? 'park' : 'drive')) break
            }
            assert.deepEqual([...turns], entering ? [-1, 1] : [1, -1])
            assert.ok(straight)
            assert.ok(Math.abs(road.travel - start - length - extra) < 1e-5)
            assert.ok(Math.abs(road.s - lap - (entering ? stop : merge + 53 + extra)) < 1e-8)
            assert.equal(road.x, entering ? 46 : -3.75)
          }
        }
      }
    }
  }
})
