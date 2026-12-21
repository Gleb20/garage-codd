import { settleLight } from './settle-light.mjs'
import { chromium } from 'playwright'
import { writeFileSync, mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
const url = process.env.GARAGE_URL || 'http://127.0.0.1:5189/'
const night = process.env.GARAGE_NIGHT === '1'
const remote = new URL(url).protocol === 'https:'
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--enable-gpu', '--use-angle=metal'],
})
const page = await browser.newPage({ viewport: { width: 1366, height: 820 } })
const dir = process.env.GARAGE_QA_DIR
  ? process.env.GARAGE_QA_DIR + '/'
  : fileURLToPath(new URL('../.cache/qa/', import.meta.url))
const errors = [],
  checks = { night, browser: browser.version(), viewport: page.viewportSize(), events: [], errors }
mkdirSync(dir, { recursive: true })
page.on('pageerror', (e) => errors.push(e.message))
page.on('console', (m) => {
  if (m.type() === 'error' || /WebGL: INVALID|GL_INVALID_/.test(m.text()))
    errors.push(m.text().slice(0, 600))
})
page.on('response', (r) => {
  if (r.status() >= 400) errors.push(r.status() + ' ' + r.url())
})
const wait = async (n) => page.waitForTimeout(n)
const shot = async (n) => {
  await page.screenshot({ path: dir + n + '.jpg', quality: 92 })
  const mode = await page.locator('main').getAttribute('data-mode')
  console.log(n, mode)
  checks.events.push([n, mode])
}
const list = () => page.locator('[data-id=equipment]').click()
const dismiss = () => page.keyboard.press('Escape')
async function hit(k) {
  if (k.startsWith('@')) await page.locator('[data-id=catalog]').click()
  else if (!['night', 'trip'].includes(k)) await list()
  await page
    .locator('button[data-' + (k[0] === '@' ? 'car' : 'id') + '="' + k.replace('@', '') + '"]')
    .click({ timeout: remote ? 75000 : 6000 })
  await page.mouse.move(6, 5)
}
const mode = (m, id) =>
  page
    .locator('main[data-mode=' + m + ']' + (id ? '[data-car=' + id + ']' : ''))
    .waitFor({ timeout: remote ? 90000 : 20000 })
const start = async (q = '?start=poer') => {
  await page.goto(url + q, { timeout: remote ? 90000 : 30000 })
  await page.waitForSelector('main.ready', { timeout: remote ? 180000 : 24000 })
}
const toggle = page.getByRole('button', { name: 'Ночной режим' })
async function checkNight(on) {
  assert.equal(await toggle.getAttribute('aria-pressed'), String(on))
  await settleLight(page, on)
  await page.waitForFunction((on) => {
    const { roadScene, vehicles } = inspectPoer
    return (
      roadScene.night === on &&
      Object.values(vehicles).every(({ group, root }) => {
        const driver = root.getObjectByName('Driver')
        const surface = driver.children.find((o) => o.material?.colorWrite)
        if (surface.material.uniforms.light.value < 1 !== on) return false
        const authored = group.getObjectByName('HeadlightsOn')
        if (authored && authored.visible !== on) return false
        const lamps = []
        root.traverse((m) => {
          if (m.name.startsWith('Running_')) lamps.push(m)
        })
        return (
          lamps.length === 4 &&
          lamps.every(
            (m) => m.visible === (m.name.startsWith('Running_front_') || !authored || !on),
          )
        )
      })
    )
  }, on)
}

// Обычный Canvas работает по demand. Диагностический ?qa рисует постоянно,
// поэтому проверяем засыпание в реальной сессии, считая вызовы WebGL.
async function sleepCheck() {
  await page.evaluate(() => {
    const gl = document.querySelector('canvas').getContext('webgl2')
    const draw = gl.drawElements
    window.draws = 0
    gl.drawElements = function (...args) {
      window.draws++
      draw.apply(this, args)
    }
  })
  await toggle.press('Enter')
  await page.waitForFunction(() => window.draws > 0)
  await page.locator('.stage canvas[aria-busy=true]').waitFor()
  await page.locator('.stage canvas[aria-busy=false]').waitFor()
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
  )
  const before = await page.evaluate(() => window.draws)
  await wait(500)
  const after = await page.evaluate(() => {
    delete document.querySelector('canvas').getContext('webgl2').drawElements
    return window.draws
  })
  assert.equal(after, before, 'Непрерывный рендер при неподвижной машине')
  return { before, after }
}

try {
  await start()
  assert.equal(await toggle.getAttribute('aria-pressed'), 'false')
  await list()
  assert.equal(await page.locator('nav button').count(), 9)
  await dismiss()
  if (night) {
    await toggle.press('Space')
    await page.locator('.stage canvas[aria-busy=false]').waitFor()
  }
  await wait(920)
  await shot('drive')
  await hit('cabin')
  await mode('enter')
  await wait(4350)
  await shot('enter')
  await mode('park')
  await wait(650)
  await shot('cabin')
  await page.mouse.move(237, 396)
  await page.mouse.down()
  await page.mouse.move(864, 414, { steps: 10 })
  await page.mouse.up()
  await wait(250)
  await shot('rearSeats')
  await hit('winch')
  await wait(1900)
  await shot('winch')
  checks.sleep = [await sleepCheck(), await sleepCheck()]
  assert.equal(await toggle.getAttribute('aria-pressed'), String(night))
  await hit('beacon')
  await hit('display')
  await wait(2240)
  await hit('cargo')
  await wait(4050)
  await shot('cargo')
  await hit('night')
  await list()
  for (const id of ['display', 'cargo', 'beacon'])
    assert.equal(await page.locator('[data-id=' + id + ']').getAttribute('aria-pressed'), 'true')
  await dismiss()
  await hit('night')
  await page.locator('.tools').click()
  await wait(1440)
  await shot('tray')
  await hit('@moskvich')
  await mode('closing')
  await mode('swap')
  await wait(1710)
  await shot('swap')
  await mode('park', 'moskvich')
  await wait(650)
  await shot('moskvich')
  assert.equal(await toggle.getAttribute('aria-pressed'), String(night))
  assert.equal(await page.locator('.tour').count(), 1)
  await list()
  assert.deepEqual(await page.locator('nav button').allTextContents(), [
    'Зарядный лючок',
    'Разъём зарядки',
    'Багажник',
    'Комплект помощи',
    'Сигнальная балка',
    'Камеры',
    'Салон',
  ])
  await dismiss()
  await hit('trip')
  await mode('drive')
  await hit('@kamaz')
  await mode('swap')
  await mode('drive', 'kamaz')
  await wait(670)
  await shot('kamaz')
  await hit('@poer')
  await mode('swap')
  await mode('drive', 'poer')
  await page.setViewportSize({ width: 390, height: 844 })
  await wait(380)
  await shot('mobile')
  await hit('display')
  await mode('park')
  await wait(2100)
  await shot('mobileDisplay')
  await list()
  assert((await page.locator('[data-id=display]').getAttribute('aria-pressed')) === 'true')
  await dismiss()
  await page.setViewportSize({ width: 1366, height: 820 })
  await start('?qa')
  await wait(1300)
  checks.perf = await page.evaluate(async () => {
    const { gl } = inspectPoer
    const gpu = gl.getContext(),
      info = gpu.getExtension('WEBGL_debug_renderer_info')
    let previous = null,
      times = []
    for (let i = 0; i < 121; i++) {
      const now = await new Promise((r) => requestAnimationFrame(r))
      if (previous !== null) times.push(now - previous)
      previous = now
    }
    times.sort((a, b) => a - b)
    return {
      gpu: info && gpu.getParameter(info.UNMASKED_RENDERER_WEBGL),
      p50: times[60],
      p95: times[114],
      count: times.length,
      dpr: gl.getPixelRatio(),
      calls: gl.info.render.calls,
      triangles: gl.info.render.triangles,
    }
  })
  console.log(checks.perf)
  // Run the real timer program, including the approach and final close.
  if (night) await hit('night')
  await checkNight(night)
  await page.locator('.tour').click()
  await mode('park', 'poer')
  for (const id of ['winch', 'beacon', 'left', 'display', 'cargo', 'cones', 'right', 'meter']) {
    await list()
    await page.locator('button[data-id=' + id + '][aria-pressed=true]').waitFor({ timeout: 10000 })
    assert.equal(await page.locator('.hotspots,.equipment-card').count(), 0)
    await dismiss()
    if (id === 'winch') await hit('night')
    if (id === 'cargo' || id === 'meter') {
      await checkNight(id === 'cargo' ? !night : night)
      assert.equal(await page.locator('.tour').getAttribute('aria-pressed'), 'true')
      if (id === 'cargo') await hit('night')
    }
  }
  await page.locator('.tour[aria-pressed=false]').waitFor({ timeout: 15000 })
  assert.ok(await page.evaluate(() => inspectPoer.rig.closed()))
  await checkNight(night)
  checks.tour = true

  // Keep the real loader, renderer, controls and shader decorators. Step the
  // simulation explicitly so each series can be compared after its warm-up.
  await start('?qa&movie')
  if (night) await hit('night')
  await checkNight(night)
  checks.cycles = []
  for (const park of [false, true]) {
    if (park) await hit('trip')
    await page.evaluate((park) => {
      const { advance, sim } = inspectPoer
      const req = { id: 'poer', park, name: park ? 'home' : 'drive' }
      advance(0, req, {})
      const steps = park ? Math.ceil(sim.road.remaining) : 15
      for (let i = 0; i < steps; i++) advance(1, req, {})
    }, park)
    const phase = park ? 'park' : 'drive'
    await mode(phase, 'poer')
    const warm = new Map()
    // Днём на базе af71680 счётчики текстур стабилизируются с третьего цикла.
    // Сравниваем два полных цикла после прогрева, включая каждую машину.
    const cycles = night ? 3 : 4
    for (let cycle = 0; cycle < cycles; cycle++) {
      for (const id of [
        'moskvich',
        'kamaz',
        'poer',
        'kamaz',
        'moskvich',
        'poer',
        'bus',
        'kamaz',
        'bus',
        'moskvich',
        'bus',
        'poer',
        'moto',
        'bus',
        'moto',
        'kamaz',
        'moto',
        'moskvich',
        'moto',
        'poer',
      ]) {
        await hit('@' + id)
        await page.waitForFunction((id) => !!inspectPoer.vehicles[id], id, {
          timeout: remote ? 90000 : 20000,
        })
        await checkNight(night)
        if (cycle === 0 && id === 'moskvich' && checks.cycles.at(-1)?.id !== 'kamaz') {
          await page.evaluate((park) => {
            inspectPoer.advance(0.5, { id: 'moskvich', park, name: park ? 'home' : 'drive' }, {})
            const cars = Object.values(inspectPoer.vehicles)
            if (cars.length !== 2 || !cars.every((c) => c.root.visible))
              throw Error('Нет двух машин в кадре')
          }, park)
          await hit('night')
          await checkNight(!night)
          await hit('night')
          await checkNight(night)
        }
        const resources = await page.evaluate(
          async ({ park, id }) => {
            const { advance, vehicles, scene, camera, gl, sim, roadScene, mirror } = inspectPoer
            const req = { id, park, name: park ? 'home' : 'drive' }
            const old = vehicles[sim.current]
            if (!old.root.visible || vehicles[id].root.visible !== (sim.mode === 'swap'))
              throw Error('Incorrect staging')
            for (let n = 0; n < 10; n++) {
              advance(0.5, req, {})
              gl.render(scene, camera)
            }
            await new Promise(requestAnimationFrame)
            if (
              old.root.parent ||
              !vehicles[id].root.visible ||
              sim.current !== id ||
              Object.keys(vehicles).length !== 1
            )
              throw Error('Incorrect handover')
            const driver = vehicles[id].root.getObjectByName('Driver')
            if (old.root.getObjectByName('Driver') || driver.visible === park)
              throw Error('Водитель после обмена ' + id)
            return {
              ...gl.info.memory,
              programs: gl.info.programs.length,
              road: roadScene.bindings,
              mirror: mirror.bindings,
            }
          },
          { park, id },
        )
        await mode(phase, id)
        checks.cycles.push({ phase, cycle, id, ...resources })
        assert.equal(resources.road, 1)
        assert.equal(resources.mirror, Number(id === 'poer' || id === 'bus'))
        const pair = checks.cycles.at(-2)?.id + ' → ' + id
        if (cycle === cycles - 2) warm.set(pair, resources)
        if (cycle === cycles - 1)
          assert.deepEqual(resources, warm.get(pair), phase + ' ' + pair + ' resource growth')
      }
    }
  }
  console.log('Verified tour and', checks.cycles.length, 'exchanges')
  assert.equal(errors.length, 0, errors.join('\n'))
} finally {
  writeFileSync(dir + 'browser.json', JSON.stringify(checks, null, 2))
  await browser.close()
}
