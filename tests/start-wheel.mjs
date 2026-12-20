import assert from 'node:assert/strict'
import sharp from 'sharp'
import { readFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { vehicleById } from '../src/vehicles/registry.ts'

// Блокируем ровно один ответ. В частности, задержка JS оставляет только HTML.
export async function checkWheel(page, url, id, extension, shot, release) {
  const name = 'wheel-' + id + '-' + extension
  const html = readFileSync('dist/index.html')
  assert.ok(gzipSync(html).length < 30000)
  const model = readFileSync('public/' + vehicleById[id].model)
  const nodes = JSON.parse(model.toString('utf8', 20, 20 + model.readUInt32LE(12))).nodes
  const spin = nodes.find((n) => n.name === 'WheelSpin_FR')
  assert.ok(spin)

  const workerMode = extension === 'js'
  if (!workerMode)
    await page.addInitScript(() => {
      HTMLCanvasElement.prototype.transferControlToOffscreen = undefined
    })
  await page.goto(url + '?start=' + id, { waitUntil: 'commit' })
  await page.waitForSelector('#startup canvas')
  const sample = () => page.evaluate(() => garageStart.wheel.sample())
  await page.waitForFunction(() => {
    const s = garageStart.wheel.sample()
    return s.omega * s.radius > 1.5999999
  })
  const first = await sample()
  assert.equal(first.id, id)
  assert.equal(first.radius, spin.extras?.radius ?? vehicleById[id].chassis.radius)
  if (spin.extras?.rimRadius) assert.equal(first.rimRadius, spin.extras.rimRadius)
  const { width, height } = page.viewportSize()
  assert.ok(Math.abs(first.x - width / 2) < 1)
  assert.ok(first.y > first.diameter / 2 && first.y < height / 2)
  assert.ok(first.diameter > Math.min(width, height) * 0.3)
  assert.ok(Math.abs(first.rimDiameter / first.diameter - first.rimRadius / first.radius) < 1e-6)
  assert.ok(Math.abs(first.omega * first.radius - 1.6) < 1e-6)
  const pixels = () => page.locator('#startup-wheel').screenshot()
  const image = await pixels()
  const stats = await sharp(image).stats()
  assert.ok(stats.channels[1].stdev > 12, 'Вместо колеса виден только фон')
  await shot(name)
  await page.waitForTimeout(140)
  assert.ok(!image.equals(await pixels()), 'Колесо не вращается')
  assert.ok((await sample()).phase > first.phase)
  if (extension === 'js') {
    assert.equal(await page.locator('main').count(), 0)
    assert.equal(await page.getByRole('progressbar').getAttribute('aria-valuenow'), '0')
  } else {
    assert.ok(await page.locator('main').evaluate((m) => m.inert))
  }
  assert.equal(page.workers().length, Number(workerMode))
  if (!workerMode)
    await page.evaluate(() => {
      window.wheelGL = document.querySelector('#startup canvas').getContext('webgl2')
    })
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { value: true, configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  const frozen = await sample()
  await page.waitForTimeout(160)
  assert.equal((await sample()).phase, frozen.phase)
  await page.evaluate(() => {
    delete document.hidden
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await page.waitForFunction((p) => garageStart.wheel.sample().phase > p, frozen.phase)
  if (extension === 'js') {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.waitForFunction(() => garageStart.wheel.sample().omega === 0)
    const still = await sample()
    await page.waitForTimeout(120)
    assert.deepEqual(await sample(), still)
    await shot(name + '-still')
    const staticWheel = await pixels()
    await page.waitForTimeout(120)
    assert.ok(staticWheel.equals(await pixels()))
    await page.workers()[0].evaluate(() => {
      const gl = WebGL2RenderingContext.prototype
      const draw = gl.drawArrays
      gl.drawArrays = function (...args) {
        draw.apply(this, args)
        this.getExtension('WEBGL_lose_context').loseContext()
        gl.drawArrays = draw
      }
    })
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await page.waitForSelector('#startup svg')
    await shot(name + '-svg')
    await page.waitForFunction(() => {
      const s = garageStart.wheel.sample()
      return s.omega * s.radius > 1.5999999
    })
  }
  release()
  await page.waitForSelector('main.ready')
  assert.equal(page.workers().length, 0)
  assert.ok(
    await page.evaluate(() => !garageStart.wheel && (!window.wheelGL || wheelGL.isContextLost())),
  )
}
