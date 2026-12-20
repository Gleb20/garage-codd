import assert from 'node:assert/strict'

// Код измерителя работает в изолированном профиле до первого скрипта страницы.
function setup() {
  const now = () => performance.now()
  const data = (window.startProbe = { contexts: [], shaders: [], decoded: {}, buffers: [] })
  const proto = HTMLCanvasElement.prototype
  const get = proto.getContext
  const seen = new WeakSet()
  proto.getContext = function (...args) {
    const t = now(),
      gl = get.apply(this, args)
    if (args[0] === 'webgl2' && gl && !seen.has(gl)) {
      data.contexts.push({ at: t, ms: now() - t, stage: !!this.closest('.stage') })
      seen.add(gl)
    }
    return gl
  }
  // Наблюдаем вызовы в отдельном потоке, не переключая заставку на основной.
  function workerProbe() {
    const proto = OffscreenCanvas.prototype
    const get = proto.getContext
    proto.getContext = function (...args) {
      const start = performance.now(),
        gl = get.apply(this, args),
        end = performance.now()
      const draw = gl.drawArrays
      gl.drawArrays = function (...args) {
        const t = performance.now()
        draw.apply(this, args)
        console.debug(
          'wheelProbe ' +
            JSON.stringify({
              origin: performance.timeOrigin,
              at: start,
              ms: end - start,
              prepare: t - end,
              first: performance.now(),
            }),
        )
        gl.drawArrays = draw
      }
      return gl
    }
  }
  const blob = window.Blob
  window.Blob = class extends blob {
    constructor(parts, options) {
      if (options?.type === 'text/javascript' && String(parts[0]).includes('wheelWorker()'))
        parts = ['(' + workerProbe.toString() + ')();\n', ...parts]
      super(parts, options)
    }
  }
  const gl = WebGL2RenderingContext.prototype
  for (const key of [
    'compileShader',
    'linkProgram',
    'getProgramInfoLog',
    'getShaderInfoLog',
    'getProgramParameter',
    'getShaderParameter',
    'getUniformLocation',
    'getActiveUniform',
    'getActiveAttrib',
    'getAttribLocation',
  ]) {
    const original = gl[key]
    gl[key] = function (...args) {
      const t = now(),
        value = original.apply(this, args)
      data.shaders.push([key, t, now() - t])
      return value
    }
  }
  // progress.ts отмечает decoded.add(key) после разбора ресурса.
  const add = Set.prototype.add
  Set.prototype.add = function (key) {
    if (
      typeof key === 'string' &&
      (key === 'shadows' || /^[\w/.-]+\.(jpg|webp|hdr|glb)$/.test(key))
    )
      (data.decoded[key] ??= []).push(now())
    return add.call(this, key)
  }
  const read = Response.prototype.arrayBuffer
  Response.prototype.arrayBuffer = function () {
    const p = read.call(this)
    p.then(
      (b) => data.buffers.push([b.byteLength, now()]),
      () => {},
    )
    return p
  }
}

function collect() {
  const { contexts, shaders, buffers, decoded } = startProbe
  const marks = Object.fromEntries(
    performance
      .getEntriesByType('mark')
      .filter((e) => e.name.startsWith('garage:'))
      .map((e) => [e.name.slice(7), e.startTime]),
  )
  const canvas = document.querySelector('.stage canvas')
  const gl = canvas.getContext('webgl2')
  const debug = gl.getExtension('WEBGL_debug_renderer_info')
  const resources = [
    ...performance.getEntriesByType('navigation'),
    ...performance.getEntriesByType('resource'),
  ]
    .filter((e) => e.name.startsWith(location.origin))
    .map((e) => {
      const path = new URL(e.name).pathname
      const key = path.includes('/road-shadows-')
        ? 'shadows'
        : path.startsWith('/assets/')
          ? path.slice(8).replace(/-[\w-]+\.webp$/, '.webp')
          : path.slice(1)
      const end = decoded[key]?.filter((t) => t <= marks.scene).at(-1)
      const match = buffers.filter(([size, t]) => size === e.decodedBodySize && t <= end)
      const decodeMs = match.length === 1 ? end - match[0][1] : null
      return {
        path,
        start: e.startTime,
        end: e.responseEnd,
        transfer: e.transferSize,
        body: e.decodedBodySize,
        decodeMs,
      }
    })
  const shader = {}
  for (const [key, t, ms] of shaders) {
    if (t > marks.frame) break
    const item = (shader[key] ??= { n: 0, ms: 0, max: 0 })
    item.n++
    item.ms += ms
    item.max = Math.max(item.max, ms)
  }
  return {
    origin: performance.timeOrigin,
    marks,
    contexts,
    shader,
    resources,
    fcp: performance.getEntriesByName('first-contentful-paint')[0]?.startTime,
    gpu: debug && gl.getParameter(debug.UNMASKED_RENDERER_WEBGL),
    parallel: !!gl.getExtension('KHR_parallel_shader_compile'),
    timer: !!gl.getExtension('EXT_disjoint_timer_query_webgl2'),
    deviceDpr: devicePixelRatio,
    buffer: [gl.drawingBufferWidth, gl.drawingBufferHeight],
    pixelRatio: [
      gl.drawingBufferWidth / canvas.clientWidth,
      gl.drawingBufferHeight / canvas.clientHeight,
    ],
  }
}

export async function opening(page, url, responses, cdp) {
  let worker
  page.on('console', (m) => {
    if (m.text().startsWith('wheelProbe ')) worker = JSON.parse(m.text().slice(11))
  })
  let changed = 0
  const ids = new Map(),
    bytes = []
  cdp.on('Network.requestWillBeSent', (e) => {
    if (e.request.url.startsWith(url)) {
      ids.set(e.requestId, new URL(e.request.url).pathname)
      changed = Date.now()
    }
  })
  cdp.on('Network.loadingFinished', (e) => {
    if (ids.has(e.requestId)) {
      bytes.push([ids.get(e.requestId), e.encodedDataLength])
      ids.delete(e.requestId)
      changed = Date.now()
    }
  })
  await page.addInitScript(setup)
  const data = {}
  for (const cache of ['cold', 'warm']) {
    worker = null
    responses.length = bytes.length = 0
    await page.goto(url + '?start=poer')
    await page.waitForFunction(
      () => document.querySelector('main.ready') && !document.querySelector('main').inert,
    )
    // Даже если сеть простаивала до ready, ждём ещё 500 мс покоя после него.
    const ready = (changed = Date.now())
    while (ids.size || Date.now() - changed < 500) {
      assert(Date.now() - ready < 60000, 'Сеть не завершила загрузку')
      await new Promise((resolve) => setTimeout(resolve, 50))
    }
    const r = await page.evaluate(collect)
    assert.equal(ids.size, 0)
    r.observationMs = Date.now() - ready
    assert(worker, 'Нет измерения OffscreenCanvas')
    r.wheel = {
      context: worker.ms,
      prepare: worker.prepare,
      first: worker.origin - r.origin + worker.first,
    }
    r.http = responses.slice()
    r.cdp = bytes.slice()
    r.responseBytes = bytes.reduce((s, [, n]) => s + n, 0)
    r.bodyBytes = responses.reduce((s, e) => s + e.body, 0)
    if (cache === 'cold') {
      // Эталонные сборки до 24D используют исходный GLB.
      const models = responses.filter((e) => e.path.endsWith('.glb'))
      assert.equal(models.length, 1)
      assert.match(models[0].path, /^\/(drive\/)?Poer\.glb$/)
    }
    r.cacheMisses = cache === 'warm' ? r.http.filter((e) => e.path !== '/').map((e) => e.path) : []
    assert(
      r.marks.interactive > r.marks.frame && r.marks.frame >= r.marks.prepared && r.contexts.length,
    )
    data[cache] = r
    if (cache === 'cold') await page.goto('about:blank')
  }
  return data
}
