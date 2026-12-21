import { settleLight } from './settle-light.mjs'
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright'
import { kater } from '../src/vehicles/kater/index.ts'

const url = process.env.GARAGE_URL || 'http://127.0.0.1:5189/'
const dir = process.env.GARAGE_QA_DIR || '.cache/20/checks/kater-viewer'
mkdirSync(dir, { recursive: true })
const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--enable-gpu', '--use-angle=metal'],
})
const errors = [],
  shots = []
async function run(mobile) {
  const width = mobile ? 390 : 1366
  const page = await browser.newPage({
    viewport: { width, height: mobile ? 844 : 820 },
    deviceScaleFactor: mobile ? 2 : 1,
    isMobile: mobile,
    hasTouch: mobile,
    reducedMotion: mobile ? 'reduce' : 'no-preference',
  })
  page.setDefaultTimeout(40000)
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => {
    if (
      (m.type() === 'error' || /GL_INVALID|WebGL: INVALID/.test(m.text())) &&
      !m.text().includes('503')
    )
      errors.push(m.text())
  })
  const shot = async (n) => {
    await page.screenshot({ path: dir + '/' + width + '-' + n + '.jpg', quality: 92 })
    shots.push([
      width,
      n,
      await page.evaluate(() => [
        inspectPoer.sim.current,
        inspectPoer.sim.mode,
        inspectPoer.sim.boat?.clock,
        inspectPoer.camera.position.toArray(),
      ]),
    ])
  }
  const hit = async (selector) => {
    const el = page.locator(selector)
    if (mobile) await el.tap()
    else {
      await el.click()
      await page.mouse.move(2, 2)
    }
  }
  const button = (id) => '[data-id=' + id + ']'
  const select = async (id) => {
    await hit(button('equipment'))
    const item = 'nav ' + button(id)
    if (mobile) await hit(item)
    else await page.locator(item).press('Enter')
  }
  const mode = (m, id = 'kater') =>
    page.locator('main.ready[data-car=' + id + '][data-mode=' + m + ']').waitFor()
  const choose = async (id) => {
    await hit(button('catalog'))
    await hit('button[data-car=' + id + ']')
  }
  let models = 0,
    maps = 0
  // Сначала отказываем карте. После успеха Chrome может взять её из памяти без запроса.
  // Во второй попытке удерживаем GLB до получения карты и проверяем движение Poer.
  const release = Promise.withResolvers()
  await page.route(/\/kater\.glb(?:\?|$)/, async (r) => {
    if (++models !== 2) return r.continue()
    await release.promise
    await r.fulfill({ status: 503, body: 'retry' })
  })
  await page.route('**/wake-*.webp', (r) =>
    ++maps === 1 ? r.fulfill({ status: 503, body: 'retry' }) : r.continue(),
  )
  await page.goto(url + '?qa')
  await mode('drive', 'poer')
  await hit(button('catalog'))
  assert.equal(await page.locator('.fleet button').count(), 7)
  assert.deepEqual([models, maps], [0, 0])
  await hit('button[data-car=kater]')
  for (const [i, name] of ['map', 'model'].entries()) {
    await page.getByRole('alert').waitFor()
    await shot('503-' + name)
    assert.deepEqual([models, maps], [i + 1, i + 1])
    assert.ok(
      await page.evaluate(
        () =>
          inspectPoer.rig.root.visible &&
          inspectPoer.sim.current === 'poer' &&
          !inspectPoer.roadScene.wake,
      ),
    )
    if (i === 0) {
      const wake = page.waitForResponse('**/wake-*.webp')
      await page.getByRole('button', { name: 'Повторить' }).press('Enter')
      await (await wake).finished()
      const position = await page.evaluate(() => inspectPoer.sim.road.s)
      await page.waitForFunction(
        (s) =>
          inspectPoer.sim.current === 'poer' &&
          inspectPoer.rig.root.visible &&
          inspectPoer.sim.road.s > s + 3,
        position,
      )
      release.resolve()
    } else await choose('kater')
  }
  await mode('drive')
  assert.equal(models, 3)
  assert.ok(maps === 2 || maps === 3)
  await page.waitForFunction(() => inspectPoer.roadScene.wake.mesh.visible)
  assert.ok(await page.evaluate(() => inspectPoer.rig.root.getObjectByName('Driver').visible))
  await shot('on-river')
  const power = () =>
    page.evaluate(() => {
      const result = {}
      inspectPoer.rig.group.traverseVisible(({ material: m }) => {
        if (m && ['Port', 'Starboard', 'White', 'Screen', 'Lens'].includes(m.name))
          result[m.name] = m.emissive.r + m.emissive.g + m.emissive.b
      })
      return result
    })
  const day = await power()
  await hit(button('night'))
  await settleLight(page, true)
  const night = await power()
  const running = ['Port', 'Starboard', 'White']
  for (const name of running) assert.ok(day[name] > 0 && night[name] > day[name], name)
  assert.ok(night.Screen > day.Screen && night.Lens === 0)
  await shot('night')
  await select('search')
  if (!mobile) await mode('enter')
  await mode('park')
  await page.waitForFunction(
    () => inspectPoer.rig.clips.Search.t === inspectPoer.rig.clips.Search.d,
  )
  const docked = await power()
  for (const name of running) assert.equal(docked[name], 0, name)
  assert.ok(docked.Screen === night.Screen && docked.Lens > 0)
  await hit(button('night'))
  await page.waitForFunction(() => !inspectPoer.roadScene.wake.mesh.visible)
  assert.ok(await page.evaluate(() => !inspectPoer.rig.root.getObjectByName('Driver').visible))
  await hit('.toggle-point')
  await page.waitForFunction(() => inspectPoer.rig.closed())
  await page.keyboard.press('Escape')
  await page.waitForTimeout(1400)
  await shot('pier')
  await hit('[data-hotspot]:not([hidden]) >> nth=0')
  await page.locator('.equipment-card').waitFor()
  await hit('.close-point')
  await hit(button('options'))
  await hit('dialog button:has-text("Сбросить всё")')
  for (const [id, p] of Object.entries(kater.points)) {
    await select(id)
    await page.locator('.equipment-card').waitFor()
    assert.equal(await page.locator('#point-title').innerText(), p.label)
    await page.waitForTimeout(mobile ? 230 : 1250)
    await page.evaluate(() => {
      for (const el of document.querySelectorAll(
        'header button,footer button,.equipment-card,[data-hotspot]:not([hidden])',
      )) {
        const { top, left, width, height, bottom, right } = el.getBoundingClientRect()
        if (
          left < 0 ||
          top < 0 ||
          bottom > innerHeight ||
          right > innerWidth ||
          el.scrollWidth > el.clientWidth + 1 ||
          (el.matches('button') &&
            (width < 44 ||
              height < 44 ||
              !el.contains(document.elementFromPoint(left + width / 2, top + height / 2))))
        )
          throw Error('Перекрытие ' + el.outerHTML.slice(0, 120))
      }
    })
    await shot(id)
    await page.keyboard.press('Escape')
    assert.ok(
      await page.locator(button('equipment')).evaluate((el) => el === document.activeElement),
    )
  }
  console.log(width, '503 GLB и следа, огни, девять точек и возврат фокуса')
  const tour = (on) => page.locator('.tour[aria-pressed=' + on + ']').waitFor()
  await hit('.tour')
  await tour(true)
  await hit('.tour')
  await tour(false)
  if (!mobile) {
    await hit('.tour')
    await tour(true)
    await page.waitForFunction(() => inspectPoer.rig.clips.Sweep.t > 0.3)
    await hit(button('night'))
    await page.waitForFunction(() => inspectPoer.rig.clips.Search.t > 0.9)
    await shot('tour')
    await tour(false)
    await page.waitForFunction(() => inspectPoer.rig.closed())
  }
  await select('wipers')
  await page.waitForFunction(() => inspectPoer.rig.clips.Sweep.t > 0.5)
  await hit(button('trip'))
  await mode('closing')
  await mode('drive')
  assert.ok(
    await page.evaluate(
      () => inspectPoer.rig.closed() && inspectPoer.rig.root.getObjectByName('Driver').visible,
    ),
  )
  await hit(button('trip'))
  await mode('park')
  await select('search')
  await page.waitForFunction(() => inspectPoer.rig.clips.Search.t > 0.85)
  await choose('poer')
  await mode('park', 'poer')
  assert.ok(
    await page.evaluate(() => !inspectPoer.roadScene.wake && inspectPoer.sim.road.station === 1188),
  )
  await choose('kater')
  await mode('park')
  const swapped = await power()
  for (const name of running) assert.equal(swapped[name], 0, name)
  await hit(button('trip'))
  await mode('drive')
  const leaving = await power()
  for (const name of running) assert.ok(leaving[name] > 0, name)
  await shot('again')
  console.log(width, 'показ, повторный отход, обмен с повёрнутым прожектором')
  await page.close()
}
// На прямом входе карта приходит из startup, при следующем выборе из loadFleet.
// Проверяем как освобождение GPU, так и отсутствие сильной ссылки от загрузчика.
async function direct() {
  const page = await browser.newPage({ reducedMotion: 'reduce' })
  page.on('pageerror', (e) => errors.push(String(e)))
  const session = await page.context().newCDPSession(page)
  const ready = (id) => page.locator('main.ready[data-car=' + id + '][data-mode=drive]').waitFor()
  let maps = 0
  await page.route('**/wake-*.webp', (route) => {
    maps++
    return route.continue()
  })
  await page.goto(url + '?start=kater&qa')
  await ready('kater')
  assert.equal(maps, 1, 'Единственная карта следа при прямом входе')
  for (const id of ['poer', 'kater', 'poer']) {
    if (id === 'poer') {
      await page.waitForFunction(() => inspectPoer.roadScene.wake.mesh.visible)
      await page.evaluate(() => {
        const { rig, roadScene } = inspectPoer
        if (rig.wakeMap !== roadScene.wake.mesh.material.uniforms.map.value)
          throw Error('Карта следа')
        window.wakeReleased = 0
        window.wakeRef = new WeakRef(rig.wakeMap)
        rig.wakeMap.addEventListener('dispose', () => window.wakeReleased++)
      })
    }
    await page.locator('[data-id=catalog]').click()
    await page.locator('button[data-car=' + id + ']').click()
    await ready(id)
    if (id === 'poer') {
      await page.evaluate(() => new Promise(requestAnimationFrame))
      await session.send('HeapProfiler.collectGarbage')
      assert.deepEqual(
        await page.evaluate(() => [
          window.wakeReleased,
          !!window.wakeRef.deref(),
          !!inspectPoer.roadScene.wake,
        ]),
        [1, false, false],
      )
    }
  }
  assert.equal(maps, 2, 'Одна дополнительная карта при выборе из каталога')
  console.log('Прямой старт и каталог · карта следа освобождена один раз при каждом обмене')
  await page.close()
}
try {
  await direct()
  await run(false)
  await run(true)
  assert.deepEqual(errors, [])
} finally {
  writeFileSync(
    dir + '/report.json',
    JSON.stringify({ browser: browser.version(), shots, errors }, null, 2),
  )
  await browser.close()
}
