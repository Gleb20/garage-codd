import { test } from 'node:test'
import assert from 'node:assert/strict'
import { conditions } from '../src/simulation/conditions.ts'

test('Тучи опережают дождь и намокание. Один большой шаг совпадает с 360 малыми', () => {
  const sky = conditions()
  assert.deepEqual(sky.weather, { clouds: 0, rain: 0, wet: 0 })
  sky.request({ rain: true })
  for (let i = 1; i <= 360; i++) {
    sky.frame(1 / 60)
    const { clouds, rain, wet } = sky.weather
    assert.ok(clouds > 0 && rain <= clouds && wet <= rain)
    if (i === 90) assert.equal(rain, 0)
    if (i === 180) assert.ok(wet > 0 && rain < 1)
    assert.equal(sky.moving, i < 360)
  }
  const instant = conditions()
  instant.request({ rain: true })
  instant.frame(6)
  assert.deepEqual(sky.weather, instant.weather)
  assert.deepEqual(sky.weather, { clouds: 1, rain: 1, wet: 1 })
  assert.equal(sky.light.phase, 0)
  assert.ok(sky.sample.shadowFade > 0.7)
  sky.request({ rain: false, night: true })
  sky.frame(1)
  assert.equal(sky.weather.rain, 0)
  assert.ok(sky.weather.clouds > 0 && sky.weather.wet > 0.9)
  sky.frame(5)
  assert.equal(sky.weather.clouds, 0)
  assert.ok(Math.abs(sky.weather.wet - 0.5) < 1e-10)
  sky.frame(2)
  assert.ok(sky.moving && sky.light.phase === 1)
  sky.frame(4)
  assert.ok(!sky.moving && sky.weather.wet === 0)
})
test('Разворот из текущей погоды, включая просыхание и сокращённое движение', () => {
  const sky = conditions()
  sky.request({ rain: true, night: true })
  sky.frame(4)
  const half = sky.weather
  sky.request({ rain: false })
  sky.frame(0)
  assert.equal(sky.weather, half)
  sky.frame(0.15)
  assert.ok(sky.weather.rain > 0 && sky.weather.rain < half.rain)
  sky.frame(4)
  const wet = sky.weather.wet
  assert.ok(wet > 0)
  sky.request({ rain: true })
  sky.frame(0.01)
  assert.equal(sky.weather.wet, wet)
  sky.frame(0, true)
  assert.deepEqual(sky.weather, { clouds: 1, rain: 1, wet: 1 })
  sky.request({ night: false, rain: false })
  sky.frame(0, true)
  assert.deepEqual(sky.sample, conditions().sample)
  assert.ok(!sky.moving)
})
