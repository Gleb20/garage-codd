import { chromium } from 'playwright'
import { mkdirSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { settleLight } from './settle-light.mjs'
import { fleet } from '../src/vehicles/registry.ts'

const url = process.env.GARAGE_URL || 'http://127.0.0.1:5189/'
const out = process.env.GARAGE_QA_DIR || '.cache/qa/daylight'
mkdirSync(out, { recursive: true })
const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--enable-gpu', '--use-angle=metal'],
})
const errors = [],
  samples = []
async function check(mobile) {
  const width = mobile ? 390 : 1366
  const page = await browser.newPage({
    viewport: { width, height: mobile ? 844 : 820 },
    deviceScaleFactor: mobile ? 2 : 1,
    isMobile: mobile,
    hasTouch: mobile,
  })
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => {
    if (m.type() === 'error' || /WebGL: INVALID|GL_INVALID_/.test(m.text())) errors.push(m.text())
  })
  const get = (id) => page.locator('[data-id=' + id + ']')
  const hit = (el) => (mobile ? el.tap() : el.click())
  const toggle = async (night, key = false) => {
    if (key) await get('night').press('Enter')
    else await hit(get('night'))
    await page.waitForFunction((n) => inspectPoer.environment.target.night === n, night)
  }
  const go = async (q) => {
    await page.goto(url + q)
    await page.locator('main.ready').waitFor()
  }
  const phase = () => page.evaluate(() => inspectPoer.environment.light.phase)
  const time = (dt) => page.evaluate((dt) => inspectPoer.environment.advance(dt), dt)
  const drive = (id, dt) =>
    page.evaluate(({ id, dt }) => inspectPoer.advance(dt, { id, name: 'drive', park: false }, {}), {
      id,
      dt,
    })
  const shot = async (label) => {
    const { image, ...sample } = await page.evaluate(() => {
      const { gl, scene, camera, rig, sim, environment, roadScene } = inspectPoer
      gl.render(scene, camera)
      const water = scene.getObjectByName('Река').material.uniforms
      if (
        water.dusk.value !== environment.light.dusk ||
        water.phase.value !== environment.light.phase ||
        (roadScene.wake && roadScene.wake.mesh.material.uniforms.gold !== water.gold)
      )
        throw Error('Свет на реке')
      return {
        pose: [
          sim.road.s,
          sim.road.x,
          sim.road.travel,
          ...camera.matrixWorld.elements,
          ...rig.root.matrixWorld.elements,
        ],
        light: environment.light,
        fog: scene.fog.color.getHexString(),
        id: sim.current,
        image: gl.domElement.toDataURL('image/jpeg', 0.95),
      }
    })
    writeFileSync(
      out + '/' + width + '-' + label + '.jpg',
      Buffer.from(image.split(',')[1], 'base64'),
    )
    samples.push({ width, label, ...sample })
    return sample
  }
  await go('?qa&movie')
  assert.equal(await page.evaluate(() => inspectPoer.roadScene.masks.length), 19)
  if (!mobile) {
    await toggle(true)
    const brightened = await page.evaluate(() => {
      const { camera, environment, scene, gl } = inspectPoer
      const view = camera.clone()
      view.position.set(1.7, 1.25, -4.59)
      view.lookAt(0.2, 0.94, -2.36)
      view.clearViewOffset()
      view.fov = 27
      view.updateProjectionMatrix()
      const gpu = gl.getContext()
      function headlight(dt) {
        environment.advance(dt)
        gl.render(scene, view)
        const pixels = new Uint8Array(390 * 440 * 4)
        gpu.readPixels(160, 129, 390, 440, gpu.RGBA, gpu.UNSIGNED_BYTE, pixels)
        return pixels
      }
      const before = headlight(4.4)
      const first = headlight(0.017)
      const lit = headlight(0.7)
      const count = (frame) => frame.filter((v, i) => i % 4 === 1 && v > before[i] + 25).length
      return [count(first), count(lit)]
    })
    assert.ok(brightened[0] < 100 && brightened[1] > 3000, 'Включение фар Poer ' + brightened)
    await toggle(false)
    await settleLight(page, false)
  }
  await drive('poer', ((165 - 47) * 3.6) / 80)
  await toggle(true)
  await time(4)
  const half = await shot('half')
  await toggle(false, true)
  assert.equal(await phase(), 0.5)
  await time(0.125)
  assert.equal(await phase(), 0.5 - 0.125 / 8)
  await toggle(true)
  await time(0.125)
  assert.deepEqual(await shot('return'), half)
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { value: true, configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await time(8)
  await drive('poer', 0.5)
  assert.deepEqual(await shot('hidden'), half)
  await page.evaluate(() => {
    delete document.hidden
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await hit(page.locator('.projects-trigger'))
  await drive('poer', 2)
  await page.locator('.projects a[href]').waitFor()
  await time(8)
  assert.equal(await phase(), 0.5)
  await page.keyboard.press('Escape')
  await drive('poer', 2)
  await page.locator('.projects').waitFor({ state: 'detached' })
  await time(0.8)
  assert.ok(Math.abs((await phase()) - 0.6) < 1e-8)
  // Во время хода переключателя монтируем второй кузов, проверяем
  // свет на нём ещё до того, как он появится в кадре.
  async function select(id) {
    await hit(get('catalog'))
    await hit(page.locator('button[data-car=' + id + ']'))
    await page.waitForFunction((id) => !!inspectPoer.vehicles[id], id)
    assert.equal(
      await page.evaluate(() => {
        const { vehicles, environment } = inspectPoer
        return Object.values(vehicles).every((car) => {
          const driver = car.root.getObjectByName('Driver')
          const surface = driver.children.find((o) => o.material.colorWrite)
          return surface.material.uniforms.light.value === 1 - 0.43 * environment.light.dusk
        })
      }),
      true,
    )
  }
  await select('moskvich')
  await drive('moskvich', 0.1)
  await page.locator('main[data-mode=swap]').waitFor()
  assert.equal(
    await page.evaluate(() => {
      const { vehicles, environment } = inspectPoer
      const lens = vehicles.moskvich.root.getObjectByName('Running_front_left')
      const lamp = vehicles.poer.group.getObjectByName('HeadlightsOn')
      return (
        lamp.visible &&
        lens.visible &&
        lens.material.uniforms.power.value === 0.94 + 0.06 * environment.light.headlights &&
        vehicles.poer.root.getObjectByName('Running_front_left').material.uniforms.power.value ===
          lens.material.uniforms.power.value &&
        vehicles.poer.root.getObjectByName('Running_rear_left').material.uniforms.power.value ===
          0.94 * (1 - environment.light.headlights) &&
        Object.values(vehicles).every((v) => v.root.visible)
      )
    }),
    true,
  )
  await toggle(false)
  await time(1)
  assert.equal(
    await page.evaluate(
      () => inspectPoer.vehicles.poer.group.getObjectByName('HeadlightsOn').visible,
    ),
    false,
  )
  await toggle(true)
  await settleLight(page, true)
  for (const { id } of [...fleet.slice(1), fleet[0]]) {
    if (id !== 'moskvich') await select(id)
    await page.evaluate((id) => {
      const { sim, advance } = inspectPoer
      const req = { id, name: 'drive', park: false }
      for (let i = 0; i < 80 && sim.current !== id; i++) advance(0.25, req, {})
      for (let i = 0; i < 12; i++) advance(0.25, req, {})
    }, id)
    await page.locator('main[data-car=' + id + '][data-mode=drive]').waitFor()
    assert.equal(await phase(), 1)
    await toggle(false)
    await settleLight(page, false)
    const day = await shot(id + '-day')
    if (!mobile && (id === 'velo' || id === 'kater')) {
      for (const night of [true, false]) {
        await toggle(night)
        const result = await page.evaluate((id) => {
          const { environment, rig } = inspectPoer
          const bike = id === 'velo'
          const node = rig.group.getObjectByName(bike ? 'FrontLamp' : 'Sidelights')
          let lens
          node.traverse((o) => {
            if (o.isMesh && (bike || o.material.name === 'Port')) lens = o
          })
          const original = lens.material
          const color = (m) => m.emissive.toArray()
          environment.advance(1.5)
          const before = color(original)
          rig.hover(bike ? 'fork' : 'navigation')
          const clone = lens.material
          if (clone === original) throw Error('Нет выделения ' + id)
          const samples = []
          for (let dt of [1.69, 0.2, 1.3, 3.31]) {
            environment.advance(dt)
            samples.push([color(original), color(clone)])
          }
          rig.hover(null)
          return {
            before,
            samples,
            after: color(lens.material),
            restored: lens.material === original,
          }
        }, id)
        assert.ok(result.restored)
        assert.notDeepEqual(result.before, result.after)
        assert.deepEqual(result.after, result.samples.at(-1)[0])
        for (const [base, hover] of result.samples)
          for (let i = 0; i < 3; i++)
            assert.ok(Math.abs(hover[i] - base[i] - 0.105) < 1e-6, id + ' · свет при наведении')
      }
    }
    await toggle(true)
    for (const [dt, label] of [
      [4, 'gold'],
      [1.45, 'blue'],
      [2.55, 'night'],
    ]) {
      await time(dt)
      assert.deepEqual((await shot(id + '-' + label)).pose, day.pose)
    }
    await settleLight(page, true)
  }
  await hit(get('options'))
  await hit(page.getByText('Сбросить всё', { exact: true }))
  assert.equal(await get('night').getAttribute('aria-pressed'), 'true')
  await toggle(false)
  await time(2)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await time(0)
  assert.equal(await phase(), 0)
  await toggle(true)
  await time(0)
  assert.equal(await phase(), 1)
  await go('?qa&prism')
  await page.locator('.projects a[href]').waitFor()
  assert.equal(await page.evaluate(() => inspectPoer.projects.paused), true)
  await page.keyboard.press('Escape')
  await page.waitForFunction(() => !inspectPoer.projects.paused)
  await toggle(true)
  await settleLight(page, true)
  await page.close()
  console.log(width, 'разворот, паузы, обмен, семь моделей, сброс, сокращение движения, щит')
}
try {
  await check(false)
  await check(true)
  assert.deepEqual(errors, [])
} finally {
  writeFileSync(out + '/report.json', JSON.stringify({ samples, errors }, null, 2))
  await browser.close()
}
