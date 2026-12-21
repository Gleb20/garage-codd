import assert from 'node:assert/strict'
import { fleet } from '../src/vehicles/registry.ts'
import { chromium } from 'playwright'

const base = new URL(process.env.GARAGE_URL)
const resource = process.env.SEASON_RESOURCE ?? '**/assets/route-*.js'
const browser = await chromium.launch({
  channel: 'chrome',
  args:
    process.platform === 'darwin'
      ? ['--enable-gpu', '--use-angle=metal']
      : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
})
const errors = []
try {
  const page = await browser.newPage({ viewport: { width: 1366, height: 820 } })
  page.on('pageerror', (e) => errors.push(e.message))
  page.setDefaultTimeout(45000)
  const by = (id) => page.locator('button[data-id=' + id + ']')
  const ready = (season, mode) =>
    page.locator(`main.ready[data-car=poer][data-mode=${mode}][data-season=${season}]`).waitFor()
  const toggle = async () => {
    await by('options').click()
    await by('season').press('Enter')
  }
  const camera = () =>
    page.evaluate(() => {
      const { camera } = inspectPoer
      return [
        ...camera.position.toArray(),
        ...camera.quaternion.toArray(),
        ...camera.projectionMatrix.elements,
      ]
    })
  let requests = 0
  let release
  const held = new Promise((resolve) => {
    release = resolve
  })
  if (resource)
    await page.route(resource, async (route) => {
      const n = ++requests
      if (n === 1) await held
      if (n <= 2)
        await route.fulfill({ status: 503, body: 'QA 26B' }).catch((e) => {
          if (n !== 1) throw e // браузер мог прервать отменённый запрос
        })
      else await route.continue()
    })
  await page.goto(new URL('?qa&start=poer&rain=1&night=1', base).href)
  await ready('standard', 'drive')
  for (const id of ['display', 'cargo']) {
    await by('equipment').click()
    await by(id).click()
    await ready('standard', 'park')
  }
  await page.waitForFunction(() => inspectPoer.rig.clips.Tray.t === inspectPoer.rig.clips.Tray.d)
  const initial = await camera()
  await page.mouse.move(683, 380)
  await page.mouse.wheel(0, -120)
  await page.waitForFunction(
    (p) => inspectPoer.camera.position.toArray().some((x, i) => Math.abs(x - p[i]) > 0.01),
    initial,
  )
  await page.waitForTimeout(1000)
  const pose = await camera()
  const check = async (season) => {
    await ready(season, 'park')
    await by('catalog').press('Enter')
    const cards = page.locator('.fleet img')
    assert.equal(await cards.count(), fleet.length)
    const images = await cards.evaluateAll((items) =>
      Promise.all(
        items.map(async (img) => {
          await img.decode()
          return [
            img.naturalWidth,
            img.naturalHeight,
            new URL(img.src).pathname.endsWith('-winter.webp'),
          ]
        }),
      ),
    )
    for (const item of images) assert.deepEqual(item, [480, 288, season === 'newYear'])
    await page.keyboard.press('Escape')
    await page.locator('dialog.catalog').waitFor({ state: 'detached' })
    assert.ok(await by('catalog').evaluate((button) => button === document.activeElement))
    await by('options').click()
    assert.equal(await by('rain').getAttribute('aria-checked'), 'true')
    assert.match(await by('rain').innerText(), season === 'newYear' ? /снег/i : /дождь/i)
    await page.keyboard.press('Escape')
    await page.locator('dialog.options').waitFor({ state: 'hidden' })
    assert.equal(await by('night').getAttribute('aria-pressed'), 'true')
    assert.equal(await page.locator('#point-title').innerText(), 'Багажник')
    assert.equal(await page.locator('.toggle-point').innerText(), 'Закрыть')
    assert.ok(
      await page.evaluate(() => {
        const {
          rig: { clips },
          environment,
          gl,
        } = inspectPoer
        return (
          ['Display', 'Hatch', 'Tailgate', 'Tray'].every((k) => clips[k].t === clips[k].d) &&
          environment.light.phase === 1 &&
          environment.target.rain &&
          !gl.getContext().getError()
        )
      }),
    )
    assert.ok(
      (await camera()).every((x, i) => Math.abs(x - pose[i]) < 0.001),
      'Сбился ракурс',
    )
  }
  await check('standard')
  assert.equal(requests, 0, 'Зимняя загрузка до команды')
  if (resource) {
    const first = page.waitForRequest(resource)
    await toggle()
    await first
    try {
      await page.waitForTimeout(600)
      assert.equal(await page.locator('main').getAttribute('data-season'), 'standard')
      await page.keyboard.press('Escape')
      await by('options').click({ timeout: 3000, trial: true })
    } finally {
      release()
    }
    await check('standard')
    const failed = page.waitForResponse(resource)
    await toggle()
    assert.equal((await failed).status(), 503)
    const retry = page.getByRole('button', { name: /повторить/i })
    await retry.waitFor()
    assert.equal(await page.locator('main').getAttribute('data-season'), 'standard')
    await retry.click()
  } else await toggle()
  await check('newYear')
  if (resource) assert.ok(requests >= 3, 'Повтор без запроса')
  await toggle()
  await check('standard')

  // Рендер-цели и PMREM должны переиспользоваться даже в мокрую ночь.
  const memory = () =>
    page.evaluate(() => {
      const { gl } = inspectPoer
      return { ...gl.info.memory, programs: gl.info.programs.length }
    })
  const baseline = await memory()
  for (let i = 0; i < 10; i++) {
    for (const season of ['newYear', 'standard']) {
      await toggle()
      await ready(season, 'park')
      await page.locator('dialog.season-loading').waitFor({ state: 'hidden' })
    }
    assert.deepEqual(await memory(), baseline, 'Рост ресурсов после цикла ' + (i + 1))
  }
  assert.equal(await page.evaluate(() => localStorage.getItem('garage.season')), 'standard')

  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(new URL('?start=poer', base).href)
  await ready('standard', 'drive')
  await page.evaluate(() => {
    const gl = document.querySelector('.stage canvas').getContext('webgl2')
    const draw = gl.drawElements
    window.frames = new Set()
    gl.drawElements = function (...args) {
      window.frames.add(document.timeline.currentTime)
      return draw.apply(this, args)
    }
  })
  for (const season of ['newYear', 'standard']) {
    await toggle()
    await ready(season, 'drive')
    await by('options').click({ trial: true })
    await page.evaluate(() => window.frames.clear())
    await page.waitForFunction(() => window.frames.size >= 8, null, { timeout: 3000 })
  }
  assert.deepEqual(errors, [])
  console.log(
    'Poer, HUD, камера, механизмы, WebGL после возврата. Отмена и 503:',
    resource ? 'проверены' : 'пропущены',
  )
} finally {
  await browser.close()
}
