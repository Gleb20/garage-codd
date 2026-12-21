// node tests/bench/cruise.mjs [dist] — четыре минутных заезда из обычного HUD.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { chromium } from 'playwright'
import { sceneTime } from '../../src/camera/intro.js'
import { cruise } from '../../src/simulation/journey.ts'
import { block, loop } from '../../src/world/ring.ts'
import { serve } from './server.mjs'

const duration = 60_000
mkdirSync('.cache/qa', { recursive: true })
const out = mkdtempSync('.cache/qa/cruise-')
const requests = []
const server = serve(resolve(process.argv[2] || 'dist'), requests).listen(0, '127.0.0.1')
await once(server, 'listening')
const base = 'http://127.0.0.1:' + server.address().port + '/?start=poer'
console.log(out)

function observe() {
  const data = (window.ride = { callbacks: [], tasks: [], hidden: [] })
  document.addEventListener('visibilitychange', () => data.hidden.push(performance.now()))
  new PerformanceObserver((batch) => {
    for (const e of batch.getEntries()) data.tasks.push([e.startTime, e.duration])
  }).observe({ type: 'longtask', buffered: true })
  requestAnimationFrame(function tick() {
    data.callbacks.push(performance.now())
    requestAnimationFrame(tick)
  })
}

const round = (n) => Math.round(n * 10) / 10
function intervals(times, from, until) {
  // Включаем интервал через правую границу окна. Иначе пропуск
  // на стыке заставки и управления исчез бы из обеих выборок.
  const rows = []
  for (let i = 1; i < times.length; i++) {
    const t = times[i - 1]
    if (t >= from && t < until) rows.push([times[i] - t, t - from])
  }
  assert.ok(rows.length && times.at(-1) >= until, 'Неполная запись кадров')
  rows.sort(([a], [b]) => a - b)
  const percentile = (q) => round(rows[Math.ceil(rows.length * q) - 1][0])
  const over = (limit) => rows.filter(([ms]) => ms > limit).length
  return {
    count: rows.length,
    p50: percentile(0.5),
    p95: percentile(0.95),
    max: percentile(1),
    at: round(rows.at(-1)[1]),
    over33: over(33.5),
    over50: over(50),
    over100: over(100),
  }
}

async function check(page, label, url) {
  const session = await page.context().newCDPSession(page)
  const events = []
  const errors = []
  const error = (e) => errors.push(e.message)
  page.on('pageerror', error)
  session.on('Tracing.dataCollected', ({ value }) => {
    for (const e of value)
      if (['garage:frame', 'garage:interactive', 'DrawFrame', 'DroppedFrame'].includes(e.name))
        events.push(e)
  })
  requests.length = 0
  await session.send('Tracing.start', {
    categories: '-*,disabled-by-default-devtools.timeline.frame,blink.user_timing',
  })
  await page.goto(url)
  const drive = page.locator('main.ready[data-car=poer][data-mode=drive]')
  await drive.waitFor()
  await page.waitForTimeout(duration + 500)
  assert.ok(await drive.isVisible())
  const complete = new Promise((resolve) => session.once('Tracing.tracingComplete', resolve))
  await session.send('Tracing.end')
  const trace = await complete
  assert.ok(!trace.dataLossOccurred, 'Chrome потерял часть трассы')
  await session.detach()
  page.off('pageerror', error)
  const data = await page.evaluate(() => ({
    ...ride,
    marks: Object.fromEntries(
      performance
        .getEntriesByType('mark')
        .filter((e) => e.name.startsWith('garage:'))
        .map((e) => [e.name.slice(7), e.startTime]),
    ),
    resources: performance
      .getEntriesByType('resource')
      .map((e) => [new URL(e.name).pathname, e.responseEnd]),
    viewport: [innerWidth, innerHeight, devicePixelRatio],
  }))
  const { frame, interactive } = data.marks
  const anchor = events.find((e) => e.name === 'garage:interactive')
  assert.ok(anchor && frame < interactive)
  const samples = (name) =>
    events
      .filter((e) => e.pid === anchor.pid && e.name === name)
      .map((e) => (e.ts - anchor.ts) / 1000 + interactive)
      .sort((a, b) => a - b)
  const draw = samples('DrawFrame')
  const dropped = samples('DroppedFrame')
  const report = (start, end) => ({
    callback: intervals(data.callbacks, start, end),
    draw: intervals(draw, start, end),
    dropped: dropped.filter((t) => t >= start && t < end).length,
    tasks: data.tasks.filter(([t, ms]) => t < end && t + ms > start),
    resources: data.resources.filter(([, t]) => t >= start && t < end),
  })
  const entry = report(frame, interactive)
  const motion = report(interactive, interactive + duration)
  // Координата для повтора в окрестности пика. Штатный старт с нулевым
  // вводом, короткий отлёт и постоянные 80 км/ч. Не читаем состояние из QA.
  const seconds = data.marks.scene - data.marks.entry < 1100 ? 0.8 : 1.6
  const approach = sceneTime(seconds, seconds, 1.6 / cruise)
  const pos = (47 + cruise * (approach + motion.draw.at / 1000)) % loop
  const result = {
    label,
    browser: page.context().browser().version(),
    requests: requests.length,
    entry,
    motion,
    approximateMetres: round(pos),
    nearestSector: Math.round(pos / block) % (loop / block),
  }
  writeFileSync(
    out + '/' + label + '.json',
    JSON.stringify({ result, data, draw, dropped, errors, requests }),
  )
  console.log(JSON.stringify(result))
  assert.deepEqual(errors, [])
  assert.deepEqual(data.hidden, [])
}

try {
  for (const quality of ['standard', 'adaptive']) {
    const context = await chromium.launchPersistentContext('', {
      channel: 'chrome',
      args: ['--enable-gpu', '--use-angle=metal', '--disk-cache-size=268435456'],
      viewport: { width: 1366, height: 820 },
      deviceScaleFactor: 2,
      reducedMotion: 'no-preference',
    })
    try {
      const page = context.pages()[0]
      await page.addInitScript(observe)
      for (const run of ['cold', 'warm'])
        await check(
          page,
          quality + '-' + run,
          base + (quality === 'adaptive' ? '&quality=adaptive' : ''),
        )
    } finally {
      await context.close()
    }
  }
} finally {
  server.close()
}
