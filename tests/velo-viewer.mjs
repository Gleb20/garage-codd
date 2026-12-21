import { settleLight } from './settle-light.mjs'
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright'
import { fleet } from '../src/vehicles/registry.ts'
import { exchanges } from './velo-exchanges.mjs'

const url = process.env.GARAGE_URL || 'http://127.0.0.1:5189/'
const dir = process.env.GARAGE_QA_DIR || '.cache/16/integration'
mkdirSync(dir, { recursive: true })
const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--enable-gpu', '--use-angle=metal'],
})
const report = { browser: browser.version(), exchanges: [], frames: [], errors: [] }
const models = fleet.map((v) => v.id)

async function run(mobile) {
  const viewport = mobile ? { width: 390, height: 844 } : { width: 1366, height: 820 }
  const page = await browser.newPage({
    viewport,
    isMobile: mobile,
    hasTouch: mobile,
    deviceScaleFactor: mobile ? 2 : 1,
  })
  const fail = (error) => report.errors.push(String(error))
  page.on('pageerror', fail)
  page.on('console', (m) => {
    if (m.type() === 'error' || /WebGL: INVALID|GL_INVALID_/.test(m.text()))
      if (!(m.text().includes('503') && /\/velo\.glb(?:\?|$)/.test(m.location().url)))
        fail(m.text())
  })
  page.on('response', (r) => {
    if (
      r.status() >= 400 &&
      !(new URL(r.url()).pathname.endsWith('/velo.glb') && r.status() === 503)
    )
      fail(r.url())
  })
  const shot = async (label) => {
    const key = viewport.width + '-' + label
    await page.screenshot({ path: dir + '/' + key + '.jpg', quality: 94 })
    report.frames.push({
      key,
      ...(await page.evaluate(() => {
        const { camera, sim, roadScene } = inspectPoer
        const { x, s, speed } = sim.road
        return {
          id: sim.current,
          mode: sim.mode,
          x,
          s,
          speed,
          night: roadScene.night,
          eye: camera.position.toArray(),
        }
      })),
    })
  }
  const hit = async (selector) => {
    const el = page.locator(selector)
    if (mobile) await el.tap()
    else {
      await el.click()
      await page.mouse.move(5, 5)
    }
  }
  const button = (id) => '[data-id=' + id + ']'
  const catalog = () => hit(button('catalog'))
  const choose = async (id) => {
    await catalog()
    await hit('button[data-car=' + id + ']')
  }
  const mode = (phase, id = 'velo') =>
    page.locator(`main.ready[data-car=${id}][data-mode=${phase}]`).waitFor()
  const position = () => page.evaluate(() => inspectPoer.camera.position.toArray())
  const closed = () => page.waitForFunction(() => inspectPoer.rig.closed())
  const opened = () => page.waitForFunction(() => !inspectPoer.rig.closed())
  const tour = (on) => page.locator(`.tour[aria-pressed=${on}]`).waitFor({ timeout: 45000 })

  // Здесь настоящий загрузчик, но время симуляции задаёт тест.
  await page.goto(url + '?qa&movie')
  await mode('drive', 'poer')
  if (mobile) await hit(button('night'))
  await settleLight(page, mobile)
  const pairs = []
  report.exchanges.push({ viewport, pairs })
  await exchanges(page, models, pairs, shot)

  // Далее весь сценарий в реальном времени. Отказ на первом запросе,
  // удерживаем ответ на повтор до отмены и нового выбора той же карточки.
  let attempts = 0
  const release = Promise.withResolvers()
  await page.route(/\/velo\.glb(?:\?|$)/, async (route) => {
    if (++attempts === 1) return route.fulfill({ status: 503, body: 'retry' })
    await release.promise
    await route.continue()
  })
  if (mobile) await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(url + '?qa')
  await mode('drive', 'poer')
  await catalog()
  assert.equal(attempts, 0)
  assert.equal(await page.locator('.fleet button').count(), models.length)
  await hit('button[data-car=velo]')
  await page.getByRole('alert').waitFor()
  await shot('503')
  if (mobile) {
    await page.getByRole('button', { name: 'Скрыть ошибку' }).tap()
    await page.getByRole('alert').waitFor({ state: 'detached' })
    await catalog()
    await hit('button[data-car=velo][data-retry=true]')
  } else await page.getByRole('button', { name: 'Повторить' }).press('Enter')
  const loading = page.locator('.notice [role=status]')
  await loading.waitFor()
  await page.keyboard.press('Escape')
  await loading.waitFor({ state: 'detached' })
  await choose('velo')
  await loading.waitFor()
  await choose('poer')
  await loading.waitFor({ state: 'detached' })
  assert.ok(
    await page.evaluate(() => inspectPoer.vehicles.poer.root.visible && !inspectPoer.vehicles.velo),
  )
  await choose('velo')
  await loading.waitFor()
  if (mobile)
    await page.evaluate(() => {
      window.swaps = 0
      new MutationObserver((rows) => {
        for (const row of rows)
          if (row.oldValue === 'swap' || row.target.dataset.mode === 'swap') window.swaps++
      }).observe(document.querySelector('main'), {
        attributes: true,
        attributeOldValue: true,
        attributeFilter: ['data-mode'],
      })
    })
  release.resolve()
  if (!mobile) await mode('swap', 'poer')
  await mode('drive')
  await choose('velo')
  assert.equal(attempts, 2)
  if (mobile) assert.equal(await page.evaluate(() => window.swaps), 0)
  assert.equal(await page.locator('#speed').innerText(), '22')
  await shot('ride')
  const lamps = () =>
    page.evaluate(() =>
      ['FrontLamp', 'TailLamp'].map((name) => {
        let light = 0
        inspectPoer.rig.group.getObjectByName(name).traverseVisible((o) => {
          const m = o.material
          if (m?.emissive)
            light += m.emissiveIntensity * (m.emissive.r + m.emissive.g + m.emissive.b)
        })
        return light
      }),
    )
  const day = await lamps()
  await hit(button('night'))
  await settleLight(page, true)
  const night = await lamps()
  assert.ok(
    night.every((value, i) => value > day[i]),
    JSON.stringify({ day, night }),
  )
  await shot('night')
  await hit(button('night'))

  const points = await page.evaluate(() =>
    Object.entries(inspectPoer.rig.definition.points).map(([id, p]) => [
      id,
      p.label,
      p.description,
    ]),
  )
  const select = async (id) => {
    await hit(button('equipment'))
    const selector = 'nav ' + button(id)
    if (mobile) await hit(selector)
    else await page.locator(selector).press('Enter')
  }
  for (const id of ['case', 'kit', 'battery', 'driveUnit', 'controls', 'fork', 'bags', 'support'])
    assert.ok(
      points.some(([key]) => key === id),
      'Нет точки ' + id,
    )
  await select('case')
  await mode('enter')
  assert.equal(await page.locator('.hotspots,.equipment-card').count(), 0)
  await mode('park')
  await opened()
  assert.equal(await page.locator(button('trip')).innerText(), 'В путь')
  assert.equal(
    await page.evaluate(() => inspectPoer.rig.root.getObjectByName('Driver').visible),
    false,
  )
  await hit('.toggle-point')
  await closed()
  await hit('.toggle-point')
  await opened()
  await page.locator('.tools').waitFor()
  await hit('.tools')
  await page
    .locator('.equipment-card')
    .getByText(points.find(([id]) => id === 'kit')[1], { exact: true })
    .waitFor()
  await hit(button('options'))
  assert.equal(await page.locator('dialog [download], dialog a').count(), 0)
  assert.doesNotMatch(await page.locator('dialog').innerText(), /скача|GLB/i)
  await hit('dialog button:has-text("Общий вид")')
  await opened()
  await hit(button('options'))
  await hit('dialog button:has-text("Сбросить всё")')
  await closed()
  await page.locator('[data-hotspot]:visible').first().waitFor()
  await page.waitForTimeout(1400)
  await shot('home')
  const marker = page.locator('[data-hotspot]:visible').first()
  const picked = await marker.getAttribute('data-hotspot')
  await hit(`[data-hotspot=${picked}]`)
  await page.locator('.equipment-card').waitFor()
  assert.equal(
    await page.locator('#point-title').innerText(),
    points.find(([id]) => id === picked)[1],
  )
  await page.keyboard.press('Escape')
  await hit(button('options'))
  await hit('dialog button:has-text("Сбросить всё")')
  await closed()
  for (const [id, title, description] of points) {
    await select(id)
    await page.locator('.equipment-card').waitFor()
    assert.equal(await page.locator('#point-title').innerText(), title)
    assert.equal(await page.locator('#point-description').innerText(), description)
    assert.ok(description.length > 10)
    await page.waitForTimeout(id === 'kit' ? 2400 : 1400)
    await page.evaluate(() => {
      for (const el of document.querySelectorAll(
        'header button, footer button, .equipment-card,[data-hotspot]:not([hidden])',
      )) {
        const { top, left, bottom, right, width, height } = el.getBoundingClientRect()
        if (
          top < 0 ||
          left < 0 ||
          bottom > innerHeight ||
          right > innerWidth ||
          el.scrollWidth > el.clientWidth + 1 ||
          (el.matches('button') &&
            (width < 44 ||
              height < 44 ||
              !el.contains(document.elementFromPoint(left + width / 2, top + height / 2))))
        )
          throw Error('Недоступная кнопка или выход за край ' + el.outerHTML.slice(0, 100))
      }
    })
    await shot('point-' + id)
    await page.keyboard.press('Escape')
    assert.ok(
      await page.locator(button('equipment')).evaluate((el) => el === document.activeElement),
    )
  }

  await hit('.tour')
  await tour(true)
  await page.waitForTimeout(1100)
  const before = await position()
  if (mobile) {
    const client = await page.context().newCDPSession(page)
    for (const [type, span] of [
      ['touchStart', 32],
      ['touchMove', 68],
      ['touchEnd', 0],
    ])
      await client.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: span ? [-1, 1].map((sign, id) => ({ id, x: 195 + sign * span, y: 370 })) : [],
      })
    await client.detach()
  } else {
    await page.mouse.move(530, 380)
    await page.mouse.down()
    await page.mouse.move(670, 380, { steps: 4 })
    await page.mouse.up()
    await page.mouse.wheel(0, -100)
  }
  await tour(false)
  assert.notDeepEqual(await position(), before)
  if (!mobile) {
    await hit('.tour')
    await tour(true)
    await opened()
    await hit(button('night'))
    assert.equal(await page.locator('.tour').getAttribute('aria-pressed'), 'true')
    await shot('tour')
    await tour(false)
    await closed()
  }
  await select('case')
  await opened()
  await page.waitForTimeout(1200)
  await choose('moto')
  await mode('closing')
  await mode('park', 'moto')
  await choose('velo')
  await mode('park')
  await select('kit')
  await opened()
  await page.waitForTimeout(1200)
  await hit(button('trip'))
  await mode('closing')
  await mode('leave')
  await closed()
  await mode('drive')
  assert.ok(await page.evaluate(() => inspectPoer.rig.root.getObjectByName('Driver').visible))
  await shot('restart')
  console.log(viewport.width, 'проверены загрузка, свет, осмотр, показ и выезд')
  await page.close()
}
try {
  assert.ok(models.length >= 6 && models.includes('velo'))
  for (const mobile of [false, true]) await run(mobile)
  // Во время перелётов свет меняется. Для каждой пары и режима нужны
  // обе фазы освещения, независимо от порядка обхода моделей.
  const phases = new Map()
  for (const { pairs } of report.exchanges) {
    for (const { phase, from, id, night } of pairs) {
      const key = phase + '/' + from + '/' + id
      if (!phases.has(key)) phases.set(key, new Set())
      phases.get(key).add(night)
    }
  }
  assert.equal(phases.size, 2 * models.length * (models.length - 1))
  for (const [key, lights] of phases) assert.deepEqual(lights, new Set([true, false]), key)
  assert.deepEqual(report.errors, [])
} finally {
  writeFileSync(dir + '/checks.json', JSON.stringify(report, null, 2))
  await browser.close()
}
