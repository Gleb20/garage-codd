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
  await page.route('**/kater.glb', (r) =>
    ++models === 1 ? r.fulfill({ status: 503, body: 'retry' }) : r.continue(),
  )
  await page.route('**/wake-*.webp', (r) =>
    ++maps === 1 ? r.fulfill({ status: 503, body: 'retry' }) : r.continue(),
  )
  await page.goto(url + '?qa')
  await mode('drive', 'poer')
  await hit(button('catalog'))
  assert.equal(await page.locator('.fleet button').count(), 7)
  assert.deepEqual([models, maps], [0, 0])
  await hit('button[data-car=kater]')
  for (const [i, name] of ['model', 'map'].entries()) {
    await page.getByRole('alert').waitFor()
    await shot('503-' + name)
    assert.deepEqual([models, maps], [i + 1, i])
    assert.ok(
      await page.evaluate(
        () =>
          inspectPoer.rig.root.visible &&
          inspectPoer.sim.current === 'poer' &&
          !inspectPoer.roadScene.wake,
      ),
    )
    if (i === 0) await page.getByRole('button', { name: 'Повторить' }).press('Enter')
    else await choose('kater')
  }
  await mode('drive')
  assert.deepEqual([models, maps], [3, 2])
  await page.waitForFunction(() => inspectPoer.roadScene.wake.mesh.visible)
  assert.ok(await page.evaluate(() => inspectPoer.rig.root.getObjectByName('Driver').visible))
  await shot('on-river')
  await hit(button('night'))
  await settleLight(page, true)
  const lights = await page.evaluate(() => {
    const seen = []
    inspectPoer.rig.group.traverseVisible((o) => {
      if (o.material?.emissive.getHex() > 0) seen.push(o.material.name)
    })
    return seen
  })
  for (const name of ['Port', 'Starboard', 'White', 'Screen'])
    assert.ok(lights.includes(name), name)
  await shot('night')
  await hit(button('night'))
  await select('search')
  if (!mobile) await mode('enter')
  await mode('park')
  await page.waitForFunction(
    () => inspectPoer.rig.clips.Search.t === inspectPoer.rig.clips.Search.d,
  )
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
  await hit(button('trip'))
  await mode('drive')
  await shot('again')
  console.log(width, 'показ, повторный отход, обмен с повёрнутым прожектором')
  await page.close()
}
try {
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
