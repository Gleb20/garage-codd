import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

const draw = readFileSync(new URL('../src/startup/draw.js', import.meta.url), 'utf8')

test('Запасное колесо передаёт равномерный ход композитору до стыка с моделью', () => {
  let now = 1000,
    tick,
    painted,
    spin
  const { animateWheel, wheelPose } = runInNewContext(draw + '\n;({animateWheel,wheelPose})', {
    performance: { now: () => now, timeOrigin: 100 },
    requestAnimationFrame: (fn) => (tick = fn),
    cancelAnimationFrame: () => (tick = undefined),
  })
  const clock = { start: 100, finish: 760, speed: 4, paused: null, reduced: false }
  const painter = {
    draw: (pose) => (painted = pose),
    dispose() {},
  }
  const surface = {
    animate(frames, options) {
      assert.equal(spin, undefined)
      return (spin = { frames, options, cancel: () => (spin = undefined) })
    },
  }
  const wheel = animateWheel(painter, surface)
  wheel.update(clock)
  assert.ok(painted.omega < clock.speed)
  assert.equal(spin, undefined)
  now = 1100
  const callback = tick
  tick = undefined
  callback()
  assert.equal(typeof tick, 'function')
  assert.equal(spin, undefined)
  clock.preparing = true
  wheel.update(clock)
  assert.equal(tick, undefined)
  assert.equal(spin.options.iterations, Infinity)
  assert.equal(spin.frames.transform.at(-1), 'rotate(1turn)')
  now += 900
  const phase = painted.phase + ((now - spin.startTime) * 2 * Math.PI) / spin.options.duration
  assert.ok(Math.abs(phase - wheelPose(clock, 100 + now).phase) < 1e-8)
  clock.paused = now + 100
  wheel.update(clock)
  assert.equal(spin, undefined)
  assert.equal(tick, undefined)
  clock.paused = null
  wheel.update(clock)
  assert.ok(spin)
  clock.reduced = true
  wheel.update(clock)
  assert.equal(spin, undefined)
  assert.equal(painted.phase, 0)
  clock.reduced = false
  wheel.update(clock)
  assert.ok(spin)
  clock.pose = wheelPose(clock, 100 + now)
  wheel.update(clock)
  assert.equal(spin, undefined)
  assert.equal(tick, undefined)
  assert.equal(painted.phase, clock.pose.phase)
  clock.pose = undefined
  wheel.update(clock)
  wheel.dispose()
  assert.equal(spin, undefined)
  const worker = animateWheel(painter)
  worker.update(clock)
  assert.equal(typeof tick, 'function')
  worker.dispose()
})
