import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { vehicleById } from '../src/vehicles/registry.ts'

// Проверяем именно встроенный в HTML выбор, в том числе число обращений к генератору.
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8')
function start(search, sample) {
  const script = html.match(/<script id="choose-start">([\s\S]*?)<\/script>/)
  assert.ok(script)
  let calls = 0
  const dataset = {}
  runInNewContext(script[1], {
    document: { documentElement: { dataset } },
    URLSearchParams,
    location: { search },
    history: {},
    Math: {
      floor: Math.floor,
      random: () => {
        calls++
        return sample
      },
    },
  })
  assert.equal(calls, Number(sample !== undefined))
  return dataset.start
}

test('Старт до React — четыре равных интервала и ровно одна выборка', () => {
  for (const [index, id] of ['poer', 'moskvich', 'kamaz', 'bus'].entries()) {
    assert.equal(vehicleById[id].route, 'road')
    assert.equal(start('', index / 4), id)
    assert.equal(start('', (index + 1) / 4 - Number.EPSILON), id)
    assert.equal(start('?start=' + id), id)
    assert.equal(start('?qa&movie&start=' + id), id)
  }
  assert.equal(start('?start=kater&night=1'), 'kater')
  assert.equal(start('?qa&river&start=kater'), 'poer')
  for (const key of ['moto', 'velo', 'constructor', '']) {
    assert.equal(start('?start=' + key, 0.51), 'kamaz')
    assert.equal(start('?qa&start=' + key), 'poer')
  }
  for (const query of ['?qa', '?qa&prism', '?qa&river&pier', '?qa&cycle&night'])
    assert.equal(start(query), 'poer')
})

const draw = readFileSync(new URL('../src/startup/draw.js', import.meta.url), 'utf8')

test('Сборка, разгон и равномерное вращение идут по одним часам, пауза сохраняет позу', () => {
  const pose = runInNewContext(draw + '\nwheelPose')
  const clock = { start: 100, finish: 760, speed: 4 }
  const sample = (ms) => pose(clock, clock.start + ms)
  const finish = clock.finish
  assert.equal(sample(finish / 2).assembly, 0.5)
  assert.equal(sample(finish).assembly, 1)
  const roll = finish - 240
  assert.equal(sample(roll).omega, 0)
  assert.equal(sample(roll + 160).omega, 2)
  assert.ok(sample(finish).omega > clock.speed * 0.8)
  assert.equal(sample(roll + 320).omega, 4)
  for (const ms of [roll, roll + 160, finish, roll + 320, finish + 500]) {
    const speed = (sample(ms + 0.01).phase - sample(ms - 0.01).phase) / 0.00002
    assert.ok(Math.abs(speed - sample(ms).omega) < 1e-6)
  }
  const moving = sample(finish + 100)
  clock.paused = clock.start + finish + 100
  assert.deepEqual(sample(5000), moving)
  clock.reduced = true
  assert.deepEqual({ ...sample(5000) }, { assembly: 1, phase: 0, omega: 0 })
})

test('После статичного колеса разгон начинается с нуля, сборка не повторяется', () => {
  const script = readFileSync(new URL('../src/startup/wheel.js', import.meta.url), 'utf8')
  let now = 0,
    sync
  const motion = {
    matches: true,
    addEventListener: (_, fn) => (sync = fn),
    removeEventListener() {},
  }
  const mount = runInNewContext(
    draw + '\nwheelShader = () => ({ draw(){}, dispose(){} })\n' + script + '\nmountWheel',
    {
      document: { createElement: () => ({}), addEventListener() {}, removeEventListener() {} },
      window: { addEventListener() {}, removeEventListener() {} },
      matchMedia: () => motion,
      performance: { now: () => now, timeOrigin: 100 },
      devicePixelRatio: 1,
      requestAnimationFrame: () => 1,
      cancelAnimationFrame() {},
    },
  )
  const wheel = mount(
    {
      clientWidth: 100,
      getBoundingClientRect: () => ({ width: 100, left: 0, top: 0 }),
      append() {},
      replaceChildren() {},
    },
    'poer',
  )
  now = 2100
  const still = wheel.sample()
  assert.equal(still.assembly, 1)
  assert.equal(still.omega, 0)
  motion.matches = false
  sync()
  assert.deepEqual(wheel.sample(), still)
  now += 160
  const turning = wheel.sample()
  assert.equal(turning.assembly, 1)
  assert.ok(Math.abs(turning.omega * turning.radius - 0.8) < 1e-8)
  motion.matches = true
  sync()
  assert.deepEqual(wheel.sample(), still)
  wheel.dispose()
})

test('Полоса и число догоняют подтверждённый процент, останавливаются и не прыгают после сна', () => {
  let now = 0,
    tick,
    sync,
    width = 0
  const motion = { matches: false, addEventListener() {}, removeEventListener() {} }
  const document = {
    hidden: false,
    addEventListener: (_, fn) => (sync = fn),
    removeEventListener() {},
  }
  const mount = runInNewContext(draw + '\nmountMeter', {
    document,
    matchMedia: () => motion,
    performance: { now: () => now },
    requestAnimationFrame: (fn) => (tick = fn),
    cancelAnimationFrame: () => (tick = undefined),
  })
  const number = { textContent: '0' }
  const element = {
    firstElementChild: number,
    style: {
      getPropertyValue: () => String(width / 100),
      setProperty: (_, value) => (width = value * 100),
    },
  }
  let meter = mount(element)
  function step(ms = 16) {
    now += ms
    const callback = tick
    tick = undefined
    callback?.(now)
    assert.equal(Number(number.textContent), Math.floor(width + 1e-8))
  }
  meter.update(60)
  step()
  assert.ok(width > 0 && width < 60)
  const beforeRetry = width
  meter.dispose()
  meter = mount(element)
  meter.update(60)
  step(0)
  assert.equal(width, beforeRetry)
  document.hidden = true
  sync()
  const frozen = width
  meter.update(96)
  assert.equal(tick, undefined)
  step(5000)
  assert.equal(width, frozen)
  document.hidden = false
  sync()
  step()
  assert.ok(width > frozen && width < frozen + 10)
  for (let i = 0; i < 80; i++) {
    step()
    assert.ok(width <= 96)
  }
  assert.equal(width, 96)
  assert.equal(tick, undefined)
  meter.update(97)
  step(32)
  assert.ok(width > 96 && width < 97)
  for (let i = 0; i < 10; i++) step()
  assert.equal(width, 97)
  assert.equal(tick, undefined)
  meter.update(100)
  assert.equal(meter.complete, false)
  step()
  assert.ok(width < 100)
  motion.matches = true
  sync()
  assert.equal(width, 100)
  assert.equal(meter.complete, true)
  assert.equal(tick, undefined)
  meter.dispose()
})
