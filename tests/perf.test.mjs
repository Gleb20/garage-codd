import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createPerf, intervals } from '../src/app/perf.ts'

test('p95 по ближайшему рангу, строгие пороги, пустая выборка', () => {
  const values = intervals()
  assert.equal(values.report().p95Ms, null)
  for (const ms of [...Array(16).fill(16), 50, 50.1, 100, 100.1]) values.add(ms)
  assert.deepEqual(values.report(), {
    count: 20,
    fps: 36,
    p50Ms: 16,
    p95Ms: 100,
    maxMs: 100.1,
    over50: 3,
    over100: 1,
  })
})

function session() {
  let time = 0
  let next
  const perf = createPerf({
    now: () => time,
    request(fn) {
      assert.equal(next, undefined)
      next = fn
      return 1
    },
    cancel() {
      next = undefined
    },
  })
  const controls = {
    ok: true,
    current: 'poer',
    pending: null,
    request: { id: 'poer' },
    mode: 'drive',
    park: false,
    rain: false,
    night: false,
    active: {},
  }
  const sim = { mode: 'drive', current: 'poer', road: { mode: 'drive' } }
  const environment = {
    target: { night: false, rain: false },
    light: { phase: 0 },
    weather: { clouds: 0, rain: 0, wet: 0 },
  }
  perf.commit({ ...controls })
  const frame = (ms, clips) => {
    time = ms
    const fn = next
    next = undefined
    fn?.(ms)
    perf.frame(ms, sim, environment, clips)
  }
  const change = (ms, patch) => {
    time = ms
    perf.click({ timeStamp: ms - 2 })
    Object.assign(controls, patch)
    perf.commit({ ...controls })
  }
  return { perf, frame, sim, environment, change, next: () => next }
}

test('ожидание GLB, первый кадр обмена и прибытие различаются, сон не считается', () => {
  const { perf, frame, sim, change, next } = session()
  frame(10)
  frame(25)
  perf.sleep()
  change(1000, { pending: 'kamaz' })
  frame(1010)
  change(1090, { pending: null, request: { id: 'kamaz' } })
  sim.mode = 'swap'
  frame(1120)
  sim.mode = 'drive'
  sim.current = 'kamaz'
  frame(1150)
  frame(1160)
  const report = perf.summary()
  assert.equal(report.raf.maxMs, 110)
  const [swap] = report.actions
  assert.equal(swap.kind, 'swap')
  assert.equal(swap.from, 'poer')
  assert.equal(swap.to, 'kamaz')
  assert.equal(swap.commitMs, 2)
  assert.equal(swap.responseMs, 12)
  assert.equal(swap.sceneMs, 122)
  assert.equal(swap.doneMs, 152)
  assert.equal(swap.raf.over100, 1)
  assert.equal(next(), undefined)
})

test('скрытие прерывает действие, не вносит паузу в rAF и позволяет начать заново', () => {
  const { perf, frame, change, next, sim } = session()
  frame(5)
  change(10, { park: true })
  sim.mode = 'enter'
  frame(20)
  perf.visibility(true)
  assert.equal(next(), undefined)
  frame(10000)
  perf.visibility(false)
  frame(15000)
  frame(15020)
  const report = perf.summary()
  assert.equal(report.raf.count, 2)
  assert.equal(report.raf.maxMs, 20)
  assert.equal(report.actions[0].status, 'hidden')
  assert.equal(report.actions[0].doneMs, null)
})

test('отмена, ошибка и повтор не сливаются в успешную смену', () => {
  const { perf, change } = session()
  change(5, { pending: 'bus' })
  change(10, { pending: 'kamaz' })
  change(15, { pending: null, failure: 'kamaz' })
  change(20, { pending: 'kamaz', failure: null })
  change(25, { pending: null })
  assert.deepEqual(
    perf.summary().actions.map((a) => a.status),
    ['cancelled', 'failed', 'cancelled'],
  )
})

test('съезд по выбору табло, начало подъёма, первое предупреждение и конец клипа', () => {
  const { perf, change, sim, frame } = session()
  change(10, { park: true, active: { display: true }, request: { id: 'poer', point: 'display' } })
  sim.mode = sim.road.mode = 'enter'
  frame(20)
  sim.mode = sim.road.mode = 'park'
  const clips = { Display: { t: 0, d: 1, active: false }, Warning: { active: false } }
  frame(50, clips)
  clips.Display = { t: 0.1, d: 1, active: true }
  frame(60, clips)
  clips.Warning.active = true
  frame(80, clips)
  clips.Display.t = 1
  frame(90, clips)
  const {
    actions: [trip, display],
    firstWarningMs,
  } = perf.summary()
  assert.equal(trip.doneMs, 42)
  assert.equal(display.sceneMs, 52)
  assert.equal(display.doneMs, 82)
  assert.equal(display.warningMs, 72)
  assert.equal(firstWarningMs, 80)
})

test('разворот погоды и независимое окончание заката и высыхания', () => {
  const { perf, change, frame, environment } = session()
  change(10, { rain: true })
  environment.target.rain = true
  environment.weather.wet = 0.5
  frame(20)
  change(30, { night: true })
  change(40, { rain: false })
  environment.target = { night: true, rain: false }
  environment.light.phase = 1
  frame(50)
  environment.weather.wet = 0
  frame(100)
  const [rain, night, dry] = perf.summary().actions
  assert.equal(rain.status, 'cancelled')
  assert.equal(night.doneMs, 22)
  assert.equal(dry.doneMs, 62)
})

test('последний кадр обмена учитывает задержку до следующего rAF, даже перед сном', () => {
  const { perf, frame, sim, change, next } = session()
  frame(10)
  change(16, { pending: 'kamaz' })
  change(21, { pending: null, request: { id: 'kamaz' } })
  sim.current = 'kamaz'
  frame(25)
  perf.sleep()
  assert.ok(next())
  frame(155)
  assert.equal(next(), undefined)
  const [swap] = perf.summary().actions
  assert.equal(swap.doneMs, 11)
  assert.equal(swap.raf.maxMs, 130)
  assert.equal(swap.raf.over100, 1)
  assert.equal(swap.raf.count, 2)
})

test('скрытие после готовности не добавляет паузу в последний интервал', () => {
  const { perf, frame, change, environment, next } = session()
  frame(10)
  change(16, { night: true })
  environment.target.night = true
  environment.light.phase = 1
  frame(25)
  perf.visibility(true)
  assert.equal(next(), undefined)
  perf.visibility(false)
  frame(5010)
  assert.equal(perf.summary().actions[0].raf.maxMs, 15)
})

test('Счётчик программ отделяет подъезд от первого показа и повтора', () => {
  const { perf, frame, sim, change } = session()
  const programs = [1]
  const stop = perf.watch(
    () => () => {},
    () => () => {},
    { info: { programs } },
  )
  const select = (ms, on) =>
    change(ms, { active: { display: on }, request: { id: 'poer', point: 'display' } })
  select(10, true)
  programs.push(2)
  frame(20, { Display: { active: false } })
  sim.mode = 'park'
  const display = (ms, active, t, warning) =>
    frame(ms, { Display: { active, t, d: 1 }, Warning: { active: warning } })
  display(30, true, 0.1, false)
  programs.push(3)
  display(40, true, 0.6, true)
  display(50, true, 1, true)
  select(60, false)
  display(70, false, 0, false)
  select(80, true)
  display(90, true, 1, true)
  const [first, , repeat] = perf.summary().actions
  assert.deepEqual(
    [first.programsAtClick, first.programsBefore, first.programsAtWarning, first.programsAfter],
    [1, 2, 3, 3],
  )
  assert.deepEqual([repeat.programsBefore, repeat.programsAfter], [3, 3])
  stop()
})

test('Замер карты различает сеть, декодирование, ожидание очереди и интервал до следующего кадра', () => {
  const { perf, frame } = session()
  const controller = new AbortController()
  frame(10)
  const map = perf.inspectionMap('drive/display.png', controller.signal)
  frame(14)
  map.fetched()
  frame(37)
  map.decoded()
  frame(70)
  map.uploading()
  frame(102)
  map.uploaded(68)
  controller.abort()
  frame(118)
  assert.deepEqual(perf.summary().inspectionMaps, [
    {
      path: 'drive/display.png',
      startMs: 10,
      fetchMs: 4,
      decodeMs: 23,
      initStartMs: 70,
      initTextureMs: 32,
      nextRafMs: 50,
      initToNextRafMs: 48,
      status: 'done',
    },
  ])
  const hidden = perf.inspectionMap('drive/cab.png', new AbortController().signal)
  hidden.fetched()
  hidden.decoded()
  hidden.uploading()
  hidden.uploaded(118)
  perf.visibility(true)
  perf.visibility(false)
  frame(5000)
  assert.equal(perf.summary().inspectionMaps[1].nextRafMs, undefined)
})
