import assert from 'node:assert/strict'
import { hash } from 'node:crypto'
import { once } from 'node:events'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { resolve } from 'node:path'
import { chromium } from 'playwright'
import { serve } from './bench/server.mjs'

const [previous, car = 'kamaz'] = process.argv.slice(2)
assert.ok(previous, 'Укажите каталог dist предыдущей сборки')
assert.ok(['kamaz', 'bus', 'moskvich', 'poer', 'kater'].includes(car))
const model = car === 'poer' ? 'drive/Poer.glb' : 'fleet/' + car + '.glb'
function manifest(dir) {
  const files = new Map()
  let bytes = 0
  for (const name of readdirSync(dir, { recursive: true }).sort()) {
    const path = resolve(dir, name)
    if (!statSync(path).isFile()) continue
    const data = readFileSync(path)
    files.set(name.replaceAll('\\', '/'), hash('sha256', data))
    bytes += data.length
  }
  console.log(dir, files.size, 'файлов, байт', bytes)
  return files
}
const old = manifest(previous)
const current = manifest('dist')
assert.ok(old.has(model) && current.has(model))
assert.notEqual(old.get(model), current.get(model), 'Выберите модель, у которой изменился GLB')
for (const name of new Set([...old.keys(), ...current.keys()])) {
  if (old.get(name) !== current.get(name))
    console.log(name, old.get(name) ?? '—', current.get(name) ?? '—')
}

// Один профиль и порт. Перехват через page.route отключил бы HTTP-кеш.
const context = await chromium.launchPersistentContext('', {
  channel: 'chrome',
  args: [
    '--disk-cache-size=268435456',
    ...(process.platform === 'darwin'
      ? ['--enable-gpu', '--use-angle=metal']
      : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']),
  ],
  viewport: { width: 850, height: 490 },
  reducedMotion: 'reduce',
})
try {
  const page = context.pages()[0]
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const responses = []
  page.on('response', (r) => {
    if (r.url().startsWith('http:')) responses.push(r)
  })
  const port = Number(process.env.GARAGE_QA_PORT || 5343)
  for (const [i, dir] of [previous, 'dist', previous, 'dist'].entries()) {
    const expected = dir === previous ? old : current
    const network = []
    const server = serve(resolve(dir), network).listen(port, '127.0.0.1')
    await once(server, 'listening')
    try {
      responses.length = 0
      await page.goto(`http://127.0.0.1:${port}/?start=${car}&v=${i}`)
      await page.waitForSelector(`main.ready[data-car="${car}"][data-mode=drive]`)
      const paths = []
      for (const response of responses) {
        const name = new URL(response.url()).pathname.slice(1) || 'index.html'
        paths.push(name)
        assert.equal(response.status(), 200, name)
        assert.equal(hash('sha256', await response.body()), expected.get(name), name)
      }
      assert.ok(paths.some((name) => name.endsWith('.js')))
      assert.deepEqual(
        paths.filter((name) => name.endsWith('.glb')),
        [model],
      )
      assert.deepEqual(errors, [])
      console.log(
        i,
        dir,
        'получено байт',
        network.reduce((sum, r) => sum + r.body, 0),
        network.map((r) => r.path),
      )
      if (i >= 2) assert.ok(!network.some((r) => r.path.endsWith('.glb')), 'Повторная загрузка GLB')
    } finally {
      // Chrome может держать дополнительное соединение без HTTP-запроса.
      const closed = once(server, 'close')
      server.close()
      server.closeAllConnections()
      await closed
    }
  }
} finally {
  await context.close()
}
