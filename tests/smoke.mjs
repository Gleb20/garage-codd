import { hash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { preview } from 'vite'
import { chromium } from 'playwright'
import assert from 'node:assert/strict'

// Preview the real production artifact under the project prefix, with one transient GLB failure.
const server = await preview({
  base: '/garage-codd/',
  preview: { host: '127.0.0.1', port: Number(process.env.GARAGE_QA_PORT || 0), strictPort: true },
})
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
  let attempts = 0,
    trucks = 0
  const required = new Set(['sky.hdr', 'asphalt_arm.jpg', 'asphalt_nor_gl.jpg', 'asphalt_diff.jpg'])
  const fleetRequests = []
  const models = []
  page.on('request', (req) => {
    const path = new URL(req.url()).pathname
    if (path.endsWith('.glb')) models.push(new URL(req.url()))
    required.delete(path.split('/').pop())
    if (/\/(fleet\/.*\.glb|assets\/wake-.*\.webp)$/.test(path)) fleetRequests.push(path)
  })
  // Throttle just the GLB, exposing an accidental Suspense waterfall.
  let blocked
  await page.route(/\/Poer\.glb(?:\?|$)/, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 750))
    blocked = [...required]
    await route.continue()
  })
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => {
    if (
      (m.type() === 'error' || /WebGL: INVALID|GL_INVALID_/.test(m.text())) &&
      !m.text().includes('503')
    )
      errors.push(m.text())
  })
  page.on('response', (r) => {
    if (
      r.status() >= 400 &&
      !(new URL(r.url()).pathname.endsWith('/moskvich.glb') && r.status() === 503)
    )
      errors.push(r.url())
  })
  await page.route(/\/moskvich\.glb(?:\?|$)/, (route) =>
    ++attempts === 1 ? route.fulfill({ status: 503, body: 'retry' }) : route.continue(),
  )
  // Keep the other GLB pending until the user-initiated retry has completed.
  const release = Promise.withResolvers()
  await page.route(/\/kamaz\.glb(?:\?|$)/, async (route) => {
    trucks++
    await release.promise
    await route.continue()
  })
  await page.goto(server.resolvedUrls.local[0] + '?start=poer&perf=1')
  const selected = (id) => 'main.ready[data-car="' + id + '"][data-mode="drive"]'
  // На CI SwiftShader программно отрисовывает все кадры заставки.
  // В остальном сценарии и на GPU оставляем прежний предел ожидания.
  try {
    await page.waitForSelector(selected('poer'), {
      timeout: process.platform === 'linux' ? 180000 : 110000,
    })
  } catch (error) {
    console.error(
      'Первый запуск',
      errors,
      await page.evaluate(() => ({
        mode: document.querySelector('main')?.dataset.mode,
        marks: performance
          .getEntriesByType('mark')
          .filter((m) => m.name.startsWith('garage:'))
          .map((m) => [m.name, Math.round(m.startTime)]),
        message: document.querySelector('[role=alert]')?.textContent,
      })),
    )
    throw error
  }
  const car = (id) => page.locator('button[data-car=' + id + ']')
  assert.deepEqual(blocked, [], 'Textures must start before the GLB finishes')
  assert.deepEqual([attempts, trucks], [0, 0], 'Only the initial model may load automatically')
  const catalog = () => page.locator('[data-id=catalog]').click()
  await catalog()
  assert.deepEqual(
    await page.locator('.fleet button').evaluateAll((buttons) => buttons.map((b) => b.dataset.car)),
    ['poer', 'moskvich', 'kamaz', 'bus', 'moto', 'velo', 'kater'],
  )
  await page
    .locator('.fleet img')
    .evaluateAll((imgs) => Promise.all(imgs.map((img) => img.decode())))
  assert.deepEqual(fleetRequests, [], 'Каталог не загружает другие модели и след')
  await car('moskvich').click()
  await page.getByRole('alert').filter({ hasText: 'Москвич' }).waitFor()
  await page.getByRole('button', { name: 'Повторить' }).waitFor()
  await catalog()
  const retry = page.locator('button[data-car=moskvich][data-retry=true]')
  await retry.waitFor()
  const pending = page.waitForRequest(/\/kamaz\.glb(?:\?|$)/)
  await car('kamaz').click()
  await pending
  await catalog()
  assert.ok(await car('kamaz').isDisabled())
  assert.equal(await car('kamaz').getAttribute('aria-busy'), 'true')
  assert.equal(await page.locator(selected('poer')).count(), 1)
  await car('poer').click()
  const loading = page.locator('.notice [role=status]')
  await loading.waitFor({ state: 'detached' })
  await catalog()
  await car('kamaz').click()
  await catalog()
  await page.keyboard.press('Escape')
  await loading.waitFor()
  await page.keyboard.press('Escape')
  await loading.waitFor({ state: 'detached' })
  await catalog()
  await car('kamaz').click()
  await catalog()
  await retry.press('Enter')
  await page.waitForSelector(selected('moskvich'))
  assert.deepEqual([attempts, trucks], [2, 1])
  const late = page.waitForResponse(/\/kamaz\.glb(?:\?|$)/)
  release.resolve()
  await (await late).finished()
  await page.waitForFunction(() => performance.getEntriesByName('garage:fetch-end').length === 2)
  assert.equal(
    await page.evaluate(() => performance.getEntriesByName('garage:parse-start').length),
    1,
    'После повтора разбирается только Москвич, поздний КамАЗ не нужен',
  )
  assert.equal(await page.locator(selected('moskvich')).count(), 1)
  await catalog()
  assert.equal(await car('moskvich').getAttribute('aria-pressed'), 'true')
  assert.equal(await page.locator('[data-retry=true]').count(), 0)
  // Старт, выбор в каталоге и повтор после 503 должны адресовать точные байты dist.
  assert.equal(models.length, 4)
  for (const { pathname, search } of models) {
    const bytes = readFileSync(pathname.replace(/^\/garage-codd\//, 'dist/'))
    assert.equal(search, '?v=' + hash('sha256', bytes).slice(0, 16), pathname)
  }
  assert.deepEqual(errors, [])
  console.log(
    'Verified project base, parallel assets, independent 503 recovery and vehicle exchange',
  )
} finally {
  await browser?.close()
  server.httpServer.close()
}
