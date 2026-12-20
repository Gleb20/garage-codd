import { test } from 'node:test'
import assert from 'node:assert/strict'
import { conditions, daylight } from '../src/simulation/conditions.ts'

test('Закат и рассвет идут ровно 8 секунд времени симуляции, цель дождя независима', () => {
  const sky = conditions()
  assert.deepEqual(sky.target, { night: false, rain: false })
  sky.request({ rain: true })
  assert.equal(sky.frame(5), false)
  sky.request({ night: true })
  for (let i = 1; i <= 480; i++) {
    assert.ok(sky.frame(1 / 60))
    assert.ok(Math.abs(sky.light.phase - i / 480) < 1e-10)
    assert.equal(sky.moving, i < 480)
  }
  assert.equal(sky.frame(1), false)
  assert.deepEqual(sky.light, daylight(1))
  sky.request({ night: false })
  assert.ok(sky.target.rain)
  sky.frame(8)
  assert.deepEqual(sky.light, daylight(0))
})

test('Пауза и быстрые развороты сохраняют текущий свет, сокращённое движение сразу даёт цель', () => {
  const sky = conditions()
  sky.request({ night: true })
  sky.frame(4)
  const half = sky.light
  sky.frame(0)
  sky.request({ night: false })
  assert.equal(half, sky.light)
  sky.frame(0.125)
  assert.ok(sky.light.phase < 0.5)
  sky.request({ night: true })
  sky.frame(0.125)
  assert.deepEqual(sky.light, half)
  sky.frame(0, true)
  assert.ok(!sky.moving)
  assert.deepEqual(sky.light, daylight(1))
  sky.request({ night: false })
  sky.frame(0, true)
  assert.deepEqual(sky.light, daylight(0))
})

test('Солнце проходит горизонт, тени слабеют, огни загораются по очереди', () => {
  let prev = daylight(0)
  assert.deepEqual(prev.sun, [5.55, 7.44, -3.76])
  for (let i = 1; i <= 480; i++) {
    const next = daylight(i / 480)
    for (const key of [
      'dusk',
      'lamps',
      'headlights',
      'instruments',
      'windows',
      'board',
      'shadowFade',
    ]) {
      assert.ok(prev[key] <= next[key] && next[key] <= 1 && next[key] - prev[key] < 0.04, key)
    }
    assert.ok(next.sun[1] <= prev.sun[1])
    prev = next
  }
  assert.ok(daylight(0.5).gold > 0.9 && prev.sun[1] < 0)
  assert.ok(daylight(0.52).windows > 0 && daylight(0.52).lamps === 0)
  assert.ok(daylight(0.61).headlights > 0 && daylight(0.61).board === 0)
})
