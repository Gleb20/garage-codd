import { strict as assert } from 'node:assert'
import { mkdirSync, statSync } from 'node:fs'
import { preview } from 'vite'
import { chromium } from 'playwright'
import { details, drivePoer } from '../src/vehicles/poer/maps.ts'

const out = process.env.GARAGE_QA_DIR || '.cache/qa/poer-stream'
mkdirSync(out, { recursive: true })
const server = await preview({
  base: '/garage-codd/',
  configLoader: 'native',
  preview: { host: '127.0.0.1', port: 0 },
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
  const page = await browser.newPage({ viewport: { width: 1100, height: 720 } })
  const url = server.resolvedUrls.local[0]
  const requests = [],
    errors = []
  page.on('request', (r) => {
    const key = r.url().slice(url.length)
    if (r.url().startsWith(url) && /\.(glb|png)$/.test(key)) requests.push(key)
  })
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (/WebGL: INVALID|GL_INVALID_|closed ImageBitmap/.test(m.text())) errors.push(m.text())
  })
  const maps = Object.values(details)
  const sizes = (key) => maps.map((m) => m[key])
  const screenshot = (name) => page.screenshot({ path: out + '/' + name + '.png' })
  const start = async (q) => {
    requests.length = 0
    await page.goto(url + q)
    await page.waitForSelector('main.ready[data-car=poer]')
    assert.deepEqual(requests, [drivePoer])
    const bytes = await page.evaluate(
      () =>
        performance.getEntriesByType('resource').find((e) => e.name.endsWith('Poer.glb'))
          .decodedBodySize,
    )
    assert.equal(bytes, statSync('dist/' + drivePoer).size)
    await page.evaluate((names) => {
      const maps = new Map()
      inspectPoer.rig.group.traverse(({ material: m }) => {
        for (const t of [m?.map, m?.emissiveMap]) if (names.includes(t?.name)) maps.set(t.name, t)
      })
      window.maps = names.map((name) => maps.get(name))
      window.small = window.maps.map((map) => map.image)
      window.settings = () =>
        window.maps.map((m) => [
          m.uuid,
          m.flipY,
          m.colorSpace,
          m.anisotropy,
          m.wrapS,
          m.wrapT,
          m.minFilter,
          m.magFilter,
          m.matrix.toArray(),
        ])
    }, Object.keys(details))
    assert.deepEqual(
      await page.evaluate(() => window.maps.map((m) => m.image.width)),
      sizes('preview'),
    )
  }
  await start('?qa&start=poer')
  await screenshot('drive')
  const before = await page.evaluate(() => window.settings())
  const click = (id) => page.locator('button[data-id=' + id + ']').click()
  await click('equipment')
  await click('cabin')
  await page.waitForFunction(
    (sizes) => window.maps.every((m, i) => m.image.width === sizes[i]),
    sizes('size'),
  )
  const upgraded = await page.evaluate(() => ({
    mode: inspectPoer.sim.mode,
    settings: window.settings(),
    smallClosed: window.small.every((img) => img.width === 0),
    error: inspectPoer.gl.getContext().getError(),
  }))
  assert.deepEqual(upgraded.settings, before)
  assert.ok(upgraded.smallClosed)
  assert.equal(upgraded.error, 0)
  assert.equal(upgraded.mode, 'enter')
  assert.deepEqual([...requests].sort(), [drivePoer, ...maps.map((m) => m.path)].sort())
  console.log('Крупные карты загружены на съезде', requests)
  await page.waitForSelector('main[data-mode=park]')
  await page.waitForTimeout(600)
  await screenshot('cabin')
  await click('equipment')
  await click('display')
  await page.waitForTimeout(2100)
  await screenshot('display')
  assert.equal(requests.length, 4)
  await click('catalog')
  await page.locator('button[data-car=moskvich]').click()
  await page.waitForSelector('main[data-mode=park][data-car=moskvich]')
  assert.ok(await page.evaluate(() => window.maps.every((m) => m.image.width === 0)))
  console.log('После обмена освобождены все три ImageBitmap')
  // Удерживаем и запрос карт, и следующую модель. PNG должны уступить
  // полосу немедленно, а после отмены выбора загрузиться повторно.
  await start('?qa&start=poer&retry')
  await page.evaluate(() => {
    const original = window.fetch
    window.counts = { started: 0, aborted: 0 }
    window.fetch = (input, init) => {
      if (String(input).endsWith('.png') && window.counts.started < 3) {
        window.counts.started++
        return new Promise((_, reject) => {
          init.signal.addEventListener(
            'abort',
            () => {
              window.counts.aborted++
              reject(init.signal.reason)
            },
            { once: true },
          )
        })
      }
      return original(input, init)
    }
  })
  const held = Promise.withResolvers()
  await page.route('**/bus.glb', async (route) => {
    await held.promise
    await route.continue()
  })
  try {
    await click('trip')
    await page.waitForFunction(() => window.counts.started === 3)
    await click('catalog')
    await page.locator('button[data-car=bus]').click()
    await page.waitForFunction(() => window.counts.aborted === 3, undefined, { timeout: 5000 })
    await click('catalog')
    await page.locator('button[data-car=poer]').click()
    await page.waitForFunction(
      (sizes) => window.maps.every((m, i) => m.image.width === sizes[i]),
      sizes('size'),
    )
    console.log('До ответа MAN отменены три PNG, при возврате восстановлены')
  } finally {
    held.resolve()
  }
  assert.deepEqual(errors, [])
} finally {
  await browser?.close()
  await server.close()
}
