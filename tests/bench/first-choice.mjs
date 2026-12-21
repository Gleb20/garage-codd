// По одному холодному выбору из каталога в каждом новом контексте Chrome.
// Проверяет поставку dist и метки ?perf=1. Скорость не является условием прохождения.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { chromium } from 'playwright'
import { serve } from './server.mjs'

const models = ['poer', 'moskvich', 'kamaz', 'bus', 'moto', 'velo', 'kater']
const glb = (id) => (id === 'poer' ? '/drive/Poer.glb' : '/fleet/' + id + '.glb')
const network = {
  offline: false,
  latency: 40,
  downloadThroughput: 12500000,
  uploadThroughput: 1250000,
}
const viewport = { width: 1366, height: 820 }
const root = resolve('dist')
mkdirSync('.cache', { recursive: true })
const out = mkdtempSync('.cache/first-choice-')
const responses = []
const server = serve(root, responses)
server.listen(Number(process.env.GARAGE_QA_PORT || 0), '127.0.0.1')
await once(server, 'listening')
const url = 'http://127.0.0.1:' + server.address().port + '/'
const requested = () => responses.filter((r) => r.path.endsWith('.glb')).map((r) => r.path)

async function measure(page, to) {
  const from = to === 'poer' ? 'kamaz' : 'poer'
  responses.length = 0
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('response', (r) => {
    if (r.status() >= 400) errors.push(r.url())
  })
  page.on('console', (m) => {
    if (m.type() === 'error' || /WebGL: INVALID|GL_INVALID_/.test(m.text())) errors.push(m.text())
  })
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Network.enable')
  await cdp.send('Network.emulateNetworkConditions', network)
  // Получаем штатный отчёт, не обращаясь к системному буферу обмена.
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        async writeText(text) {
          window.snapshot = JSON.parse(text)
        },
      },
    })
  })
  await page.goto(url + '?perf=1&start=' + from)
  const ready = (id) =>
    page
      .locator(
        'main.ready[data-car=' + id + '][data-mode=drive] [data-id=catalog][aria-disabled=false]',
      )
      .waitFor()
  await ready(from)
  await page.locator('[data-id=catalog]').click()
  const fleet = page.locator('.fleet button[data-car]')
  await fleet.first().waitFor()
  assert.deepEqual(
    await fleet.evaluateAll((items) => items.map((item) => item.dataset.car).sort()),
    [...models].sort(),
  )
  assert.deepEqual(requested(), [glb(from)])
  await page.locator('.fleet [data-car=' + to + ']').click()
  await ready(to)
  await page.locator('[data-id=options]').click()
  await page.locator('[data-id=perf]').click()
  await page.waitForFunction(() => window.snapshot)
  const report = await page.evaluate(() => window.snapshot)
  const [action] = report.actions
  assert.deepEqual(errors, [])
  assert.deepEqual(requested(), [glb(from), glb(to)])
  assert.deepEqual(report.pauses, [])
  assert.deepEqual(report.buffer, [viewport.width, viewport.height])
  assert.deepEqual(
    report.actions.map((a) => [a.kind, a.from, a.to, a.status]),
    [['swap', from, to, 'done']],
  )
  assert.ok(
    action.responseMs !== null && action.sceneMs !== null && action.doneMs >= action.sceneMs,
  )
  const times = {}
  for (const phase of ['fetch', 'parse', 'mount', 'compile', 'upload', 'release']) {
    const marks = report.marks.filter((m) => m.name.startsWith('garage:' + phase + '-'))
    assert.deepEqual(
      marks.map((m) => m.name),
      ['garage:' + phase + '-start', 'garage:' + phase + '-end'],
    )
    times[phase] = Math.round(10 * (marks[1].startTime - marks[0].startTime)) / 10
    assert.ok(times[phase] >= 0)
  }
  const bytes = readFileSync(root + glb(to))
  assert.equal(responses.find((r) => r.path === glb(to)).body, bytes.length)
  return {
    network,
    browser: page.context().browser().version(),
    bytes: bytes.length,
    sha256: createHash('sha256').update(bytes).digest('hex'),
    times,
    responses,
    report,
  }
}

let browser
try {
  console.log(out)
  browser = await chromium.launch({
    channel: 'chrome',
    args: ['--enable-gpu', '--use-angle=metal'],
  })
  for (const id of models) {
    const page = await browser.newPage({ viewport, deviceScaleFactor: 1 })
    try {
      const data = await measure(page, id)
      writeFileSync(out + '/' + id + '.json', JSON.stringify(data, null, 2))
      const [a] = data.report.actions
      console.log(a.from, '→', id, data.bytes, data.times, a.sceneMs, a.doneMs, a.raf.maxMs)
    } finally {
      await page.close()
    }
  }
} finally {
  server.close()
  await browser?.close()
}
