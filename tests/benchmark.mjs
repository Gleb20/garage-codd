// npm run benchmark -- dist ../after.json
// Each DPR starts a fresh Chrome profile. The built viewer runs unmodified on loopback.
import { chromium } from 'playwright'
import { createServer } from 'node:http'
import { readFile, writeFile } from 'node:fs/promises'
import { extname, resolve, sep } from 'node:path'
import { once } from 'node:events'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'

const root = resolve(process.argv[2] || 'dist')
const output = process.argv[3]
const portrait = process.env.GARAGE_PORTRAIT === '1'
const viewport = portrait ? { width: 390, height: 844 } : { width: 1366, height: 820 }
const mime = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.glb': 'model/gltf-binary',
  '.wasm': 'application/wasm',
}
const server = createServer(async (req, res) => {
  try {
    const path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname)
    const file = resolve(root, '.' + (path === '/' ? '/index.html' : path))
    if (!file.startsWith(root + sep)) throw Error()
    const bytes = await readFile(file)
    res.writeHead(200, {
      'Content-Type': mime[extname(file)] || 'application/octet-stream',
      'Content-Length': bytes.length,
    })
    res.end(bytes)
  } catch {
    res.writeHead(404).end()
  }
})

// Installed before application scripts, including before THREE uploads textures.
// Storage is a logical estimate, excluding driver alignment, renderbuffers and CPU copies.
function instrumentation() {
  const gl2 = WebGL2RenderingContext.prototype
  const bpp = new Map([
    [gl2.R8, 1],
    [gl2.RG8, 2],
    [gl2.RGB8, 3],
    [gl2.SRGB8, 3],
    [gl2.RGBA, 4],
    [gl2.RGBA8, 4],
    [gl2.SRGB8_ALPHA8, 4],
    [gl2.RGBA16F, 8],
    [gl2.RGBA32F, 16],
    [gl2.RG16F, 4],
    [gl2.DEPTH_COMPONENT16, 2],
    [gl2.DEPTH_COMPONENT24, 4],
    [gl2.DEPTH_COMPONENT32F, 4],
    [gl2.DEPTH24_STENCIL8, 4],
  ])
  const allocated = new WeakMap(),
    untracked = new Set()
  let bytes = 0,
    peakBytes = 0
  function account(gl, target, levels, format, width, height) {
    if (!bpp.has(format)) {
      untracked.add(format)
      return
    }
    const cube = target !== gl.TEXTURE_2D
    const handle = gl.getParameter(cube ? gl.TEXTURE_BINDING_CUBE_MAP : gl.TEXTURE_BINDING_2D)
    if (!handle) return
    let size = 0
    for (let i = 0; i < levels; i++) size += Math.max(1, width >> i) * Math.max(1, height >> i)
    size *= bpp.get(format) * (cube ? 6 : 1)
    bytes += size - (allocated.get(handle) || 0)
    allocated.set(handle, size)
    peakBytes = Math.max(peakBytes, bytes)
  }
  const { texStorage2D, texImage2D, deleteTexture } = gl2
  gl2.texStorage2D = function (...args) {
    texStorage2D.apply(this, args)
    account(this, ...args)
  }
  gl2.texImage2D = function (...args) {
    texImage2D.apply(this, args)
    const [target, level, format, w, h, image] = args
    if (!level)
      account(
        this,
        target,
        1,
        format,
        args.length === 6 ? image.width : w,
        args.length === 6 ? image.height : h,
      )
  }
  gl2.deleteTexture = function (handle) {
    bytes -= allocated.get(handle) || 0
    allocated.delete(handle)
    deleteTexture.call(this, handle)
  }
  const state = (window.bench = {
    memory: () => ({
      estimatedMiB: bytes / 2 ** 20,
      peakEstimatedMiB: peakBytes / 2 ** 20,
      untrackedFormats: [...untracked],
    }),
  })
  let api
  Object.defineProperty(window, 'inspectPoer', {
    configurable: true,
    get: () => api,
    set(value) {
      api = value
      if (!api) return
      const { gl, scene, camera } = api
      const render = gl.render
      gl.info.autoReset = false
      gl.render = function (world, view, ...rest) {
        const result = render.call(this, world, view, ...rest)
        if (world === scene && view === camera && !gl.getRenderTarget()) {
          state.modelSubmitMs = performance.now()
          gl.render = render
          // The next animation frame is a proxy for first display, not a GPU fence.
          const visible = () => {
            if (document.querySelector('main.ready')) state.modelFrameMs = performance.now()
            else requestAnimationFrame(visible)
          }
          requestAnimationFrame(visible)
        }
        return result
      }
    },
  })
}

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
      .some((e) => e.name.endsWith('.glb') && !e.name.endsWith('/Poer.glb'))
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
      .filter((e) => e.name.endsWith('.glb'))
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
