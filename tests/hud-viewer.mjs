import { settleLight } from './settle-light.mjs'
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
import { fleet } from '../src/vehicles/registry.ts'

const url = process.env.GARAGE_URL || 'http://127.0.0.1:5189/'
const dir = process.env.GARAGE_QA_DIR || '.cache/qa/hud'
mkdirSync(dir, { recursive: true })
const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--enable-gpu', '--use-angle=metal'],
})
const errors = []
const fixture = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false } })
async function run(width, height, insets = {}) {
  const mobile = width < 700
  const page = await browser.newPage({
    viewport: { width, height },
    isMobile: mobile,
    hasTouch: mobile,
    deviceScaleFactor: mobile ? 2 : 1,
    reducedMotion: 'reduce',
  })
  page.setDefaultTimeout(16000)
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('response', (r) => {
    if (r.status() >= 400) errors.push(r.url())
  })
  const client = await page.context().newCDPSession(page)
  await client.send('Emulation.setSafeAreaInsetsOverride', { insets })
  const shot = async (label) => {
    await page.screenshot({ path: dir + '/' + width + '-' + label + '.jpg', quality: 94 })
    console.log(width, label)
  }
  const byId = (id) => page.locator('[data-id=' + id + ']')
  const hit = (locator) => (mobile ? locator.tap() : locator.click())
  const focus = async (locator) =>
    assert.ok(await locator.evaluate((el) => el === document.activeElement))
  const bounds = async () => {
    const bad = await page.evaluate(({ left = 0, right = 0, top = 0, bottom = 0 }) => {
      const issues = []
      const rect = (el) => el.getBoundingClientRect()
      const items = document.querySelectorAll('dialog[open]').length
        ? document.querySelectorAll('dialog button,dialog a')
        : document.querySelectorAll('.brand,header button,footer button,.equipment-card,.roadbar')
      for (const el of items) {
        const r = rect(el)
        if (
          r.left < left ||
          r.right > innerWidth - right ||
          r.top < top ||
          r.bottom > innerHeight - bottom ||
          el.scrollWidth > el.clientWidth + 1 ||
          (el.matches('button,a') && (r.height < 44 || r.width < 44))
        )
          issues.push([el.outerHTML.slice(0, 100), r.toJSON()])
      }
      if (
        rect(document.querySelector('.identity')).right >
        rect(document.querySelector('.actions')).left
      )
        issues.push('Шапка')
      return issues
    }, insets)
    assert.deepEqual(bad, [])
  }
  const grid = async (count) => {
    const cards = page.locator('.fleet button')
    assert.equal(await cards.count(), count)
    await page
      .locator('.fleet img')
      .evaluateAll((imgs) => Promise.all(imgs.map((el) => el.decode())))
    const cols = await cards.evaluateAll(
      (els) => new Set(els.map((el) => el.getBoundingClientRect().left)).size,
    )
    assert.equal(cols, mobile ? 2 : Math.min(count, 4))
    assert.equal(await page.locator('.fleet [aria-pressed=true]').count(), 1)
    assert.ok(await page.locator('.catalog').evaluate((el) => el.scrollWidth === el.clientWidth))
    if (count === fleet.length) {
      assert.deepEqual(
        await cards.locator('strong').allTextContents(),
        fleet.map((v) => v.title),
      )
      assert.deepEqual(
        await cards.locator('span').allTextContents(),
        fleet.map((v) => v.service),
      )
    }
    await shot('catalog-' + count)
  }
  const esc = () => page.keyboard.press('Escape')
  await page.goto(url + '?qa')
  await page.locator('main.ready').waitFor()
  await bounds()
  assert.equal(await page.locator('.mode').textContent(), 'МКАД · 80 км/ч')
  await shot('drive')
  const trigger = byId('catalog')
  if (mobile) await hit(trigger)
  else {
    await page.keyboard.press('Tab')
    await focus(trigger)
    await page.keyboard.press('Enter')
  }
  await grid(fleet.length)
  await bounds()
  await focus(page.locator('.fleet [data-car=poer]'))
  await esc()
  await focus(trigger)
  await hit(byId('options'))
  const options = page.getByRole('dialog', { name: 'Действия' })
  await focus(options.getByRole('button', { name: 'Общий вид' }))
  assert.equal(await options.getByText(/скачать/i).count(), 0)
  assert.equal(await options.locator('[download], a[href$=".glb" i]').count(), 0)
  await bounds()
  await shot('options')
  if (!mobile) {
    await page.getByText('На весь экран', { exact: true }).click()
    await page.waitForFunction(() => !!document.fullscreenElement)
    await focus(byId('options'))
    await hit(byId('options'))
    await page.getByText('Выйти из полного экрана').click()
    await page.waitForFunction(() => !document.fullscreenElement)
  } else {
    await page.touchscreen.tap(6, height - 50)
    await page.locator('dialog').waitFor({ state: 'detached' })
  }
  await focus(byId('options'))
  await hit(byId('night'))
  await settleLight(page, true)
  await shot('night')
  await hit(byId('night'))
  await hit(byId('trip'))
  await page.locator('main[data-mode=enter]').waitFor()
  await bounds()
  // До 15,8 с симуляции до остановки, плюс запас на отрисовку в браузере.
  await page.locator('main[data-mode=park]').waitFor({ timeout: 24000 })
  await page.locator('[data-hotspot=left]').waitFor()
  await bounds()
  await shot('park')
  const radius = () => page.evaluate(() => inspectPoer.camera.position.length())
  const before = await radius()
  if (mobile) {
    const touch = async (type, spread) =>
      client.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: spread
          ? [-1, 1].map((dir, id) => ({ x: width / 2 + dir * spread, y: height * 0.56, id }))
          : [],
      })
    await touch('touchStart', 34)
    for (const distance of [38, 46, 54]) await touch('touchMove', distance)
    await touch('touchEnd')
  } else {
    await page.mouse.move(width / 2, height / 2)
    await page.mouse.wheel(0, -120)
  }
  await page.waitForFunction(
    (r) => Math.abs(inspectPoer.camera.position.length() - r) > 0.1,
    before,
  )
  await hit(byId('equipment'))
  await bounds()
  await shot('equipment')
  await hit(byId('cargo'))
  await page.waitForFunction(() => inspectPoer.rig.clips.Tray.t === inspectPoer.rig.clips.Tray.d)
  await bounds()
  await shot('cargo')
  await hit(byId('equipment'))
  await esc()
  await focus(byId('equipment'))
  await page.locator('.equipment-card .tools').waitFor()
  await hit(trigger)
  await esc()
  await focus(trigger)
  await page.locator('.equipment-card .tools').waitFor()
  await hit(byId('trip'))
  await page.locator('main[data-mode=closing]').waitFor()
  await bounds()
  await page.locator('main[data-mode=leave]').waitFor()
  await page.locator('main[data-mode=drive]').waitFor()
  assert.equal(await page.locator('.equipment-card').count(), 0)
  const tour = page.locator('.tour')
  await hit(tour)
  await page.locator('.tour[aria-pressed=true]').waitFor()
  await hit(tour)
  await page.locator('.tour[aria-pressed=false]').waitFor()
  await page.route('**/thumbnails/fixture-*.webp', (route) => {
    const i = Number(
      route
        .request()
        .url()
        .match(/fixture-(\d+)/)[1],
    )
    return route.fulfill({
      path: 'public/thumbnails/' + fleet[i % fleet.length].id + '.webp',
      contentType: 'image/webp',
    })
  })
  await page.goto(fixture.resolvedUrls.local[0] + 'tests/catalog.html')
  await page.locator('.catalog').waitFor()
  await grid(fleet.length + 4)
  const last = page.locator('.fleet button').last()
  await hit(last)
  await focus(last)
  assert.equal(await last.getAttribute('aria-pressed'), 'true')
  assert.ok(await page.locator('.dismiss').evaluate((el) => el.getBoundingClientRect().top >= 0))
  await shot('last')
  await page.close()
}
try {
  await fixture.listen()
  console.log(browser.version())
  await run(1366, 820)
  await run(390, 844, { top: 47, bottom: 34 })
  await run(320, 568)
  assert.deepEqual(errors, [])
} finally {
  await fixture.close()
  await browser.close()
}
