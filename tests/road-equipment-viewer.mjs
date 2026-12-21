import { chromium } from 'playwright'
import assert from 'node:assert/strict'

// На установившемся дожде условия уже не меняются. Обе машины должны
// отрабатывать взмах и в этот момент, в том числе при обмене на стоянке.
const url = process.env.GARAGE_URL || 'http://127.0.0.1:5189/'
const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--enable-gpu', '--use-angle=metal'],
})
const errors = []
try {
  const page = await browser.newPage({ viewport: { width: 1366, height: 820 } })
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => {
    if (m.type() === 'error' || /WebGL: INVALID|GL_INVALID_/.test(m.text())) errors.push(m.text())
  })
  await page.goto(url + '?qa&movie&start=poer&rain=1')
  await page.locator('main.ready[data-car=poer]').waitFor()
  const by = (id) => page.locator('[data-id=' + id + ']')
  const advance = (id, park, dt) =>
    page.evaluate(
      ({ id, park, dt }) => {
        const req = { id, park, name: park ? 'home' : 'drive' }
        const steps = Math.ceil(dt / 0.1)
        for (let i = 0; i < steps; i++) inspectPoer.advance(dt / steps, req, {})
      },
      { id, park, dt },
    )
  const snapshot = () =>
    page.evaluate(() => {
      const { vehicles, environment } = inspectPoer
      if (environment.weather.rain !== 1) throw Error('Дождь не сохранился')
      return Object.values(vehicles)
        .filter((v) => v.root.visible)
        .map((v) => {
          const wipers = v.root.getObjectsByProperty('name', 'Wipers')
          if (wipers.length !== 1) throw Error('Число комплектов ' + wipers.length)
          return {
            id: v.definition.id,
            revision: wipers[0].geometry.attributes.position.version,
            fog: v.root.getObjectByName('Fog_front_left')?.visible ?? false,
          }
        })
    })
  let current = 'poer'
  for (const [id, park] of [
    ['moskvich', false],
    ['kamaz', false],
    ['bus', true],
    ['poer', true],
  ]) {
    if (id === 'bus') {
      await by('trip').click()
      await advance(current, true, 23)
      await page.locator('main[data-mode=park]').waitFor()
    }
    await by('catalog').click()
    await page.locator('button[data-car=' + id + ']').click()
    await page.waitForFunction((id) => !!inspectPoer.vehicles[id], id)
    await advance(id, park, 0.1)
    const start = await snapshot()
    assert.deepEqual(
      start.map((v) => v.id),
      [current, id],
    )
    assert.ok(start.every((v) => v.fog === (v.id !== 'moskvich')))
    await advance(id, park, 0.6)
    const mid = await snapshot()
    assert.ok(mid.every((v, i) => v.revision > start[i].revision))
    await advance(id, park, 4)
    await page
      .locator('main[data-car=' + id + '][data-mode=' + (park ? 'park' : 'drive') + ']')
      .waitFor()
    assert.deepEqual(
      (await snapshot()).map((v) => v.id),
      [id],
    )
    assert.equal(
      await page.evaluate(() => inspectPoer.scene.getObjectsByProperty('name', 'Wipers').length),
      1,
    )
    console.log(current, '→', id, park ? 'стоянка' : 'дорога', mid)
    current = id
  }
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await advance(current, true, 0.1)
  const rest = await snapshot()
  await advance(current, true, 2)
  assert.deepEqual(await snapshot(), rest)
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await advance(current, true, 0.4)
  assert.notDeepEqual(await snapshot(), rest)
  await page.evaluate(() =>
    Object.defineProperty(document, 'hidden', { value: true, configurable: true }),
  )
  const hidden = await snapshot()
  await advance(current, true, 1)
  assert.deepEqual(await snapshot(), hidden)
  await page.evaluate(() => {
    delete document.hidden
  })
  await by('options').click()
  await by('rain').click()
  await page.keyboard.press('Escape')
  await page.waitForFunction(() => !inspectPoer.environment.target.rain)
  await advance(current, true, 13)
  assert.equal(
    await page.evaluate(() => {
      const { rig, environment, sim } = inspectPoer
      const p = rig.root.getObjectByName('Wipers').geometry.attributes.position
      const version = p.version
      inspectPoer.advance(0.5, { id: sim.current, park: true, name: 'home' }, {})
      return !environment.moving && version === p.version && sim.mode === 'park'
    }),
    true,
  )
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
