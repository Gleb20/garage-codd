import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { once } from 'node:events'
import assert from 'node:assert/strict'
import { serve } from './bench/server.mjs'

const dir = process.env.GARAGE_QA_DIR || '.cache/qa/direct'
mkdirSync(dir, { recursive: true })
const server = serve(resolve('dist')).listen(0, '127.0.0.1')
await once(server, 'listening')
const url = process.env.GARAGE_URL || 'http://127.0.0.1:' + server.address().port + '/'
const errors = []
let browser
try {
  browser = await chromium.launch({
    channel: 'chrome',
    args: ['--enable-gpu', '--use-angle=metal'],
  })
  for (const [id, width, dark] of [
    ['kater', 390, false],
    ['kater', 1366, true],
    ['kamaz', 390, true],
    ['kamaz', 1366, true],
  ]) {
    const mobile = width === 390
    const page = await browser.newPage({
      viewport: { width, height: mobile ? 844 : 820 },
      isMobile: mobile,
      hasTouch: mobile,
      deviceScaleFactor: mobile ? 2 : 1,
    })
    page.setDefaultTimeout(28000)
    const glbs = []
    page.on('request', (req) => {
      if (/\.glb($|\?)/.test(req.url())) glbs.push(new URL(req.url()).pathname.split('/').pop())
    })
    page.on('pageerror', (e) => errors.push(String(e)))
    page.on('console', (m) => {
      if (
        m.type() === 'error' ||
        /WebGL: INVALID|GL_INVALID_|Не удалось подготовить сцену/.test(m.text())
      )
        errors.push(m.text())
    })
    await page.goto(
      url + '?start=' + id + (dark ? '&rain=1&night=1' : '') + (mobile ? '&quality=adaptive' : ''),
    )
    await page.locator('main.ready[data-car=' + id + '][data-mode=drive]').waitFor()
    assert.deepEqual(glbs, [id + '.glb'])
    assert.equal(await page.locator('[data-id=night]').getAttribute('aria-pressed'), String(dark))
    const timing = await page.evaluate(async () => {
      const ms = []
      let last = await new Promise(requestAnimationFrame)
      for (let i = 0; i < 60; i++) {
        const now = await new Promise(requestAnimationFrame)
        ms.push(now - last)
        last = now
      }
      ms.sort((a, b) => a - b)
      return [ms[29], ms[56], ms[59]].map((m) => m.toFixed(1))
    })
    await page.screenshot({ path: dir + '/' + id + '-' + width + '.jpg', quality: 92 })
    await page.locator('[data-id=options]').click()
    const rain = page.locator('[data-id=rain]')
    assert.equal(await rain.getAttribute('aria-checked'), String(dark))
    await rain.click()
    assert.equal(await rain.getAttribute('aria-checked'), String(!dark))
    console.log(id, width, dark ? 'rain-night' : 'day', 'p50/p95/max ms', timing)
    await page.close()
  }
  assert.deepEqual(errors, [])
} finally {
  if (errors.length) console.error(errors)
  await browser?.close()
  server.close()
}
