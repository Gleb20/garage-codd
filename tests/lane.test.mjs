import { test } from 'node:test'
import assert from 'node:assert/strict'
import { branch, cruise, entry, journey } from '../src/simulation/journey.ts'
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
  function arcLength(path) {
    let length = 0,
      previous = 46
    for (let i = 1; i <= 149000; i++) {
      const x = path(i / 1000).x
      length += Math.hypot(0.001, x - previous)
      previous = x
    }
    assert.ok(length > 149)
    return length
  }
  const arrival = arcLength(entry)
  const departure = arcLength(branch)
  assert.ok(Math.abs(departure - 167.7) < 0.001)
  assert.ok(Math.abs(arrival - 167.724) < 0.001)
  for (const { chassis } of fleet.filter((v) => v.route !== 'water')) {
    for (const { stop, exit, merge } of sectors) {
      for (const lap of [0, loop]) {
        for (const dt of [1 / 120, 1 / 60, 1 / 30, 1 / 24, 0.09]) {
          const { road, begin, step } = journey(lap + exit - 53)
          assert.deepEqual([road.mode, road.x, road.speed], ['drive', -3.75, cruise])
          for (const entering of [true, false]) {
            const length = entering ? arrival : departure
            const start = road.travel
            const duration = begin()
            const turns = new Set()
            let straight = false,
              extra = 0
            for (let n = 0; n <= Math.ceil(duration / dt); n++) {
              if (!entering) extra = Math.max(0, dt - road.remaining) * cruise
              const speed = road.speed
              const d = step(dt, chassis.wheelbase)
              assert.ok(entering ? road.speed <= speed : road.speed >= speed)
              const r = Math.abs(road.s - lap - stop)
              const { angle, curvature, x } = entering ? entry(r) : branch(r)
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

test('От прямой до вершины поворота машина набирает курс без контрруления', () => {
  for (const [s, stop] of [
    [174.999, 324],
    [175.001, 540],
  ]) {
    const { road, begin, step } = journey(s)
    const duration = begin()
    assert.ok(Math.abs(duration - road.approach - road.ramp) < 1e-12)
    step(road.approach)
    assert.ok(Math.abs(road.s - (stop - approach)) < 1e-9)
    let heading = 0
    while (road.s < stop - 51) {
      step(0.001)
      if (road.s > stop - 51) break
      assert.ok(-road.yaw > heading && road.turn < 0, 'Контрруление при r = ' + (stop - road.s))
      heading = -road.yaw
    }
    assert.ok(heading > (55.4 * Math.PI) / 180)
    step(road.remaining)
    assert.deepEqual([road.mode, road.s, road.speed, road.indicator], ['park', stop, 0, null])
  }
})

test('Дуга машины совпадает с полотном на стыках вплоть до кривизны', () => {
  // Полотно и обратный путь по-прежнему содержат прежний перегиб.
  assert.equal(branch(82).x, 2.1)
  assert.ok(branch(82).angle > branch(76).angle)
  for (const r of [68, 96]) {
    const join = branch(r)
    for (const delta of [-1e-6, 0, 1e-6]) {
      const p = entry(r + delta)
      assert.ok(Math.abs(p.x - join.x) < 1e-6)
      assert.ok(Math.abs(p.angle - join.angle) < 1e-7)
      assert.ok(Math.abs(p.curvature - join.curvature) < 2e-8)
    }
  }
  // Наклон и кривизна независимо от аналитических производных траектории.
  const h = 0.0001
  for (let i = 6801; i < 9600; i++) {
    const r = i / 100
    const before = entry(r + h),
      p = entry(r),
      after = entry(r - h)
    const dx = after.x - before.x
    assert.ok(Math.abs(p.x - branch(r).x) < 0.37)
    assert.ok(Math.abs(Math.atan2(dx, 2 * h) - p.angle) < 1e-8)
    assert.ok(Math.abs((after.angle - before.angle) / Math.hypot(dx, 2 * h) - p.curvature) < 1e-8)
  }
})

test('На дальнем подходе смена секции не добавляет оборотов колёсам', () => {
  for (const dt of [1 / 120, 1 / 60, 1 / 30, 1 / 24, 0.09]) {
    const { road, step, begin } = journey(175.001)
    begin()
    assert.equal(road.staging, 180)
    let cuts = 0
    while (road.elapsed < road.approach) {
      const { x, yaw, s } = road
      const seconds = Math.min(dt, road.approach - road.elapsed)
      const distance = step(seconds)
      assert.ok(Math.abs(distance - seconds * cruise) < 1e-8)
      const delta = road.s - s
      if (delta > distance + 1e-8) {
        assert.ok(Math.abs(delta - distance - 180) < 1e-8)
        assert.equal(road.x, x)
        assert.equal(road.station, 540)
        cuts++
      }
      assert.ok(road.x - x < 3.75 * dt && Math.abs(road.yaw - yaw) < 0.58 * dt)
      assert.equal(road.speed, cruise)
    }
    assert.equal(cuts, 1)
    while (road.remaining > 0) {
      const speed = road.speed
      const t = Math.min(dt, road.remaining)
      const d = step(t)
      assert.ok(d <= speed * t + 1e-6 && d >= road.speed * t - 1e-6)
    }
  }
})
