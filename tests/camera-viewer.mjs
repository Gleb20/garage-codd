import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright'

const url = process.env.GARAGE_URL || 'http://127.0.0.1:5189/'
const dir = process.env.GARAGE_QA_DIR || '.cache/qa/camera'
mkdirSync(dir, { recursive: true })
const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--enable-gpu', '--use-angle=metal'],
})
const frames = [],
  errors = []

async function run(mobile) {
  const viewport = mobile ? { width: 390, height: 844 } : { width: 1366, height: 820 }
  const page = await browser.newPage({
    viewport,
    hasTouch: mobile,
    isMobile: mobile,
    deviceScaleFactor: mobile ? 2 : 1,
  })
  const client = await page.context().newCDPSession(page)
  if (mobile)
    await client.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 47, bottom: 34 } })
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error' || /WebGL: INVALID|GL_INVALID_/.test(m.text())) errors.push(m.text())
  })
  const hit = async (selector) => {
    const button = page.locator(selector)
    if (mobile) await button.tap()
    else {
      await button.click()
      await page.mouse.move(5, 5)
    }
  }
  const drag = async () => {
    if (mobile) {
      for (const [type, x] of [
        ['touchStart', 105],
        ['touchMove', 210],
        ['touchEnd', 0],
      ])
        await client.send('Input.dispatchTouchEvent', {
          type,
          touchPoints: x ? [{ x, y: 390 }] : [],
        })
    } else {
      await page.mouse.move(460, 380)
      await page.mouse.down()
      await page.mouse.move(640, 380, { steps: 4 })
      await page.mouse.up()
      await page.mouse.wheel(0, -100)
    }
  }
  const position = () => page.evaluate(() => inspectPoer.camera.position.toArray())
  const intent = (id, park, name = park ? 'home' : 'drive', active = {}) =>
    page.evaluate(
      ({ req, active }) => {
        window.tick = (seconds) => {
          const { advance } = inspectPoer
          const count = Math.max(1, Math.ceil(seconds * 10))
          for (let i = 0; i < count; i++) advance(seconds / count, req, active)
        }
      },
      { req: { id, park, name }, active },
    )
  const tick = (seconds) => page.evaluate((s) => window.tick(s), seconds)
  const shot = async (label) => {
    await page.evaluate(
      () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))),
    )
    const record = await page.evaluate(() => {
      const { camera, sim, vehicles } = inspectPoer
      const rect = (tag) => document.querySelector(tag).getBoundingClientRect()
      const top = rect('header').bottom,
        bottom = rect('footer').top
      const centers = {}
      for (const [id, car] of Object.entries(vehicles)) {
        if (!car.root.visible) continue
        const v = camera.position
          .clone()
          .set(0, car.height / 2, car.root.position.z)
          .project(camera)
        centers[id] = [
          ((1 + v.x) * innerWidth) / 2,
          ((1 - v.y) * innerHeight) / 2,
          car.root.position.z,
        ]
      }
      return {
        id: sim.current,
        mode: sim.mode,
        s: sim.road.s,
        top,
        bottom,
        centers,
        eye: camera.position.toArray(),
        fov: camera.fov,
      }
    })
    const key = viewport.width + '-' + label
    frames.push({ key, ...record })
    await page.screenshot({ path: dir + '/' + key + '.jpg', quality: 94 })
    console.log(key, record.mode)
    return record
  }
  async function point(id, name, active = {}) {
    await hit('[data-id=equipment]')
    await hit('nav [data-id=' + name + ']')
    await intent(id, true, active.cargo && active.display ? 'all' : name, active)
    await tick(4)
    await page.locator('.equipment-card').waitFor()
    const frame = await shot(id + '-' + name)
    const targetY = await page.evaluate(
      (view) => {
        const { rig, camera } = inspectPoer
        const target = rig.views[view].target.clone().project(camera)
        return ((1 - target.y) * innerHeight) / 2
      },
      active.cargo && active.display ? 'all' : name,
    )
    assert.ok(
      Math.abs(targetY - (frame.top + frame.bottom) / 2) < 1,
      JSON.stringify({ name, targetY, frame }),
    )
  }
  async function back(id, active = {}) {
    await hit('.close-point')
    await intent(id, true, 'home', active)
    await tick(2)
  }
  async function resizeDuringArrival(label) {
    // Пара снята на 94-м кадре. На 100-м уже начался подлёт ко второй машине.
    await tick(0.1)
    const eye = await position()
    for (const [width, height] of [
      [390, 845],
      [844, 390],
      [390, 844],
    ]) {
      await page.setViewportSize({ width, height })
      await page.waitForFunction(
        ([w, h]) => {
          const { view } = inspectPoer.camera
          return view.fullWidth === w && view.fullHeight === h
        },
        [width, height],
      )
      const state = await page.evaluate(() => {
        const { sim, camera, vehicles } = inspectPoer
        camera.updateMatrixWorld()
        return {
          mode: sim.mode,
          eye: camera.position.toArray(),
          centers: Object.values(vehicles).map((car) =>
            camera.position
              .clone()
              .set(0, car.height / 2, car.root.position.z)
              .project(camera)
              .toArray(),
          ),
        }
      })
      assert.equal(state.mode, 'swap')
      assert.ok(
        state.centers.some(
          ([x, y, z]) => Math.abs(x) < 0.92 && Math.abs(y) < 0.64 && Math.abs(z) < 1,
        ),
        JSON.stringify(state),
      )
      if (width === 390) assert.ok(Math.hypot(...state.eye.map((v, i) => v - eye[i])) < 0.1)
      console.log(label, 'resize', width, height)
    }
  }
  async function swap(id, park, label) {
    await hit('[data-id=catalog]')
    await hit('button[data-car=' + id + ']')
    await page.waitForFunction((id) => !!inspectPoer.vehicles[id], id)
    await intent(id, park)
    await tick(0)
    if (await page.evaluate(() => inspectPoer.sim.mode === 'closing')) {
      await page.evaluate(() => {
        for (let i = 0; i < 240 && inspectPoer.sim.mode === 'closing'; i++) window.tick(1 / 60)
        if (!inspectPoer.rig.closed()) throw Error('Обмен с открытым оборудованием')
      })
    }
    await tick(0.4)
    const start = await position()
    await drag()
    assert.deepEqual(await position(), start)
    await shot(label + '-start')
    for (const [name, z] of [
      ['out', 2],
      ['pair', 7.75],
      ['in', 16],
    ]) {
      await page.evaluate((z) => {
        const { sim, rig } = inspectPoer
        for (let i = 0; i < 180 && sim.mode === 'swap' && -rig.root.position.z < z; i++)
          window.tick(1 / 60)
      }, z)
      const frame = await shot(label + '-' + name)
      assert.equal(frame.mode, 'swap')
      const centers = Object.values(frame.centers).filter(
        ([x, y]) => x > 0 && x < viewport.width && y > frame.top && y < frame.bottom,
      )
      assert.ok(centers.length >= (name === 'pair' ? 2 : 1), JSON.stringify(frame))
      if (mobile && name === 'pair' && ['cabin', 'road'].includes(label))
        await resizeDuringArrival(label)
    }
    await page.evaluate(() => {
      for (let i = 0; i < 120 && inspectPoer.sim.mode === 'swap'; i++) window.tick(1 / 60)
    })
    const end = await shot(label + '-end')
    assert.equal(end.id, id)
    assert.equal(end.mode, park ? 'park' : 'drive')
    await drag()
    assert.notDeepEqual(await position(), end.eye)
  }
  await page.goto(url + '?qa&movie')
  await page.locator('main.ready').waitFor()
  await intent('poer', false)
  await tick(1)
  await shot('drive')
  await swap('kamaz', false, 'road')
  await hit('[data-id=trip]')
  await intent('kamaz', true)
  await tick(0)
  await page.evaluate(() => window.tick(inspectPoer.sim.road.remaining + 0.1))
  assert.equal((await shot('kamaz-home')).mode, 'park')
  await point('kamaz', 'lightbar')
  await back('kamaz')
  await point('kamaz', 'hook')
  await swap('poer', true, 'hook')
  await point('poer', 'winch')
  await back('poer')
  await shot('poer-home')
  await point('poer', 'cabin')
  await drag()
  await swap('moskvich', true, 'cabin')
  await point('moskvich', 'lightbar')
  await back('moskvich')
  await swap('poer', true, 'park')
  for (const name of ['left', 'right', 'beacon']) {
    await point('poer', name, { [name]: true })
    await back('poer', { [name]: true })
    await hit('[data-id=options]')
    await hit('dialog button:has-text("Сбросить всё")')
    await intent('poer', true)
    await tick(2)
  }
  await point('poer', 'display', { display: true })
  await point('poer', 'cargo', { display: true, cargo: true })
  await swap('kamaz', true, 'cargo')
  await swap('moto', true, 'truck-to-bike')
  await point('moto', 'starter', { right: true })
  await swap('bus', true, 'bike-to-bus')
  await swap('kamaz', true, 'bus-to-truck')
  // Смена настройки ОС во время обмена, затем новый выбор без перелёта.
  for (const id of ['poer', 'moskvich']) {
    await hit('[data-id=catalog]')
    await hit('button[data-car=' + id + ']')
    await page.waitForFunction((id) => !!inspectPoer.vehicles[id], id)
    await intent(id, true)
    if (id === 'poer') {
      await tick(0.7)
      assert.equal(await page.evaluate(() => inspectPoer.sim.mode), 'swap')
      await page.emulateMedia({ reducedMotion: 'reduce' })
    }
    await tick(1 / 60)
    const result = await shot('reduce-' + id)
    assert.equal(result.mode, 'park')
    assert.equal(result.id, id)
    await drag()
    assert.notDeepEqual(await position(), result.eye)
  }
  await page.close()
}
try {
  for (const mobile of [false, true]) await run(mobile)
  assert.deepEqual(errors, [])
} finally {
  writeFileSync(
    dir + '/camera.json',
    JSON.stringify({ browser: browser.version(), frames, errors }, null, 2),
  )
  await browser.close()
}
