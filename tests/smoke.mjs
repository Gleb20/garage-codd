import { preview } from 'vite'
import { chromium } from 'playwright'
import assert from 'node:assert/strict'

// Preview the real production artifact under the project prefix, with one transient GLB failure.
const server = await preview({ base: '/garage-codd/', preview: { host: '127.0.0.1', port: 0 } })
let browser
try {
  browser = await chromium.launch({
    channel: 'chrome',
    args:
      process.platform === 'darwin'
        ? ['--enable-gpu', '--use-angle=metal']
        : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  })
  const page = await browser.newPage({ viewport: { width: 720, height: 455 } })
  page.setDefaultTimeout(110000)
  const errors = []
  let attempts = 0
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('503')) errors.push(m.text())
  })
  page.on('response', (r) => {
    if (r.status() >= 400 && !(r.url().endsWith('moskvich.glb') && r.status() === 503))
      errors.push(r.url())
  })
  await page.route('**/moskvich.glb', (route) =>
    ++attempts === 1 ? route.fulfill({ status: 503, body: 'retry' }) : route.continue(),
  )
  await page.goto(server.resolvedUrls.local[0])
  const selected = (id) => 'main.ready[data-car="' + id + '"][data-mode="drive"]'
  await page.waitForSelector(selected('poer'))
  await page.locator('button[data-car=moskvich][data-retry=true]').click()
  const button = page.locator('button[data-car=moskvich]:enabled:not([data-retry])')
  await button.waitFor()
  assert.equal(attempts, 2)
  assert.equal(await page.locator(selected('poer')).count(), 1)
  await button.click()
  await page.waitForSelector(selected('moskvich'))
  assert.deepEqual(errors, [])
  console.log('Verified project base, 503 recovery and vehicle exchange')
} finally {
  await browser?.close()
  server.httpServer.close()
}
