import { preview } from 'vite'
import { chromium } from 'playwright'
import { mkdirSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'

// Короткая функциональная проба dist. Chrome Metal, без доступа к буферу ОС.
const out = process.env.GARAGE_QA_DIR || '.cache/qa/perf'
mkdirSync(out, { recursive: true })
const server = await preview({
  configFile: false,
  base: '/garage-codd/',
  preview: { host: '127.0.0.1', port: Number(process.env.GARAGE_QA_PORT || 0), strictPort: true },
})
let browser
try {
  browser = await chromium.launch({
    channel: 'chrome',
    args: ['--enable-gpu', '--use-angle=metal'],
  })
  const page = await browser.newPage({
    viewport: { width: 320, height: 568 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 1,
    reducedMotion: 'reduce',
  })
  const errors = []
  page.on('pageerror', (e) => {
    errors.push(String(e))
    console.error(e)
  })
  page.on('console', m => {
    if (m.type() === 'error') console.error(m.text())
  })
  page.on('request', (r) => {
    if (/^https?:/.test(r.url()) && !r.url().startsWith(server.resolvedUrls.local[0]))
      errors.push(r.url())
  })
  page.setDefaultTimeout(60000)
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        async writeText(text) {
          if (window.deny) throw new Error('denied')
          window.reportText = text
        },
      },
    })
    const raf = window.requestAnimationFrame.bind(window)
    window.callbacks = 0
    window.requestAnimationFrame = (fn) =>
      raf((t) => {
        window.callbacks++
        fn(t)
      })
  })
  const by = (id) => page.locator('[data-id=' + id + ']')
  const open = async (query) => {
    await page.goto(server.resolvedUrls.local[0] + '?start=poer' + query)
    await page.locator('main.ready, #startup[data-phase=error]').waitFor()
    const phase = await page.locator('#startup').getAttribute('data-phase')
    assert.equal(phase, 'interactive', await page.locator('#startup').innerText())
    console.log('Гараж открыт', query || 'без флага')
    assert.equal(await page.evaluate(() => !!window.inspectPoer), false)
    await by('options').tap()
  }
  await open('')
  assert.equal(await by('perf').count(), 0)
  await page.screenshot({ path: out + '/normal.png' })
  await open('&perf=1')
  await page.screenshot({ path: out + '/perf.png' })
  await by('rain').tap()
  await page.locator('.options .dismiss').tap()
  await by('night').press('Enter')
  await by('trip').tap()
  await page.locator('main[data-mode=park]').waitFor()
  await page.waitForTimeout(600)
  const ticks = () => page.evaluate(() => window.callbacks)
  const before = await ticks()
  await page.waitForTimeout(400)
  assert.equal(await ticks(), before, 'Кадры на неподвижной стоянке')
  await by('equipment').tap()
  await page.locator('.equipment-list [data-id=display]').tap()
  await page.locator('.toggle-point').waitFor()
  await page.waitForTimeout(1800)
  await by('catalog').tap()
  await page.locator('.fleet [data-car=kamaz]').tap()
  await page.locator('main[data-car=kamaz][data-mode=park]').waitFor()
  await page.evaluate(() => {
    performance.mark('foreign')
  })
  await by('options').tap()
  await by('perf').tap()
  await page.getByText('Отчёт скопирован').waitFor()
  const report = await page.evaluate(() => JSON.parse(window.reportText))
  writeFileSync(out + '/report.json', JSON.stringify(report, null, 2))
  assert.equal(report.vehicle, 'kamaz')
  assert.deepEqual(report.viewport, [320, 568])
  assert.deepEqual(report.buffer, [320, 568])
  assert.equal(report.renderDpr, 1)
  assert.ok(report.raf.p95Ms > 0 && report.raf.maxMs >= report.raf.p95Ms)
  assert.ok(report.firstWarningMs > 0)
  assert.deepEqual(
    report.inspectionMaps.map((m) => m.path).sort(),
    ['drive/cab.png', 'drive/controls.png', 'drive/display.png'],
  )
  for (const map of report.inspectionMaps) {
    assert.equal(map.status, 'done')
    assert.ok(map.fetchMs >= 0 && map.decodeMs >= 0 && map.initTextureMs >= 0)
    assert.ok(map.initStartMs >= map.startMs && map.nextRafMs > 0)
    assert.ok(map.initToNextRafMs >= map.initTextureMs)
  }
  const display = report.actions.find((a) => a.kind === 'display')
  for (const count of [
    display.programsAtClick,
    display.programsBefore,
    display.programsAtWarning,
    display.programsAfter,
  ])
    assert.ok(Number.isInteger(count) && count > 0)
  assert.deepEqual(
    report.actions.map((a) => a.kind),
    ['rain', 'night', 'trip', 'display', 'swap'],
  )
  for (const a of report.actions) {
    assert.equal(a.status, 'done', a.kind)
    assert.ok(a.responseMs >= 0 && a.sceneMs >= a.responseMs && a.doneMs >= a.sceneMs, a.kind)
  }
  assert.ok(report.marks.every((m) => m.name.startsWith('garage:')))
  for (const name of [
    'entry',
    'frame',
    'interactive',
    ...['fetch', 'parse', 'mount', 'compile', 'upload', 'release'].flatMap(
      (stage) => [stage + '-start', stage + '-end'],
    ),
  ])
    assert.ok(
      report.marks.some((m) => m.name === 'garage:' + name),
      name,
    )
  assert.ok(!report.marks.some((m) => m.name === 'foreign'))
  await page.evaluate(() => {
    window.deny = true
  })
  await by('perf').press('Space')
  const manual = page.locator('.perf-manual textarea')
  await manual.waitFor()
  assert.equal(JSON.parse(await manual.inputValue()).vehicle, 'kamaz')
  await page.screenshot({ path: out + '/manual.png' })
  await page.keyboard.press('Escape')
  await page.locator('.options').waitFor({ state: 'detached' })
  assert.ok(await by('options').evaluate((el) => el === document.activeElement))
  assert.deepEqual(errors, [])
  console.log(browser.version(), '320 × 568, сон, табло, погода, смена, копирование и ручной выбор')
} finally {
  await browser?.close()
  server.httpServer.close()
}
