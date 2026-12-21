import { test } from 'node:test'
import assert from 'node:assert/strict'
import { frameClock } from '../src/rendering/frameClock.ts'
import { cruise, journey } from '../src/simulation/journey.ts'

test('Пробег следует меткам кадров, даже когда обработчик JS то опаздывает, то догоняет', () => {
  for (const hz of [30, 60, 120]) {
    const clock = frameClock()
    const { road, step } = journey()
    const period = 1000 / hz
    clock.step(100, 0)
    for (let n = 1; n <= hz; n++) {
      const dt = clock.step(100 + n * period, (period + (n % 2 ? 4.5 : -4.5)) / 1000)
      step(dt)
      assert.ok(Math.abs(road.travel - (n * cruise) / hz) < 1e-10)
    }
  }
})

test('Учитываем пропущенный кадр, сохраняем пределы шага и не отыгрываем паузу', () => {
  const clock = frameClock()
  clock.step(0, 0)
  assert.equal(clock.step(33, 0.029), 0.033)
  assert.equal(clock.step(213, 0.18), 0.09)
  assert.equal(clock.step(413, 0.2, true), 0.05)
  clock.pause()
  assert.equal(clock.step(8000, 7.587), 0)
  assert.equal(clock.step(8016, 0.015), 0.016)
})

test('При отсутствии или сбое метки берём шаг R3F без повторного учёта интервала', () => {
  const clock = frameClock()
  clock.step(100, 0)
  assert.equal(clock.step(null, 0.015), 0.015)
  assert.equal(clock.step(undefined, 0.02), 0.02)
  assert.equal(clock.step(150, 0.015), 0.015)
  assert.equal(clock.step(150, 0.017), 0.017)
  assert.equal(clock.step(183, 0.016), 0.016)
  assert.equal(clock.step(199, 0.017), 0.016)
  assert.equal(clock.step(5, 0.019), 0.019)
  assert.equal(clock.step(NaN, 0.8), 0.09)
  clock.pause()
  assert.equal(clock.step(undefined, 1.5), 0)
})
