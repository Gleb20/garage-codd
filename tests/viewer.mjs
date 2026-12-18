import { chromium } from 'playwright'
import { writeFileSync, mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
const url = process.env.GARAGE_URL || 'http://127.0.0.1:5189/'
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
  checks = { browser: browser.version(), viewport: page.viewportSize(), events: [], errors }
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
async function hit(k) {
  await page
    .locator('button[data-' + (k[0] === '@' ? 'car' : 'id') + '="' + k.replace('@', '') + '"]')
    .click({ timeout: remote ? 75000 : 6000 })
  await page.mouse.move(6, 5)
}
const mode = (m, id) =>
  page
    .locator('main[data-mode=' + m + ']' + (id ? '[data-car=' + id + ']' : ''))
    .waitFor({ timeout: remote ? 90000 : 20000 })
const start = async (q = '') => {
  await page.goto(url + q, { timeout: remote ? 90000 : 30000 })
  await page.waitForSelector('main.ready', { timeout: remote ? 180000 : 24000 })
}
try {
  await start()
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
  await hit('display')
  await wait(2240)
  await hit('cargo')
  await wait(4050)
  await shot('cargo')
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
  assert.equal(await page.locator('.tour, nav [data-id]').count(), 0)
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
  assert((await page.locator('[data-id=display]').getAttribute('aria-pressed')) === 'true')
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
  await page.locator('.tour').click()
  await mode('park', 'poer')
  for (const id of ['steer', 'beacon', 'display', 'cargo', 'right']) {
    await page.locator('button[data-id=' + id + '][aria-pressed=true]').waitFor({ timeout: 10000 })
  }
  await page.locator('.tour[aria-pressed=false]').waitFor({ timeout: 15000 })
  assert.ok(await page.evaluate(() => inspectPoer.rig.closed()))
  checks.tour = true

  // Keep the real loader, renderer, controls and shader decorators. Step the
  // simulation explicitly so each series can be compared after its warm-up.
  await start('?qa&movie')
  checks.cycles = []
  for (const park of [false, true]) {
    if (park) await hit('trip')
    await page.evaluate((park) => {
      const { advance } = inspectPoer
      const req = { id: 'poer', park, name: park ? 'home' : 'drive' }
      advance(0, req, {})
      for (let i = 0; i < 15; i++) advance(1, req, {})
    }, park)
    const phase = park ? 'park' : 'drive'
    await mode(phase, 'poer')
    const warm = new Map()
    for (let cycle = 0; cycle < 3; cycle++) {
      for (const id of ['moskvich', 'kamaz', 'poer']) {
        await hit('@' + id)
        await page.waitForFunction((id) => !!inspectPoer.vehicles[id], id, {
          timeout: remote ? 90000 : 20000,
        })
        const resources = await page.evaluate(
          async ({ park, id }) => {
            const { advance, vehicles, scene, camera, gl, sim, roadScene, mirror } = inspectPoer
            const req = { id, park, name: park ? 'home' : 'drive' }
            const old = vehicles[sim.current]
            if (!old.root.visible || vehicles[id].root.visible) throw Error('Incorrect staging')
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
        assert.equal(resources.mirror, Number(id === 'poer'))
        if (cycle === 1) warm.set(id, resources)
        if (cycle === 2)
          assert.deepEqual(resources, warm.get(id), phase + ' ' + id + ' resource growth')
      }
    }
  }
  console.log('Verified tour and', checks.cycles.length, 'exchanges')
  assert.equal(errors.length, 0, errors.join('\n'))
} finally {
  writeFileSync(dir + 'browser.json', JSON.stringify(checks, null, 2))
  await browser.close()
}
