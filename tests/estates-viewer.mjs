import { chromium } from 'playwright'
import { mkdirSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const dir = process.env.GARAGE_QA_DIR || '.cache/qa/estates'
const url = process.env.GARAGE_URL || 'http://127.0.0.1:5189/'
mkdirSync(dir, { recursive: true })
const chrome = await chromium.launch({
  channel: 'chrome',
  args: ['--enable-gpu', '--use-angle=metal'],
})
const page = await chrome.newPage({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
})
const errors = [],
  poses = []
page.on('pageerror', (e) => {
  console.error(e)
  errors.push(String(e))
})
page.on('console', (m) => {
  if (m.type() === 'error' || /WebGL: INVALID|GL_INVALID_/.test(m.text())) {
    console.error(m.text())
    errors.push(m.text())
  }
})
try {
  await page.addInitScript(() => {
    let seed = 2206001
    Math.random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  })
  await page.goto(url + '?qa&movie&start=poer')
  await page.locator('main.ready').waitFor({ timeout: 45000 })
  console.log(chrome.version())
  async function change(night, rain, t = 12) {
    const was = await page.evaluate(() => inspectPoer.environment.target)
    const hit = (id) => page.locator('[data-id=' + id + ']').tap()
    if (was.night !== night) await hit('night')
    if (was.rain !== rain) {
      await hit('options')
      await hit('rain')
      await page.keyboard.press('Escape')
    }
    await page.waitForFunction(
      ([n, r]) =>
        inspectPoer.environment.target.night === n && inspectPoer.environment.target.rain === r,
      [night, rain],
    )
    await page.evaluate((t) => inspectPoer.environment.advance(t), t)
  }
  async function shot(name, view) {
    const { pixels, ...pose } = await page.evaluate((view) => {
      const { advance, scene, sim, camera, roadScene, gl, environment, rig } = inspectPoer
      advance(0, { id: 'poer', name: 'drive', park: false }, {})
      const cam = camera.clone()
      if (view) {
        const [x, s, y, dx, ty, dz, fov] = view
        roadScene.update(s, x, 0, undefined, 5)
        rig.root.visible = false
        cam.position.set(0, y, 0)
        cam.lookAt(dx, ty, dz)
        cam.fov = fov
        cam.clearViewOffset()
        cam.updateMatrixWorld()
      }
      gl.info.reset()
      gl.render(scene, cam)
      const pose = {
        s: view?.[1] ?? sim.road.s,
        view,
        phase: environment.light.phase,
        rain: environment.weather.rain,
        eye: cam.position.toArray(),
        rot: cam.quaternion.toArray(),
        exposure: gl.toneMappingExposure,
        calls: gl.info.render.calls,
        tris: gl.info.render.triangles,
        pixels: gl.domElement.toDataURL('image/png'),
      }
      if (view) {
        rig.root.visible = true
        roadScene.update(sim.road.s, sim.road.x, sim.road.speed)
      }
      return pose
    }, view)
    poses.push({ name, ...pose })
    writeFileSync(dir + '/' + name + '.png', Buffer.from(pixels.split(',')[1], 'base64'))
    console.log(name, pose.calls, pose.tris)
  }
  // Проверяем дом на исходной камере. Вырезка внутри верхних этажей,
  // вдали от границы с небом, деревьев и опоры.
  function inspectFacade() {
    const { scene, gl, camera, roadScene, sim } = inspectPoer
    const ctx = gl.getContext()
    const w = ctx.drawingBufferWidth,
      h = ctx.drawingBufferHeight
    const x = Math.round(w * 0.255),
      y = Math.round(h * 0.238)
    const width = Math.round(w * 0.15),
      height = Math.round(h * 0.046)
    const buf = new Uint8Array(width * height * 4)
    const samples = []
    for (let i = 0; i <= 24; i++) {
      roadScene.update(sim.road.s + i * 0.17, sim.road.x)
      gl.render(scene, camera)
      ctx.readPixels(x, h - y - height, width, height, ctx.RGBA, ctx.UNSIGNED_BYTE, buf)
      const red = [],
        blue = []
      for (let j = 0; j < buf.length; j += 4) {
        red.push(buf[j])
        blue.push(buf[j + 2])
      }
      red.sort((a, b) => a - b)
      blue.sort((a, b) => a - b)
      const q = (p) => red[Math.floor(p * red.length)]
      samples.push({
        mid: q(0.5),
        blue: blue[blue.length >> 1],
        bright: q(0.98) - q(0.5),
        mean: red.reduce((a, b) => a + b) / red.length,
      })
    }
    roadScene.update(sim.road.s, sim.road.x)
    return samples
  }

  // Изолируем только жилые дома плиты 1 с небом. Камера следует за плитой,
  // поэтому видно именно затухание, без изменения масштаба и проекции.
  function tileFade() {
    const { scene, camera, gl, roadScene, sim } = inspectPoer
    const tile = roadScene.sections[1].part
    const cam = camera.clone()
    cam.layers.set(30)
    const objects = [
      scene.getObjectByName('Небо'),
      ...tile.children.filter((o) => o.material?.name.startsWith('Жилые дома')),
    ]
    for (const o of objects) o.layers.enable(30)
    const ctx = gl.getContext(),
      w = ctx.drawingBufferWidth,
      h = ctx.drawingBufferHeight
    function frame(z) {
      roadScene.update(tile.userData.sector.crossing + z, 0)
      cam.position.set(0, 3, z - 206)
      cam.lookAt(-125, 24, z + 64)
      cam.fov = 27
      cam.clearViewOffset()
      cam.updateMatrixWorld()
      gl.render(scene, cam)
      const pixels = new Uint8Array(4 * 192 * 320)
      ctx.readPixels((w >> 1) - 96, (h >> 1) - 160, 192, 320, ctx.RGBA, ctx.UNSIGNED_BYTE, pixels)
      return pixels
    }
    try {
      const sky = frame(366)
      return [280, 300, 320, 340, 355, 365.99].map((z) => {
        const image = frame(z)
        let delta = 0
        for (let i = 0; i < sky.length; i++) delta += Math.abs(image[i] - sky[i])
        return delta / sky.length
      })
    } finally {
      for (const o of objects) o.layers.disable(30)
      roadScene.update(sim.road.s, sim.road.x)
    }
  }
  for (const s of [47, 422]) {
    await page.evaluate((s) => {
      const { advance, sim, focus } = inspectPoer
      advance((s - sim.road.s) / sim.road.speed, { id: 'poer', name: 'drive', park: false }, {})
      focus('drive')
    }, s)
    for (const [kind, n, r, t] of [
      ['day', false, false],
      ['sunset', true, false, 4],
      ['night', true, false],
      ['wet', true, true],
      ['rain', false, true],
    ]) {
      await change(n, r, t)
      await shot(kind + s)
      if (s === 422 && ['night', 'wet'].includes(kind)) {
        const series = await page.evaluate(inspectFacade)
        console.log(kind, series[0])
        for (const [i, p] of series.entries()) {
          assert.ok(p.bright > 13 && p.bright < 110 && p.blue > p.mid + 20, JSON.stringify(p))
          if (i) assert.ok(Math.abs(p.mean - series[i - 1].mean) < 2, 'Скачок яркости фасада')
        }
        const fade = await page.evaluate(tileFade)
        writeFileSync(dir + '/' + kind + '-checks.json', JSON.stringify({ series, fade }, null, 2))
        console.log('Затухание', fade)
        assert.ok(fade[0] > 1 && fade.at(-1) < 0.05)
        for (let i = 1; i < fade.length; i++) assert.ok(fade[i] < fade[i - 1])
      }
      await shot(
        kind + '-aim' + s,
        s === 47 ? [0, 47, 3, 132, 22, 112, 42] : [7, 422, 3, -135, 27, 269, 25],
      )
      await shot(
        kind + '-river' + s,
        s === 47 ? [-45, 1080, -4, -83, 18, -65, 67] : [65, 1080, -4, 65, 21, -151, 54],
      )
    }
    await change(false, false)
  }
  writeFileSync(dir + '/poses.json', JSON.stringify(poses, null, 2))
  assert.deepEqual(errors, [])
} finally {
  await chrome.close()
}
