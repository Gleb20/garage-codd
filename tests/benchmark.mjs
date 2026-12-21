// npm run benchmark -- dist ../after.json
// Each DPR starts a fresh Chrome profile. The built viewer runs unmodified on loopback.
import { chromium } from 'playwright'
import { instrumentation } from './bench/memory.mjs'
import { serve } from './bench/server.mjs'
import { readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { once } from 'node:events'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'

// npm run benchmark -- --protocol .cache/22F/A/dist dist .cache/comparison
if (process.argv[2] === '--protocol') {
  const { protocol } = await import('./bench/protocol.mjs')
  await protocol(...process.argv.slice(3))
  process.exit(0)
}

const root = resolve(process.argv[2] || 'dist')
const output = process.argv[3]
const portrait = process.env.GARAGE_PORTRAIT === '1'
const viewport = portrait ? { width: 390, height: 844 } : { width: 1366, height: 820 }
const server = serve(root)

async function scenario({ velo, water }) {
  const { gl, sim, advance, vehicles, roadScene, mirror } = window.inspectPoer
  const context = gl.getContext()
  const debug = context.getExtension('WEBGL_debug_renderer_info')
  const gpu = debug && context.getParameter(debug.UNMASKED_RENDERER_WEBGL)
  const frame = () => new Promise(requestAnimationFrame)
  // Seek only during warm-up. Touch every section, then approach the same
  // junction at normal speed. All recorded frames use the real viewer clock.
  const start = Math.ceil(sim.road.s / 1296) * 1296
  for (let s = start - 1080; s <= start + 216; s += 216) {
    if (s > sim.road.s)
      advance((s - sim.road.s) / sim.road.speed, { id: 'poer', park: false, name: 'drive' }, {})
    await frame()
  }
  const readings = {}
  let last = await frame(),
    passes = gl.info.render.frame
  gl.info.reset()
  const sample = async (name, selecting = false) => {
    const now = await frame()
    if (selecting && !window.selectionTime) name = undefined
    const { calls, triangles, frame: n } = gl.info.render
    if (name) (readings[name] ??= []).push([now - last, calls, triangles, n - passes])
    gl.info.reset()
    passes = n
    last = now
    if (now > 120000 || context.isContextLost())
      throw Error('Timeout or context lost during ' + name)
  }
  // Пока пользователь открывает панель, продолжаем обнулять покадровые счётчики.
  const pick = async (trigger, item, phase) => {
    window.selectionTime = null
    const press = window.pick(trigger, item)
    let error
    press.catch((e) => {
      error = e
    })
    while (!window.selectionTime && !error) await sample(phase, true)
    await press
  }
  while (sim.road.s < start + 315) await sample()
  while (sim.road.s < start + 480) await sample('drivePoer')
  const handovers = []
  if (
    performance
      .getEntriesByType('resource')
      .some(
        (e) =>
          new URL(e.name).pathname.endsWith('.glb') &&
          !new URL(e.name).pathname.endsWith('/Poer.glb'),
      )
  )
    throw Error('Unexpected request before selection')
  const route = water
    ? ['kater', 'poer', 'kater']
    : velo
      ? ['velo', 'poer', 'velo']
      : ['moskvich', 'kamaz', 'bus', 'moto', 'poer', 'kamaz', 'moskvich', 'bus', 'moto', 'poer']
  for (const [i, car] of route.entries()) {
    const key = car + (i >= (velo || water ? 2 : 5) ? '_repeat' : '')
    const from = sim.current
    await pick('[data-id=catalog]', '[data-car=' + car + ']', 'swapTo_' + key)
    const clickTime = window.selectionTime
    while (!vehicles[car]) {
      if (
        !vehicles[from]?.root.visible ||
        sim.current !== from ||
        document.querySelector('.notice [role=alert]')
      )
        throw Error('Lost vehicle while loading ' + car)
      await sample('swapTo_' + key)
    }
    const mountedMs = performance.now() - clickTime
    while (sim.current !== car || sim.mode !== 'drive') await sample('swapTo_' + key)
    const until = sim.road.travel + (car === 'velo' ? 30 : 50)
    while (sim.road.travel < until) await sample('cruise_' + key)
    if (
      Object.keys(vehicles).length !== 1 ||
      roadScene.bindings !== 1 ||
      mirror.bindings !== Number(!!vehicles[car].definition.reflections)
    )
      throw Error('Unexpected resources after exchange to ' + car)
    handovers.push({
      from,
      car,
      mountedMs,
      ...gl.info.memory,
      programs: gl.info.programs.length,
      ...window.bench.memory(),
    })
  }
  await pick(
    '[data-id=equipment]',
    water ? '[data-id=search]' : velo ? '[data-id=case]' : '[data-id=cargo]',
    'enterParking',
  )
  while (sim.mode !== 'park') await sample('enterParking')
  const parked = last
  while (last - parked < 4000) await sample(water ? 'parkSearch' : velo ? 'parkCase' : 'parkCargo')
  const clip = water
    ? vehicles.kater.clips.Search
    : velo
      ? vehicles.velo.clips.OpenCase
      : vehicles.poer.clips.Tray
  if (
    !document.querySelector(water ? '.equipment-card .toggle-point' : '.equipment-card .tools') ||
    !clip.t
  )
    throw Error('Equipment was not activated')
  return {
    gpu,
    deviceDpr: devicePixelRatio,
    renderDpr: gl.getPixelRatio(),
    drawingBuffer: [context.drawingBufferWidth, context.drawingBufferHeight],
    modelSubmitMs: window.bench.modelSubmitMs,
    modelFrameMs: window.bench.modelFrameMs,
    textures: { count: gl.info.memory.textures, ...window.bench.memory() },
    handovers,
    models: performance
      .getEntriesByType('resource')
      .filter((e) => new URL(e.name).pathname.endsWith('.glb'))
      .map(({ name, startTime, responseEnd, transferSize, decodedBodySize }) => ({
        path: new URL(name).pathname,
        startTime,
        responseEnd,
        transferSize,
        decodedBodySize,
      })),
    readings,
  }
}

function summarize(rows) {
  const column = (i) => rows.map((r) => r[i]).sort((a, b) => a - b)
  const quantile = (a, p) => a[Math.ceil(a.length * p) - 1]
  const intervals = column(0)
  const summary = {
    frames: rows.length,
    durationMs: intervals.reduce((a, b) => a + b, 0),
    p50Ms: quantile(intervals, 0.5),
    p95Ms: quantile(intervals, 0.95),
    maxMs: intervals.at(-1),
    over33msPct: (100 * intervals.filter((ms) => ms > 1000 / 30).length) / rows.length,
    over50msPct: (100 * intervals.filter((ms) => ms > 50).length) / rows.length,
  }
  for (const [i, name] of ['calls', 'triangles', 'renders'].entries()) {
    const data = column(i + 1)
    summary[name + 'P50'] = quantile(data, 0.5)
    summary[name + 'P95'] = quantile(data, 0.95)
  }
  assert(summary.frames > 10 && summary.callsP50 > 0, 'Missing samples')
  return summary
}

async function run(dpr) {
  const browser = await chromium.launch({
    channel: 'chrome',
    headless: true,
    args: ['--enable-gpu', '--use-angle=metal'],
  })
  try {
    const page = await browser.newPage({
      viewport,
      deviceScaleFactor: dpr,
      isMobile: portrait,
      hasTouch: portrait,
    })
    const errors = []
    page.on('pageerror', (err) => errors.push(err.message))
    page.on('console', (m) => {
      if (m.type() === 'error' || /WebGL: INVALID|GL_INVALID_/.test(m.text()))
        errors.push(m.text().slice(0, 500))
    })
    await page.addInitScript(instrumentation)
    await page.goto('http://127.0.0.1:' + server.address().port + '/?qa')
    await page.waitForFunction(
      () => window.bench?.modelFrameMs && window.inspectPoer?.sim?.mode === 'drive',
    )
    console.error(
      'DPR',
      dpr,
      'first model frame, ms',
      await page.evaluate(() => window.bench.modelFrameMs),
    )
    if (process.env.GARAGE_NIGHT === '1') {
      await page.locator('[data-id=night]').click()
      await page.waitForFunction(() => inspectPoer.roadScene.night)
    }
    // Время выбора считаем от клика по модели или детали, без открытия панели.
    await page.exposeFunction('pick', async (trigger, item) => {
      const press = async (target) => (portrait ? target.tap() : target.click())
      await press(page.locator(trigger))
      const target = page.locator('dialog button' + item)
      await target.evaluate((button) =>
        button.addEventListener(
          'click',
          () => {
            window.selectionTime = performance.now()
          },
          { once: true, capture: true },
        ),
      )
      await press(target)
    })
    const velo = process.env.GARAGE_VELO === '1'
    const water = process.env.GARAGE_KATER === '1'
    const { readings, ...metrics } = await page.evaluate(scenario, { velo, water })
    await page.locator('[data-id=equipment]').click()
    await page
      .locator(`button[data-id=${water ? 'search' : velo ? 'case' : 'cargo'}][aria-pressed=true]`)
      .waitFor()
    assert.deepEqual(errors, [])
    const phases = Object.fromEntries(Object.entries(readings).map(([k, v]) => [k, summarize(v)]))
    console.error('DPR', dpr, metrics.gpu, 'route p95, ms', phases.drivePoer.p95Ms)
    return { chrome: browser.version(), ...metrics, phases, readings }
  } finally {
    await browser.close()
  }
}

const html = await readFile(resolve(root, 'index.html'))
const report = {
  date: new Date().toISOString(),
  night: process.env.GARAGE_NIGHT === '1',
  indexSha256: createHash('sha256').update(html).digest('hex'),
  viewport,
  scenario: '?qa, fresh Chrome per DPR, real rAF intervals, warm road, all renderer passes',
  longFrameThresholdsMs: [1000 / 30, 50],
  runs: [],
}
server.listen(15422, '127.0.0.1')
try {
  await once(server, 'listening')
  for (const dpr of [1, 2]) report.runs.push(await run(dpr))
  const json =
    JSON.stringify(
      report,
      (_, value) => (typeof value === 'number' ? Number(value.toFixed(3)) : value),
      2,
    ) + '\n'
  if (output) await writeFile(output, json)
  else process.stdout.write(json)
} finally {
  server.close()
}
