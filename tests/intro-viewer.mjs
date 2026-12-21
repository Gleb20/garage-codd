import { chromium } from 'playwright'
import { mkdirSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import sharp from 'sharp'

const url = process.env.GARAGE_URL || 'http://127.0.0.1:5189/'
const out = process.env.GARAGE_QA_DIR || '.cache/qa/intro'
const film = process.env.GARAGE_FRAMES === '1'
const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--enable-gpu', '--use-angle=metal'],
})
const layouts = [
  { width: 1366, height: 820 },
  { width: 390, height: 844 },
]
const errors = [],
  runs = []
mkdirSync(out, { recursive: true })
async function fresh(viewport) {
  const mobile = viewport.width < 700
  const page = await browser.newPage({
    viewport,
    deviceScaleFactor: mobile ? 2 : 1,
    isMobile: mobile,
    hasTouch: mobile,
  })
  page.on('pageerror', (e) => errors.push(e.message))
  await page.addInitScript(() => {
    const gl = WebGL2RenderingContext.prototype
    const send = gl.uniform3f
    gl.uniform3f = function (location, assembly, phase, extent) {
      if (this.canvas.closest('#startup-wheel') && assembly === 1 && extent === 1.055)
        window.shaderAngle = Math.fround(phase)
      return send.apply(this, arguments)
    }
  })
  page.setDefaultTimeout(16000)
  return page
}

const step = (page, dt) =>
  page.evaluate((dt) => {
    const { advance, sim } = inspectPoer
    advance(dt, { id: sim.current, park: false, name: 'drive' }, {})
  }, dt)
async function start(page, id, slow = false) {
  if (slow)
    await page.route(
      /\.glb(?:\?|$)/,
      async (route) => {
        await page.waitForTimeout(1400)
        await route.continue()
      },
      { times: 1 },
    )
  await page.goto(url + '?qa&movie&intro&start=' + id)
  await page.waitForFunction(() => window.inspectPoer?.intro?.duration > 0)
  const duration = await page.evaluate(() => inspectPoer.intro.duration)
  if (slow) assert.equal(duration, 1.6)
  return duration
}

// Независимая сверка по поставочной геометрии и углу шейдера.
// Выбираем вершины наружной кромки, а не окружность в начале координат.
function measure({ lip, depth }) {
  const { rig, camera, sim, intro } = inspectPoer
  const spin = rig.group.getObjectByName('WheelSpin_FR')
  const pose = garageStart.wheel.sample()
  const { width, height } = document.querySelector('.stage canvas').getBoundingClientRect()
  const v = camera.position.clone().set(0, 0, 0)
  const point = (p) => {
    const q = p.project(camera)
    return q.set((width * (1 + q.x)) / 2, (height * (1 - q.y)) / 2, 0)
  }
  const c = point(spin.localToWorld(v.clone()))
  const axis = v.clone().set(1, 0, 0).transformDirection(spin.matrixWorld)
  const up = point(spin.localToWorld(v.clone().set(depth, lip, 0))).sub(c)
  const angle = Math.atan2(up.x, -up.y)
  const painted = window.shaderAngle
  const wrap = (x) => Math.atan2(Math.sin(x), Math.cos(x))
  if (!window.lipVertices) {
    const vertices = []
    spin.traverse((mesh) => {
      if (!mesh.isMesh) return
      const a = mesh.geometry.attributes.position
      for (let i = 0; i < a.count; i++) {
        const p = spin.worldToLocal(
          v.clone().fromBufferAttribute(a, i).applyMatrix4(mesh.matrixWorld),
        )
        if (Math.abs(Math.hypot(p.y, p.z) - lip) < 1e-6 && Math.abs(p.x - depth) < 1e-6)
          vertices.push(p)
      }
    })
    window.lipVertices = vertices
  }
  const diameters = lipVertices.map((p) => point(spin.localToWorld(p.clone())).distanceTo(c) * 2)
  return {
    time: intro.elapsed,
    s: sim.road.s,
    angle,
    painted,
    omega: pose.omega,
    radius: pose.radius,
    hub: [c.x, c.y],
    vertices: diameters.length,
    diameter: pose.lipDiameter,
    centreError: Math.hypot(c.x - pose.x, c.y - pose.y),
    diameterError: Math.max(...diameters.map((d) => Math.abs(d - pose.lipDiameter))),
    axisError: Math.acos(Math.min(1, -axis.dot(camera.getWorldDirection(v)))),
    phaseError: Math.abs(wrap(angle - painted)),
    hidden:
      document.querySelector('main').inert &&
      getComputedStyle(document.querySelector('header')).visibility === 'hidden',
  }
}

async function sequence(viewport, id, lip, depth, slow) {
  const page = await fresh(viewport)
  const duration = await start(page, id, slow)
  const n = duration * 60
  const dir = out + '/' + id + '-' + viewport.width + '-' + duration
  mkdirSync(dir, { recursive: true })
  const frames = []
  for (let i = 0; i <= n; i++) {
    if (i) await step(page, 1 / 60 + (i === n ? 1e-8 : 0))
    if (i === n) await page.waitForSelector('main.ready')
    const row = await page.evaluate(() => {
      const { rig, camera, sim } = inspectPoer
      camera.updateMatrixWorld()
      const spin = rig.group.getObjectByName('WheelSpin_FR')
      const p = camera.position.clone().set(0, 1, 0).transformDirection(spin.matrixWorld)
      return {
        s: sim.road.s,
        rotation: Math.atan2(-p.z, p.y),
        eye: camera.position.toArray(),
        fov: camera.fov,
        ready: !!document.querySelector('main.ready'),
      }
    })
    assert.equal(row.ready, i === n)
    if (i / n <= 0.2) {
      const seam = await page.evaluate(measure, { lip, depth })
      if (i) {
        const prev = frames.at(-1).seam
        const delta = seam.angle - prev.angle
        seam.speed = Math.atan2(Math.sin(delta), Math.cos(delta)) * 60
        assert.ok(seam.speed > 0 && Math.abs(seam.speed - prev.omega) < 0.001)
        assert.ok(Math.abs((seam.s - prev.s) * 60 - seam.omega * seam.radius) < 1e-5)
      }
      assert.ok(seam.vertices >= 40 && seam.hidden)
      assert.ok(
        seam.centreError < 0.01 &&
          seam.diameterError < 0.01 &&
          seam.axisError < 1e-5 &&
          seam.phaseError < 1e-4,
        JSON.stringify(seam),
      )
      row.seam = seam
    }
    if (i) {
      const diff =
        row.rotation - frames.at(-1).rotation - (row.s - frames.at(-1).s) / frames[0].seam.radius
      assert.ok(Math.abs(Math.atan2(Math.sin(diff), Math.cos(diff))) < 0.0001)
    }
    if (
      (film && i % 2 === 0) ||
      [0, Math.round(n * 0.1), Math.floor(n * 0.2), Math.floor(n * 0.56), n].includes(i)
    ) {
      const data = await page.screenshot({ path: dir + '/' + i + '.jpg', quality: 94 })
      const stats = await sharp(data)
        .resize(180)
        .png()
        .toBuffer()
        .then((buf) => sharp(buf).stats())
      row.contrast = stats.channels[1].stdev
      assert.ok(row.contrast > 6, 'Пустой кадр ' + dir + ' ' + i)
    }
    frames.push(row)
  }
  assert.equal(await page.evaluate(() => !!garageStart.wheel), false)
  assert.equal(page.workers().length, 0)
  console.log(id, viewport.width, duration, frames.length)
  runs.push({ id, viewport, duration, frames })
  await page.close()
}

async function input(viewport) {
  const mobile = viewport.width === 390
  const page = await fresh(viewport)
  const client = await page.context().newCDPSession(page)
  const gesture = async (type, x, y) => {
    if (mobile)
      return client.send('Input.dispatchTouchEvent', {
        type: 'touch' + type,
        touchPoints: type === 'End' ? [] : [{ x, y }],
      })
    if (type === 'End') return page.mouse.up()
    await page.mouse.move(x, y)
    if (type === 'Start') await page.mouse.down()
  }
  const position = () => page.evaluate(() => inspectPoer.camera.position.toArray())
  const duration = await start(page, 'bus')
  await step(page, duration * 0.08)
  const before = await page.evaluate(() => [
    inspectPoer.intro.elapsed,
    garageStart.wheel.sample().phase,
  ])
  await page.setViewportSize({ width: viewport.height, height: viewport.width })
  await page.waitForFunction(() => inspectPoer.camera.view.fullWidth === innerWidth)
  const rotated = await page.evaluate(measure, { lip: 0.305, depth: 0.149 })
  assert.ok(rotated.phaseError < 1e-4)
  assert.ok(rotated.centreError < 0.01 && rotated.diameterError < 0.01)
  assert.deepEqual(
    await page.evaluate(() => [inspectPoer.intro.elapsed, garageStart.wheel.sample().phase]),
    before,
  )
  await step(page, duration * 0.41)
  const paused = await position()
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { value: true, configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await step(page, 5)
  assert.deepEqual(await position(), paused)
  await page.evaluate(() => {
    delete document.hidden
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await page.setViewportSize(viewport)
  await page.waitForFunction(() => inspectPoer.camera.view.fullWidth === innerWidth)
  assert.ok(
    Math.abs(
      (await page.evaluate(() => inspectPoer.intro.elapsed / inspectPoer.intro.duration)) - 0.49,
    ) < 1e-6,
  )
  await page.keyboard.press('Tab')
  assert.equal(await page.locator('main :focus').count(), 0)
  await gesture('Start', 110, 390)
  await step(page, duration)
  await page.waitForSelector('main.ready')
  const eye = await position()
  await gesture('Move', 235, 390)
  await gesture('End')
  assert.deepEqual(await position(), eye)
  await gesture('Start', 110, 390)
  await gesture('Move', 210, 390)
  await gesture('Move', 270, 390)
  await gesture('End')
  assert.notDeepEqual(await position(), eye)
  const next = await start(page, 'moskvich')
  await step(page, next * 0.68)
  const [x, y] = await page.locator('[data-id=catalog]').evaluate((b) => {
    const r = b.getBoundingClientRect()
    return [r.x + r.width / 2, r.y + r.height / 2]
  })
  await gesture('Start', x, y)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.waitForSelector('main.ready')
  await gesture('End')
  await page.waitForTimeout(150)
  assert.equal(await page.locator('dialog[open]').count(), 0)
  if (mobile) await page.touchscreen.tap(x, y)
  else {
    await page.keyboard.press('Tab')
    assert.equal(await page.locator('[data-id=catalog]:focus').count(), 1)
    await page.keyboard.press('Enter')
  }
  await page.locator('dialog[open]').waitFor()
  await page.keyboard.press('Escape')
  assert.equal(page.workers().length, 0)
  console.log(viewport.width, 'поворот, пауза, ввод и прерывание пройдены')
  await page.close()
}
async function contextLoss() {
  const page = await fresh(layouts[0])
  page.on('console', (m) => {
    if (/WebGL: INVALID|GL_INVALID_/.test(m.text())) errors.push(m.text())
  })
  await page.goto(url + '?qa&start=poer')
  await page.waitForFunction(() => window.inspectPoer?.intro?.elapsed >= 0.1)
  await page.evaluate(() => {
    const { gl, camera, scene } = inspectPoer
    const render = gl.render
    gl.render = function (world, view, ...rest) {
      if (
        window.restored &&
        !window.allow &&
        world === scene &&
        view === camera &&
        !gl.getRenderTarget()
      ) {
        window.blocked = true
        return
      }
      return render.call(this, world, view, ...rest)
    }
    gl.domElement.addEventListener('webglcontextrestored', () => {
      window.restored = true
    })
    const ext = gl.getContext().getExtension('WEBGL_lose_context')
    ext.loseContext()
    setTimeout(() => ext.restoreContext(), 2000)
  })
  await page.waitForSelector('#startup[data-recovering]')
  const frozen = () =>
    page.evaluate(() => {
      const screen = getComputedStyle(document.getElementById('startup'))
      return [
        inspectPoer.intro?.elapsed,
        inspectPoer.sim.road.s,
        screen.opacity,
        screen.maskImage,
        document.querySelector('main').inert,
      ]
    })
  const before = await frozen()
  assert.ok(before[0] >= 0.1)
  assert.deepEqual(before.slice(2), ['1', 'none', true])
  await page.waitForTimeout(1100)
  assert.ok(await page.evaluate(() => inspectPoer.gl.getContext().isContextLost()))
  assert.deepEqual(await frozen(), before)
  await page.screenshot({ path: out + '/lost.jpg' })
  await page.waitForFunction(() => window.blocked)
  assert.deepEqual(await frozen(), before)
  await page.evaluate(() => {
    window.allow = true
    inspectPoer.gl.render(inspectPoer.scene, inspectPoer.camera)
  })
  await page.waitForSelector('main.ready')
  await page.screenshot({ path: out + '/restored.jpg' })
  assert.deepEqual(
    await page.evaluate(() =>
      ['frame', 'interactive'].map((name) => performance.getEntriesByName('garage:' + name).length),
    ),
    [1, 1],
  )
  assert.equal(page.workers().length, 0)
  await page.close()
  console.log('WebGL · пауза 2 с, ожидание нового кадра и продолжение', before)
}

try {
  await contextLoss()
  for (const layout of layouts) await input(layout)
  for (const slow of [false, true])
    for (const layout of layouts)
      for (const [id, lip, depth] of [
        ['poer', 0.242, 0.114],
        ['moskvich', 0.232, 0.107],
        ['kamaz', 0.321, 0.144],
        ['bus', 0.305, 0.149],
      ])
        await sequence(layout, id, lip, depth, slow)
  assert.ok(runs.some((r) => r.duration === 0.8))
  assert.deepEqual(errors, [])
} finally {
  writeFileSync(out + '/results.json', JSON.stringify({ runs, errors }, null, 2))
  await browser.close()
}
