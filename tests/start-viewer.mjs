import { settleLight } from './settle-light.mjs'
import { checkWheel } from './start-wheel.mjs'
import { chromium } from 'playwright'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { extname } from 'node:path'
import assert from 'node:assert/strict'
import { Vector3 } from 'three'
import { drivePoer } from '../src/vehicles/poer/maps.ts'
import { vehicleById } from '../src/vehicles/registry.ts'
import { frameView } from '../src/camera/views.ts'
import { roadEye } from '../src/camera/roadSight.ts'
import { roadState } from '../src/simulation/journey.ts'

const dir = process.env.GARAGE_QA_DIR || '.cache/qa/start'
mkdirSync(dir, { recursive: true })
const log = []
const desktop = { width: 1366, height: 820 }
const phone = { width: 390, height: 844 }
const ids = ['poer', 'moskvich', 'kamaz', 'bus']
// Настоящие ответы HTTP, включая разрывы между частями и кеш без перехвата Playwright.
const files = new Set(readdirSync('dist', { recursive: true }))
const mime = {
  '.js': 'text/javascript',
  '.html': 'text/html',
  '.css': 'text/css',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
}
let intercept, requests, responses
const server = createServer((req, res) => {
  const name =
    new URL(req.url, 'http://localhost').pathname.replace(/^\/garage-codd\//, '') || 'index.html'
  if (!files.has(name) || !extname(name)) return res.writeHead(404).end()
  requests.push(name)
  const data = readFileSync('dist/' + name)
  res.setHeader('Content-Type', mime[extname(name)] || 'application/octet-stream')
  res.setHeader('Cache-Control', name === 'index.html' ? 'no-store' : 'public, max-age=3600')
  if (!intercept?.(name, res, data)) res.end(data)
})
server.listen(0, '127.0.0.1')
await once(server, 'listening')
const url = 'http://127.0.0.1:' + server.address().port + '/garage-codd/'
const chrome = {
  channel: 'chrome',
  args: ['--enable-gpu', '--use-angle=metal'],
}
const browser = await chromium.launch(chrome)
const errors = []
let page, cacheProfile
const shot = (name) => page.screenshot({ path: dir + '/' + name + '.jpg', quality: 94 })
const phase = async () =>
  page.evaluate(() => [
    document.querySelector('#startup').dataset.phase,
    Number(document.querySelector('[role=progressbar]').ariaValueNow),
    !!document.querySelector('main.ready'),
  ])
const modelPath = (id) => (id === 'poer' ? drivePoer : vehicleById[id].model)
const glbs = () => requests.filter((key) => key.endsWith('.glb'))
async function fresh(mobile = false, reduced = false, diskCache = false) {
  if (cacheProfile) {
    await cacheProfile.close()
    cacheProfile = undefined
  } else await page?.close()
  intercept = undefined
  requests = []
  responses = []
  const layout = {
    viewport: mobile ? phone : desktop,
    deviceScaleFactor: mobile ? 2 : 1,
    isMobile: mobile,
    hasTouch: mobile,
    reducedMotion: reduced ? 'reduce' : 'no-preference',
  }
  // Инкогнито Chrome может повторно запросить 7,9 МБ Poer даже при max-age.
  // Для пары холодного и тёплого старта выделяем чистый временный профиль с дисковым кешем.
  if (diskCache) {
    cacheProfile = await chromium.launchPersistentContext('', {
      ...chrome,
      ...layout,
      args: [...chrome.args, '--disk-cache-size=268435456'],
    })
    page = cacheProfile.pages()[0]
  } else page = await browser.newPage(layout)
  if (reduced) page.on('worker', () => errors.push('Для статичного старта запущен рабочий поток'))
  page.setDefaultTimeout(24000)
  page.on('response', (r) => {
    if (r.url().startsWith(url))
      responses.push([r.url().slice(url.length).split('?')[0], r.status()])
  })
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => {
    if (/WebGL: INVALID|GL_INVALID_/.test(m.text())) errors.push(m.text())
  })
  await page.addInitScript(() => {
    window.updates = []
    let splash
    Object.defineProperty(window, 'garageStart', {
      get: () => splash,
      set(api) {
        splash = api
        const send = api.report
        api.report = (value, step) => {
          const main = document.querySelector('main')
          updates.push([value, step, main?.dataset.car, !!main?.inert])
          send(value, step)
        }
      },
    })
  })
}
async function ready(label, expected, options = {}) {
  await page.waitForSelector('main.ready')
  const result = await page.evaluate(() => {
    const s = document.querySelector('#startup')
    return {
      id: s.dataset.car,
      hidden: s.hidden,
      hud: document.querySelector('h1')?.textContent,
      current: document.querySelector('main').dataset.car,
      controls: !document.querySelector('main').inert,
      qa: !!window.inspectPoer,
      models: performance
        .getEntriesByType('resource')
        .filter((e) => new URL(e.name).pathname.endsWith('.glb'))
        .map((e) => [new URL(e.name).pathname.split('/garage-codd/')[1], e.transferSize]),
      marks: performance
        .getEntriesByType('mark')
        .filter((e) => e.name.startsWith('garage:'))
        .map((e) => [e.name.slice(7), Math.round(e.startTime)]),
      updates: window.updates,
      firstPaint: performance.getEntriesByName('first-contentful-paint')[0]?.startTime,
      bytes: performance
        .getEntriesByType('resource')
        .filter((e) => e.name.startsWith(location.origin))
        .reduce((sum, e) => sum + e.encodedBodySize, 0),
    }
  })
  const { id, marks, updates } = result
  console.log(label, id, marks.at(-1), glbs())
  assert.ok(ids.includes(id))
  if (expected) assert.equal(id, expected)
  assert.equal(result.current, id)
  assert.equal(result.hud, vehicleById[id].title)
  assert.equal(result.qa, !!options.qa)
  assert.ok(result.hidden && result.controls)
  assert.equal(page.workers().length, 0)
  assert.equal(await page.locator('#startup canvas, #startup svg').count(), 0)
  const key = modelPath(id)
  assert.deepEqual(
    glbs(),
    Array(options.warm ? 0 : options.retry || options.bitmap ? 2 : 1).fill(key),
  )
  // Chrome не всегда включает непрочитанное тело 503 в Resource Timing.
  // Все попытки считаем независимо на сервере и по статусам ответов в браузере.
  assert.deepEqual(
    responses.filter(([name]) => name.endsWith('.glb')),
    options.retry || options.bitmap
      ? [
          [key, options.bitmap ? 200 : 503],
          [key, 200],
        ]
      : [[key, 200]],
  )
  assert.deepEqual([...new Set(result.models.map(([name]) => name))], [key])
  if (options.warm) {
    assert.equal(result.models[0][1], 0)
    assert.deepEqual(requests, ['index.html'])
  } else assert.ok(result.models.at(-1)[1] > 0)
  assert.deepEqual(await phase(), ['interactive', 100, true])
  assert.deepEqual(
    marks.map(([name]) => name),
    [
      'entry',
      'resources',
      options.bake ? 'baking' : 'scene',
      'road',
      'mounted',
      'prepared',
      'frame',
      'interactive',
    ],
  )
  assert.ok(
    updates.every(
      ([percent, step, car, inert], i) =>
        car === id &&
        inert &&
        Number.isInteger(percent) &&
        (i === 0 || percent >= updates[i - 1][0]) &&
        (step === 'frame' ? percent === 100 : percent < 100),
    ),
  )
  assert.deepEqual(
    updates.slice(-6).map(([v, s]) => [v, s]),
    [
      [90, 'road'],
      [94, 'mounted'],
      [95, 'mounted'],
      [96, 'mounted'],
      [97, 'prepared'],
      [100, 'frame'],
    ],
  )
  log.push({ label, requests: [...requests], responses: [...responses], ...result })
  return id
}

async function fixed(id, mobile) {
  await fresh(mobile)
  await page.goto(url + '?qa&movie&start=' + id)
  const label = id + '-' + (mobile ? 390 : 1366)
  await ready(label, id, { qa: true })
  const info = await page.evaluate(() => {
    const { rig, sim, camera, vehicles, mirror } = inspectPoer
    const floor = rig.root.children.find(
      (n) => n.material?.map?.isCanvasTexture && n.geometry?.type === 'PlaneGeometry',
    )
    return {
      current: sim.current,
      all: Object.keys(vehicles),
      visible: rig.root.visible,
      mirror: mirror.bindings,
      eye: camera.position.toArray(),
      floor: [floor.geometry.parameters.width, floor.geometry.parameters.height],
    }
  })
  const { dimensions: d, views, reflections } = vehicleById[id]
  const pose = frameView(
    'drive',
    views,
    mobile ? phone : desktop,
    Math.max(d.length / 5.31, d.height / 2.26, 0.84),
    (d.height - 2.12) * 0.51,
  )
  const eye = new Vector3()
    .setFromSphericalCoords(pose.radius, Math.PI / 2 - pose.elevation, pose.azimuth)
    .add(pose.target)
  // Конечная точка отлёта учитывает обочину и опоры, как и первый кадр сопровождения.
  roadEye(eye, roadState(0, false), d.length, d.height)
  assert.ok(eye.distanceTo(new Vector3(...info.eye)) < 1e-5, JSON.stringify({ eye, info }))
  assert.deepEqual(
    [info.all, info.visible, info.current, info.mirror, info.floor],
    [[id], true, id, Number(!!reflections), [(4 * d.width) / 2.05, (8 * d.length) / 5.31]],
  )
  await shot(label)
  await page.locator('[data-id=night]').click()
  await settleLight(page, true)
  await shot(label + '-night')
}

async function retry(pattern, label, options = {}) {
  await fresh(true, true)
  let attempts = 0
  intercept = (name, res) => {
    if (!pattern.test(name) || ++attempts > 1) return
    res.setHeader('Cache-Control', 'no-store')
    res.writeHead(503).end('unavailable')
    return true
  }
  await page.goto(url)
  const button = page.getByRole('button', { name: 'Повторить' })
  await button.waitFor()
  const id = await page.locator('#startup').getAttribute('data-car')
  assert.equal(await page.locator('main.ready').count(), 0)
  assert.ok(await button.evaluate((b) => document.activeElement === b))
  assert.equal(await page.locator('#startup canvas, #startup svg').count(), 0)
  await shot(label)
  if (options.tap) await button.tap()
  else await page.keyboard.press('Enter')
  await ready(label, id, { retry: options.model })
  assert.equal(attempts, 2)
  assert.deepEqual(
    responses.filter(([name]) => pattern.test(name)).map(([, status]) => status),
    [503, 200],
  )
}

// GLTFLoader может вернуть сцену без одной карты даже при HTTP 200.
async function brokenBitmap(index) {
  await fresh()
  await page.addInitScript((index) => {
    const decode = window.createImageBitmap
    const make = URL.createObjectURL,
      revoke = URL.revokeObjectURL
    const live = new Map(),
      bitmaps = []
    let calls = 0
    URL.createObjectURL = (blob) => {
      const url = make(blob)
      live.set(url, blob.size)
      return url
    }
    URL.revokeObjectURL = (url) => {
      live.delete(url)
      revoke(url)
    }
    window.createImageBitmap = async (...args) => {
      if (++calls === index) throw Error('Ошибка декодирования карты MAN')
      const image = await decode(...args)
      bitmaps.push(image)
      return image
    }
    window.auditImages = () => ({
      calls,
      urls: [...live.values()],
      closed: bitmaps.filter((b) => !b.width).length,
      open: bitmaps.filter((b) => b.width).length,
    })
  }, index)
  await page.goto(url + '?start=bus')
  await page.waitForSelector('#startup[data-phase=error],main.ready')
  await page.waitForTimeout(300)
  const audit = await page.evaluate(() => window.auditImages())
  console.log('MAN', index, await phase(), audit)
  assert.deepEqual(audit, { calls: 9, urls: [], closed: 8, open: 0 })
  assert.equal((await phase())[0], 'error')
  assert.ok(
    await page.evaluate(
      () => updates.every(([v]) => v < 84) && document.querySelector('main').inert,
    ),
  )
  const before = [...requests].sort()
  await page.getByRole('button', { name: 'Повторить' }).click()
  await ready('bitmap-' + index, 'bus', { bitmap: true })
  assert.deepEqual([...requests].sort(), [...before, 'fleet/bus.glb'].sort())
  assert.deepEqual(await page.evaluate(() => window.auditImages()), {
    calls: 18,
    urls: [],
    closed: 8,
    open: 9,
  })
}

async function slow(known, id = 'bus') {
  await fresh(!known)
  const key = modelPath(id)
  // Размеры HDR, теней и GLB зависят от сборки. Остальные семь карт
  // уже декодированы, у модели без Content-Length пока зачтено 0 байт.
  const maps = [...files].filter((file) =>
    /^(route\/|assets\/(road-shadows|reflection|ripples)-)/.test(file),
  )
  const bytes = maps.reduce((sum, file) => sum + statSync('dist/' + file).size, 0)
  const size = statSync('dist/' + key).size
  const expected = (fraction) =>
    Math.floor(
      4 +
        (66 * (bytes + (known ? Math.floor(size * fraction) : 0))) / (bytes + size) +
        (14 * maps.length) / (1 + maps.length),
    )
  let send, finish
  intercept = (name, res, data) => {
    if (name !== key) return
    if (known) res.setHeader('Content-Length', data.length)
    res.write(data.subarray(0, data.length / 4))
    send = () => res.write(data.subarray(data.length / 4, data.length / 2))
    finish = () => res.end(data.subarray(data.length / 2))
    return true
  }
  await page.goto(url + '?start=' + id, { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(
    (value) => Number(document.querySelector('[role=progressbar]').ariaValueNow) >= value,
    expected(0.25),
  )
  await page.waitForTimeout(500)
  const before = await phase()
  assert.equal(before[1], expected(0.25))
  assert.equal(before[0], 'resources')
  assert.equal(before[2], false)
  assert.ok(requests.some((n) => n.includes('road-shadows')))
  assert.ok(requests.includes('route/sky.hdr'))
  await shot(id === 'poer' ? 'drive-progress' : known ? 'progress' : 'unknown')
  send()
  await page.waitForTimeout(450)
  const after = await phase()
  assert.equal(after[2], false)
  assert.equal(after[1], expected(0.5))
  if (known) assert.ok(after[1] > before[1])
  else assert.deepEqual(before, after)
  await page.waitForTimeout(300)
  assert.deepEqual(after, await phase())
  finish()
  console.log('Части GLB', known, before, after)
  await ready(id === 'poer' ? 'drive-size' : known ? 'known' : 'unknown', id)
}

async function checkpoints() {
  await fresh()
  let release
  intercept = (name, res, data) => {
    if (!name.endsWith('.js')) return
    release = () => res.end(data)
    return true
  }
  await page.addInitScript(() => {
    const decode = HTMLImageElement.prototype.decode
    const gate = new Promise((resolve) => (window.releaseDecode = resolve))
    HTMLImageElement.prototype.decode = async function () {
      await decode.call(this)
      window.decoding = true
      await gate
    }
    let api
    Object.defineProperty(window, 'inspectPoer', {
      configurable: true,
      get: () => api,
      set(value) {
        api = value
        const { gl, scene, camera } = api
        const render = gl.render
        gl.render = function (world, view, ...rest) {
          if (!window.allowFrame && scene === world && view === camera && !gl.getRenderTarget()) {
            window.blocked = true
            return
          }
          if (view !== camera) window.reflected = true
          return render.call(this, world, view, ...rest)
        }
      },
    })
    const raf = window.requestAnimationFrame.bind(window)
    window.requestAnimationFrame = (fn) => {
      if (!window.releaseHandoff && document.querySelector('#startup')?.dataset.phase === 'frame') {
        window.releaseHandoff = () => raf(fn)
        return 0
      }
      return raf(fn)
    }
  })
  await page.goto(url + '?qa', { waitUntil: 'commit' })
  await page.locator('[role=progressbar]').waitFor()
  await page.waitForTimeout(350)
  assert.deepEqual(await phase(), ['entry', 0, false])
  assert.equal(await page.locator('main').count(), 0)
  await shot('entry')
  release()
  await page.waitForFunction(() => window.decoding)
  await page.waitForTimeout(600)
  const waiting = await phase()
  assert.ok(waiting[1] >= 70 && waiting[1] < 84)
  await page.waitForTimeout(300)
  assert.deepEqual(waiting, await phase())
  await page.evaluate(() => window.releaseDecode())
  await page.waitForFunction(() => window.blocked && window.reflected)
  assert.deepEqual(await phase(), ['prepared', 97, false])
  await page.keyboard.press('Tab')
  await page.mouse.click(100, 90)
  assert.equal(await page.locator('dialog[open]').count(), 0)
  await page.evaluate(() => (window.allowFrame = true))
  await page.waitForFunction(() => window.releaseHandoff)
  assert.deepEqual(await phase(), ['frame', 100, false])
  assert.ok(await page.locator('main').evaluate((el) => el.inert))
  await shot('frame')
  await page.evaluate(() => window.releaseHandoff())
  await ready('gates', 'poer', { qa: true })
}

try {
  for (const id of ids) {
    for (const ext of ['js', 'glb']) {
      await fresh(ext === 'glb')
      let release
      intercept = (name, res, data) => {
        if (!name.endsWith('.' + ext)) return
        release = () => res.end(data)
        return true
      }
      await checkWheel(page, url, id, ext, shot, () => release())
      await ready('wheel-' + id + '-' + ext, id)
    }
  }
  for (const index of [1, 2, 3]) await brokenBitmap(index)
  for (let i = 0; i < 6; i++) {
    await fresh(i % 2 === 1, false, i === 0)
    await page.goto(url)
    const id = await ready('random-' + i)
    await page.locator('[data-id=catalog]').click()
    await page
      .locator('.fleet img')
      .evaluateAll((imgs) => Promise.all(imgs.map((img) => img.decode())))
    assert.deepEqual(glbs(), [modelPath(id)])
    if (i === 0) {
      requests = []
      responses = []
      await page.goto(url + '?start=' + id)
      await ready('warm', id, { warm: true })
    }
  }
  for (const id of ids) {
    await fresh()
    await page.goto(url + '?start=' + id)
    await ready('fixed-' + id, id)
    for (const mobile of [false, true]) await fixed(id, mobile)
  }
  await fresh(true, true)
  await page.goto(url + '?qa&prism')
  await ready('prism', 'poer', { qa: true })
  await page.locator('dialog.projects[open]').waitFor()
  await page.keyboard.press('Escape')
  await page.locator('dialog.projects').waitFor({ state: 'detached' })
  await checkpoints()
  await slow(true)
  await slow(false)
  await slow(true, 'poer')
  await fresh(false, true)
  let resume
  intercept = (name, res, data) => {
    if (!name.endsWith('sky.hdr')) return
    resume = () => res.end(data)
    return true
  }
  await page.goto(url + '?start=moskvich')
  await page.waitForFunction(
    () => Number(document.querySelector('[role=progressbar]').ariaValueNow) >= 60,
  )
  await page.waitForTimeout(500)
  const pending = await phase()
  assert.equal(pending[0], 'resources')
  assert.equal(pending[2], false)
  await page.waitForTimeout(400)
  assert.deepEqual(await phase(), pending)
  resume()
  await ready('late-sky', 'moskvich')
  for (const bake of ['rebake', '503', 'corrupt']) {
    await fresh()
    intercept = (name, res) => {
      if (!name.endsWith('.bin')) return
      res.writeHead(bake === '503' ? 503 : 200).end('bad')
      return true
    }
    await page.goto(url + '?start=kamaz' + (bake === 'rebake' ? '&rebake' : ''))
    await ready('shadows-' + bake, 'kamaz', { bake: true })
    assert.equal(
      requests.some((name) => name.endsWith('.bin')),
      bake !== 'rebake',
    )
  }
  await fresh(true)
  await page.addInitScript(() => {
    const context = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (name, ...args) {
      return name === 'webgl2' ? null : context.call(this, name, ...args)
    }
  })
  await page.goto(url)
  await page.getByText('WebGL 2 недоступен').waitFor()
  assert.equal(await page.locator('main.ready').count(), 0)
  assert.deepEqual(glbs(), [])
  await shot('webgl')
  await retry(/\.js$/, 'script')
  await retry(/\.css$/, 'style')
  await retry(/\.glb$/, 'model', { model: true })
  await retry(/sky\.hdr$/, 'sky', { tap: true })
  await retry(/asphalt_diff\.jpg$/, 'asphalt')
  await retry(/ripples-.*\.webp$/, 'water')
  assert.deepEqual(errors, [])
} finally {
  writeFileSync(dir + '/results.json', JSON.stringify({ log, errors }, null, 2))
  await cacheProfile?.close()
  await browser.close()
  server.close()
  server.closeAllConnections()
}
