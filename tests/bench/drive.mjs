import assert from 'node:assert/strict'
import { cycleLength } from '../../src/world/cycle.ts'
import { riverSpeed } from '../../src/simulation/patrol.ts'
import { promenade } from '../../src/world/river.ts'
import { instrumentation } from './memory.mjs'
import { trace, observe } from './trace.mjs'

const periods = { poer: 1296, velo: cycleLength, kater: promenade.length }
export async function drive(page, url, mobile) {
  await page.addInitScript(instrumentation, 'live')
  await page.addInitScript(trace)
  await page.goto(url + '?qa&start=poer')
  await page.waitForFunction(() => window.bench?.modelFrameMs && inspectPoer.sim.mode === 'drive')
  await page.evaluate(observe)
  const hit = async (selector) =>
    mobile ? page.locator(selector).tap() : page.locator(selector).click()
  const stop = () => page.evaluate(() => markPhase(null))
  async function conditions(night, rain) {
    const was = await page.evaluate(() => inspectPoer.environment.target)
    if (was.night !== night) await hit('[data-id=night]')
    if (was.rain !== rain) {
      await hit('[data-id=options]')
      await hit('[data-id=rain]')
      await page.keyboard.press('Escape')
    }
    await page.waitForFunction(
      ([n, r]) =>
        inspectPoer.environment.target.night === n && inspectPoer.environment.target.rain === r,
      [night, rain],
    )
    await page.evaluate(() => {
      const { advance, sim, environment } = inspectPoer
      advance(12, { id: sim.current, park: false, name: 'drive' }, {})
      if (environment.moving) throw Error('Не установились условия')
    })
  }
  async function exchange(id, measure) {
    await hit('[data-id=catalog]')
    const item = 'dialog button[data-car=' + id + ']'
    if (measure)
      await page.locator(item).evaluate((b, id) => {
        b.addEventListener(
          'click',
          () => {
            const { advance, sim, focus } = inspectPoer
            const at = id === 'kamaz' ? 620 : 690
            advance(
              ((at - (sim.road.s % 1296) + 1296) % 1296) / sim.road.speed,
              { id: sim.current, park: false, name: 'drive' },
              {},
            )
            focus('drive')
            markPhase('swap-' + id)
          },
          { once: true, capture: true },
        )
      }, id)
    await hit(item)
    await page.waitForFunction((id) => !!inspectPoer.vehicles[id], id)
    if (!measure)
      await page.evaluate((id) => {
        for (let i = 0; i < 64; i++)
          inspectPoer.advance(0.25, { id, park: false, name: 'drive' }, {})
      }, id)
    await page.waitForFunction(
      (id) => inspectPoer.sim.current === id && inspectPoer.sim.mode === 'drive',
      id,
    )
    await stop()
    assert.deepEqual(await page.evaluate(() => Object.keys(inspectPoer.vehicles)), [id])
  }

  // Перемотка допустима только между выборками. Сама выборка идёт по часам приложения.
  async function segment(id, key, at, seconds) {
    await page.evaluate(
      async ({ id, key, at, seconds, period }) => {
        const { sim, focus, advance } = inspectPoer
        const position = () =>
          id === 'kater' ? sim.boat.x : id === 'velo' ? sim.road.distance : sim.road.s
        const speed = sim.road.speed
        const req = { id, park: false, name: 'drive' }
        const tick = () => new Promise(requestAnimationFrame)
        // Начало на следующей подходящей дуге. После перемотки воссоздаём
        // полную историю кормы и идём к границе по живым часам из запаса 0,3 с.
        const warmup = id === 'kater' ? 5.5 : 0
        const first = id === 'kater' ? Math.max(at, position()) : position()
        const start = Math.ceil((first + speed * (warmup + 0.3) - at) / period) * period + at
        advance((start - position()) / speed - warmup - 0.3, req, {})
        for (let i = 0; i < Math.round(warmup * 20); i++) advance(0.05, req, {})
        focus('drive')
        const deadline = performance.now() + 30000
        async function until(t) {
          while (position() < t) {
            if (performance.now() > deadline) throw Error('Маршрут остановился ' + key)
            await tick()
          }
        }
        await until(start)
        if (position() - start > 0.091 * speed) throw Error('Пропущен старт ' + key)
        markPhase(key)
        await until(start + seconds * speed)
        markPhase(null)
      },
      { id, key, at, seconds, period: periods[id] },
    )
  }
  const climates = [
    [false, false, 'day'],
    [false, true, 'day-wet'],
    [true, true, 'night-wet'],
    [true, false, 'night'],
  ]
  await page.evaluate(async () => {
    const { advance, sim } = inspectPoer
    for (let i = 0; i < 6; i++) {
      advance(216 / sim.road.speed, { id: 'poer', park: false, name: 'drive' }, {})
      await new Promise(requestAnimationFrame)
    }
  })
  await segment('poer', 'poer-day', 315, 165 / (80 / 3.6))
  for (const name of ['sunset', 'repeat']) {
    if (name === 'repeat') await conditions(false, false)
    await page.evaluate(() => {
      const { sim, advance, focus } = inspectPoer
      advance(
        ((315 - (sim.road.s % 1296) + 1296) % 1296) / sim.road.speed,
        { id: 'poer', park: false, name: 'drive' },
        {},
      )
      focus('drive')
    })
    await page.locator('[data-id=night]').evaluate((b, name) => {
      b.addEventListener('click', () => markPhase(name), { once: true, capture: true })
    }, name)
    await hit('[data-id=night]')
    await page.waitForFunction(
      () => inspectPoer.environment.light.phase === 1 && !inspectPoer.environment.moving,
    )
    await stop()
  }
  for (const [night, rain, label] of climates.slice(1).reverse()) {
    await conditions(night, rain)
    await segment('poer', 'poer-' + label, 315, 1.2)
  }
  await conditions(false, false)
  await exchange('kamaz', true)
  await exchange('poer', true)
  for (const id of ['velo', 'kater']) {
    await exchange(id, false)
    for (const [night, rain, label] of climates) {
      await conditions(night, rain)
      await segment(
        id,
        id + '-' + label,
        id === 'velo' ? 24 : promenade.start + 20 * riverSpeed,
        1.2,
      )
    }
  }
  await exchange('poer', false)
  await conditions(true, true)
  await hit('[data-id=equipment]')
  const item = 'dialog button[data-id=cargo]'
  await page.locator(item).evaluate((b) => {
    b.addEventListener(
      'click',
      () => {
        const { sim, advance, focus } = inspectPoer
        advance(
          ((380 - (sim.road.s % 1296) + 1296) % 1296) / sim.road.speed,
          { id: 'poer', park: false, name: 'drive' },
          {},
        )
        focus('drive')
        markPhase('entry')
      },
      { once: true, capture: true },
    )
  })
  await hit(item)
  await page.waitForFunction(() => inspectPoer.sim.mode === 'park')
  await page.evaluate(async () => {
    markPhase('cargo')
    const end = performance.now() + 3000
    while (performance.now() < end) await new Promise(requestAnimationFrame)
    markPhase(null)
    if (!inspectPoer.vehicles.poer.clips.Tray.t || !inspectPoer.sim.inspectable)
      throw Error('Осмотр не начался')
  })
  const result = await page.evaluate(() => endTrace())
  assert.equal(Object.keys(result.phases).length, 18)
  for (const [phase, rows] of Object.entries(result.phases)) {
    assert(
      rows.length > 30 &&
        rows.every((f) => f.calls > 0 && f.raf > 0 && f.submit > 0 && f.parts.screen),
      phase,
    )
    if (/^(poer|velo|kater)-/.test(phase)) {
      const wet = +phase.endsWith('-wet')
      assert(
        rows.every(
          (f) =>
            f.model === phase.split('-')[0] &&
            f.mode === 'drive' &&
            f.rain === wet &&
            f.wet === wet &&
            f.phase === +phase.includes('night'),
        ),
        phase,
      )
    }
    if (phase === 'sunset' || phase === 'repeat')
      assert(rows.some((f) => f.phase > 0 && f.phase < 1) && rows.at(-1).phase === 1, phase)
    if (phase.startsWith('kater-'))
      assert(
        rows.every((f) => f.wake >= 6 * 35),
        'Пустой след',
      )
    if (phase === 'cargo')
      assert(rows.every((f) => f.phase === 1 && f.rain === 1 && f.mode === 'park'))
  }
  return result
}
