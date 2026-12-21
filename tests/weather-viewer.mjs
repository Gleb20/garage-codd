import { chromium } from 'playwright'
import { mkdirSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'

const url = process.env.GARAGE_URL || 'http://127.0.0.1:5189/'
const out = process.env.GARAGE_QA_DIR || '.cache/qa/weather'
mkdirSync(out, { recursive: true })
const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--enable-gpu', '--use-angle=metal'],
})
const errors = [],
  samples = []
async function open(width, query) {
  const mobile = width < 700
  const page = await browser.newPage({
    viewport: { width, height: mobile ? (width === 320 ? 568 : 844) : 820 },
    isMobile: mobile,
    hasTouch: mobile,
    deviceScaleFactor: mobile ? 2 : 1,
  })
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => {
    if (m.type() === 'error' || /WebGL: INVALID|GL_INVALID_/.test(m.text())) errors.push(m.text())
  })
  page.setDefaultTimeout(60000)
  await page.goto(url + query)
  await page.locator('main.ready').waitFor()
  const by = (id) => page.locator('[data-id=' + id + ']')
  const hit = (el) => (mobile ? el.tap() : el.click())
  const menu = by('options')
  const toggle = page.getByRole('switch', { name: 'Дождь' })
  async function rain(on, key = false) {
    await hit(menu)
    assert.equal(await toggle.getAttribute('aria-checked'), String(!on))
    if (key) await toggle.press('Space')
    else await hit(toggle)
    assert.equal(await toggle.getAttribute('aria-checked'), String(on))
    if (mobile) {
      for (const button of [toggle, page.locator('.options .dismiss')]) {
        const b = await button.boundingBox()
        assert.ok(
          b.x >= 0 &&
            b.y >= 0 &&
            b.x + b.width <= width &&
            b.y + b.height <= page.viewportSize().height &&
            Math.min(b.width, b.height) >= 44,
        )
      }
      await page.screenshot({ path: out + '/' + width + '-options-' + Number(on) + '.jpg' })
      await hit(page.locator('.options .dismiss'))
    } else {
      await page.keyboard.press('Escape')
      assert.ok(await menu.evaluate((b) => document.activeElement === b))
    }
    await page.locator('.options').waitFor({ state: 'detached' })
  }
  return { page, by, hit, rain }
}

async function instant() {
  const { page, hit, by, rain } = await open(1366, '?qa')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await hit(by('trip'))
  await page.locator('main[data-mode=park]').waitFor()
  await page.evaluate(() => {
    const { gl, scene } = inspectPoer
    const render = gl.render
    const mesh = scene.getObjectByName('Дождь')
    window.faces = []
    window.offscreen = 0
    mesh.onBeforeRender = () => {
      if (gl.getRenderTarget()) window.offscreen++
    }
    gl.render = function (world, camera, ...args) {
      if (world === scene && this.getRenderTarget()?.width === 192)
        window.faces.push([this.getActiveCubeFace(), inspectPoer.roadScene.light.wet])
      return render.call(this, world, camera, ...args)
    }
  })
  for (const on of [true, false]) {
    await page.evaluate(() => {
      window.faces = []
    })
    await rain(on)
    await page.waitForFunction((on) => inspectPoer.roadScene.light.wet === +on, on)
    const result = await page.evaluate(async () => {
      for (let i = 0; i < 30; i++) await new Promise(requestAnimationFrame)
      return { faces: window.faces, offscreen: window.offscreen }
    })
    samples.push({ on, ...result })
    assert.deepEqual(
      result.faces,
      [0, 1, 2, 3, 4, 5].map((i) => [i, +on]),
    )
    assert.equal(result.offscreen, 0)
  }
  await page.close()
}

async function parked() {
  const { page, hit, by, rain } = await open(320, '?start=poer')
  await hit(by('trip'))
  await page.locator('main[data-mode=park]').waitFor()
  await page.evaluate(() => {
    const gl = document.querySelector('.stage canvas').getContext('webgl2')
    const { drawElements, drawElementsInstanced } = gl
    window.drops = []
    window.calls = 0
    gl.drawElements = function (...args) {
      window.calls++
      return drawElements.apply(this, args)
    }
    gl.drawElementsInstanced = function (...args) {
      if (args[1] === 6 && args[4] === 9200) window.drops.push(performance.now())
      return drawElementsInstanced.apply(this, args)
    }
  })
  async function sleep() {
    await page.waitForTimeout(300)
    const n = await page.evaluate(() => window.calls)
    await page.waitForTimeout(600)
    assert.equal(await page.evaluate(() => window.calls), n)
    return n
  }
  async function settled() {
    await page.locator('.stage canvas[aria-busy=true]').waitFor()
    await page.locator('.stage canvas[aria-busy=false]').waitFor()
  }
  await rain(true)
  await settled()
  const times = await page.evaluate(async () => {
    window.drops = []
    await new Promise((resolve) => setTimeout(resolve, 2500))
    return window.drops
  })
  assert.ok(times.length > 0 && times.length <= 77, 'Кадры дождя за 2,5 с: ' + times.length)
  const hide = (hidden) =>
    page.evaluate((hidden) => {
      if (hidden) Object.defineProperty(document, 'hidden', { value: true, configurable: true })
      else delete document.hidden
      document.dispatchEvent(new Event('visibilitychange'))
    }, hidden)
  await hide(true)
  const hidden = await sleep()
  await hide(false)
  await page.waitForFunction((n) => window.calls > n, hidden)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const reduced = await sleep()
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.waitForFunction((n) => window.calls > n, reduced)
  await rain(false)
  await settled()
  const dry = await sleep()
  samples.push({ width: 320, times, hidden, reduced, dry })
  console.log(320, 'стоянка', times.length, 'за 2,5 с, пауза, сокращённое движение, сон')
  // Обычная сессия у пирса. Смена транспорта и причаливание идут
  // при сокращении движения, затем возвращаем качку на мокрой стоянке.
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await hit(by('catalog'))
  await hit(page.locator('button[data-car=kater]'))
  await page.locator('main[data-car=kater][data-mode=park]').waitFor()
  await page.waitForTimeout(5400)
  const pierDry = await sleep()
  await rain(true)
  const pierWet = await sleep()
  assert.ok(pierWet > pierDry)
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  const afloat = await page.evaluate(async () => {
    window.drops = []
    await new Promise((resolve) => setTimeout(resolve, 2500))
    return window.drops
  })
  assert.ok(afloat.length > 0 && afloat.length <= 77, 'Дождь у пирса за 2,5 с: ' + afloat.length)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await rain(false)
  const pierAgain = await sleep()
  samples.push({ width: 320, pierDry, pierWet, pierAgain, afloat })
  console.log(320, 'пирс', afloat.length, 'за 2,5 с, сон в обоих состояниях')
  await page.close()
}

async function matrix(width) {
  const { page, hit, by, rain } = await open(width, '?qa&movie')
  const time = (dt) => page.evaluate((dt) => inspectPoer.environment.advance(dt), dt)
  const weather = () => page.evaluate(() => inspectPoer.environment.weather)
  async function change(night, wet) {
    const was = await page.evaluate(() => inspectPoer.environment.target)
    if (was.rain !== wet) await rain(wet)
    if (was.night !== night) await hit(by('night'))
    await page.waitForFunction(
      ([n, r]) => {
        const { target } = inspectPoer.environment
        return target.night === n && target.rain === r
      },
      [night, wet],
    )
  }
  async function step(id, park, dt, name = park ? 'home' : 'drive', active = {}) {
    await page.evaluate(
      ({ req, dt, active }) => {
        const n = Math.max(1, Math.ceil(dt / 0.25))
        for (let i = 0; i < n; i++) inspectPoer.advance(dt / n, req, active)
      },
      { req: { id, park, name }, dt, active },
    )
  }
  async function shot(tag) {
    const { jpg, ...data } = await page.evaluate(() => {
      const { environment, roadScene, gl, scene, camera, sim, rig } = inspectPoer
      const drops = scene.getObjectByName('Дождь')
      const u = drops.material.uniforms
      const water = scene.getObjectByName('Река').material.uniforms
      if (
        water.rain.value !== environment.weather.rain ||
        water.clouds.value !== environment.weather.clouds ||
        roadScene.light.wet !== environment.weather.wet
      )
        throw Error('Разные условия')
      const visible = drops.visible
      drops.visible = false
      gl.render(scene, camera)
      const before = gl.info.render.calls
      drops.visible = visible
      gl.render(scene, camera)
      const roofs = []
      if (visible)
        for (let i = 0; i < u.count.value; i++) {
          const r = u.roof.value[i],
            a = u.axes.value[i]
          const x = camera.position.x - r.x,
            z = camera.position.z - r.z
          if (
            camera.position.y <= r.y &&
            Math.abs(a.x * x + a.y * z) < a.z &&
            Math.abs(a.x * z - a.y * x) < a.w
          )
            roofs.push(i)
        }
      return {
        pose: [
          sim.road.s,
          sim.road.x,
          sim.road.travel,
          camera.fov,
          ...camera.matrixWorld.elements,
          ...rig.root.matrixWorld.elements,
        ],
        weather: environment.weather,
        phase: environment.light.phase,
        mode: sim.mode,
        id: sim.current,
        roofs,
        calls: gl.info.render.calls,
        extra: gl.info.render.calls - before,
        jpg: gl.domElement.toDataURL('image/jpeg', 0.965),
      }
    })
    assert.equal(data.extra, Number(data.weather.rain > 0))
    writeFileSync(out + '/' + width + '-' + tag + '.jpg', Buffer.from(jpg.split(',')[1], 'base64'))
    samples.push({ width, tag, ...data })
    return data
  }
  async function four(label, covered = false) {
    let ref
    for (const [night, wet] of [
      [false, false],
      [false, true],
      [true, false],
      [true, true],
    ]) {
      await change(night, wet)
      await time(12)
      const data = await shot(label + '-' + Number(night) + Number(wet))
      assert.equal(data.phase, Number(night))
      assert.deepEqual(data.weather, { rain: +wet, wet: +wet, clouds: +wet })
      if (covered && wet)
        assert.ok(data.roofs.length, label + ' под крышей ' + JSON.stringify(data))
      ref ??= data.pose
      assert.deepEqual(data.pose, ref)
    }
    console.log(width, label)
  }
  assert.deepEqual(await weather(), { rain: 0, wet: 0, clouds: 0 })
  await page.evaluate(() =>
    inspectPoer.advance(((165 - 47) * 3.6) / 80, { id: 'poer', park: false, name: 'drive' }, {}),
  )
  await rain(true, width > 700)
  await hit(by('night'))
  await time(3)
  const mid = await shot('clouds')
  assert.equal(mid.weather.clouds, 0.5)
  assert.equal(mid.phase, 3 / 8)
  await change(false, false)
  assert.deepEqual(await weather(), mid.weather)
  await time(0.075)
  const turn = await weather()
  assert.ok(turn.rain > 0 && turn.rain < mid.weather.rain)
  await change(true, true)
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { value: true, configurable: true })
  })
  await time(8)
  assert.deepEqual(await weather(), turn)
  await page.evaluate(() => {
    delete document.hidden
  })
  await hit(page.locator('.projects-trigger'))
  await step('poer', false, 2)
  await page.locator('.projects a[href]').waitFor()
  await time(8)
  assert.deepEqual(await weather(), turn)
  await page.screenshot({ path: out + '/' + width + '-board.jpg' })
  await page.keyboard.press('Escape')
  await step('poer', false, 2)
  await page.locator('.projects').waitFor({ state: 'detached' })
  await time(12)
  await step('poer', false, 5)
  await four('poer-drive')
  await change(true, false)
  await time(6)
  const drying = await shot('drying')
  assert.equal(drying.extra, 0)
  assert.equal(drying.weather.wet, 0.5)
  await change(true, true)
  await time(6)
  // Центр объектива под одним из двух пролётов развязки.
  await page.evaluate(() => {
    const { advance, sim, camera } = inspectPoer
    const req = { id: 'poer', park: false, name: 'drive' }
    advance((395 - sim.road.s) / sim.road.speed, req, {})
    for (let i = 0; i < 60 && sim.road.s - camera.position.z < 437; i++) advance(0.05, req, {})
  })
  await four('poer-span', true)
  for (const id of ['poer', 'velo', 'kater', 'bus']) {
    if (id !== 'poer') {
      await hit(by('catalog'))
      await hit(page.locator('button[data-car=' + id + ']'))
      await page.waitForFunction((id) => !!inspectPoer.vehicles[id], id)
      await step(id, false, 1)
      const swap = await shot('swap-' + id)
      assert.equal(swap.mode, 'swap')
      assert.equal(swap.weather.rain, 1)
      await four('swap-' + id)
      await step(id, false, 13)
      await page.locator('main[data-car=' + id + '][data-mode=drive]').waitFor()
      await four(id + '-drive')
      if (id === 'kater') {
        await page.evaluate(() => {
          const { advance, sim, camera } = inspectPoer
          const req = { id: 'kater', park: false, name: 'drive' }
          for (let i = 0; i < 150; i++) {
            const x = sim.road.x + camera.position.x
            if (x > -22 && x < -12 && camera.position.y < 0) return
            advance(1, req, {})
          }
          throw Error('Проход под мостом')
        })
        await four('kater-bridge', true)
        // На широком плане углы кадра даже при глубине 4 м выходят за край моста.
        // Оставляем позицию и направление, проверяем укрытие всего объёма пробы.
        const pixels = await page.evaluate(() => {
          const { gl, scene, camera } = inspectPoer
          const drops = scene.getObjectByName('Дождь')
          const u = drops.material.uniforms
          const view = camera.clone()
          const layer = drops.layers.mask
          const count = u.count.value
          view.clearViewOffset()
          view.fov = 40
          view.far = 4
          view.updateProjectionMatrix()
          const points = [view.position]
          for (const x of [-1, 1])
            for (const y of [-1, 1]) points.push(view.position.clone().set(x, y, 1).unproject(view))
          const covered = u.roof.value.slice(0, count).some((r, i) => {
            const a = u.axes.value[i]
            return (
              a.x === 1 &&
              a.y === 0 &&
              points.every(
                (p) => p.y < r.y && Math.abs(p.x - r.x) < a.z && Math.abs(p.z - r.z) < a.w,
              )
            )
          })
          if (!covered) throw Error('Объём пробы не помещается под мостом')
          view.layers.set(30)
          drops.layers.set(30)
          const ctx = gl.getContext()
          const bytes = new Uint8Array(ctx.drawingBufferWidth * ctx.drawingBufferHeight * 4)
          function pixels() {
            gl.render(scene, view)
            ctx.readPixels(
              0,
              0,
              ctx.drawingBufferWidth,
              ctx.drawingBufferHeight,
              ctx.RGBA,
              ctx.UNSIGNED_BYTE,
              bytes,
            )
            let n = 0
            for (let i = 3; i < bytes.length; i += 4) if (bytes[i]) n++
            return n
          }
          try {
            const under = pixels()
            u.count.value = 0
            return [under, pixels()]
          } finally {
            u.count.value = count
            drops.layers.mask = layer
          }
        })
        samples.push({ width, pixels })
        assert.ok(pixels[0] === 0 && pixels[1] > 0, 'Под мостом и без отсечения ' + pixels)
      }
    }
    await hit(by('trip'))
    await step(id, true, 25)
    await page.locator('main[data-mode=park]').waitFor()
    await four(id + '-park')
    await hit(page.locator('.tour'))
    await four(id + '-tour')
    assert.equal(await page.locator('.tour').getAttribute('aria-pressed'), 'true')
    await hit(page.locator('.tour'))
    const point = { poer: 'cabin', velo: 'case', kater: 'helm', bus: 'cabin' }[id]
    await hit(by('equipment'))
    await hit(page.locator('nav [data-id=' + point + ']'))
    await step(
      id,
      true,
      8,
      point,
      id === 'velo' ? { case: true } : id === 'bus' ? { entry: true } : {},
    )
    await page.locator('.equipment-card').waitFor()
    await four(id + '-' + point, id !== 'velo')
    await page.screenshot({ path: out + '/' + width + '-' + id + '-card.jpg' })
    await hit(by('options'))
    await hit(page.getByText('Сбросить всё', { exact: true }))
    await step(id, true, 5)
    assert.equal((await weather()).rain, 1)
    if (id === 'bus') break
    await hit(by('trip'))
    await step(id, false, 15)
    await page.locator('main[data-mode=drive]').waitFor()
  }
  await change(false, false)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await time(0)
  assert.deepEqual(await weather(), { clouds: 0, rain: 0, wet: 0 })
  await rain(true)
  await time(0)
  assert.equal((await weather()).rain, 1)
  await page.close()
}

try {
  await instant()
  await matrix(1366)
  await matrix(390)
  await parked()
  assert.deepEqual(errors, [])
} finally {
  writeFileSync(out + '/report.json', JSON.stringify({ samples, errors }, null, 2))
  await browser.close()
}
