// Оставляем камеру, свет, положение кузова и фон неподвижными.
// Двигаем только привязку отражения. Сравнение работает и при разном сглаживании.
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright'
import sharp from 'sharp'

const url = process.env.GARAGE_URL || 'http://127.0.0.1:5189/'
const out = process.env.GARAGE_QA_DIR || '.cache/qa/reflections'
mkdirSync(out, { recursive: true })
const browser = await chromium.launch({ channel: 'chrome' })
const errors = []
try {
  for (const [id, view] of Object.entries({
    moskvich: [-7, 4.2, 0.94, 26],
    kamaz: [-8, 3, 1.65, 36],
    bus: [-13.275, 4.2, 1.9, 42],
    moto: [-3.85, 1.95, 0.89, 29],
  })) {
    const page = await browser.newPage({ viewport: { width: 1024, height: 640 } })
    page.on('pageerror', (e) => errors.push(String(e)))
    page.on('console', (m) => {
      if (m.type() === 'error' || /WebGL: INVALID|GL_INVALID|Shader Error/.test(m.text()))
        errors.push(m.text())
    })
    await page.goto(url + '?qa&movie&start=' + (id === 'moto' ? 'poer' : id))
    await page.locator('main.ready').waitFor()
    if (id === 'moto') {
      await page.locator('[data-id=catalog]').click()
      await page.locator('button[data-car=moto]').click()
      await page.waitForFunction(() => !!inspectPoer.vehicles.moto)
      await page.evaluate(() => {
        for (let i = 0; i < 200; i++)
          inspectPoer.advance(0.1, { id: 'moto', park: false, name: 'drive' }, {})
      })
    }
    await page.locator('main.ready[data-car=' + id + ']').waitFor()
    const pictures = await page.evaluate((view) => {
      const { gl, scene, camera, roadScene } = inspectPoer
      const origin = roadScene.paintLight.mirrors.travelOrigin.value
      const old = origin.clone()
      const v = camera.clone(),
        [x, y, at, fov] = view
      v.position.set(x, y, 0)
      v.clearViewOffset()
      v.lookAt(0, at, 0)
      v.fov = fov
      v.updateProjectionMatrix()
      try {
        return [43, 49, 55, 43].map((s) => {
          origin.set(-3.75, s, old.z)
          gl.info.reset()
          gl.render(scene, v)
          return { png: gl.domElement.toDataURL(), calls: gl.info.render.calls }
        })
      } finally {
        origin.copy(old)
      }
    }, view)
    assert.equal(new Set(pictures.map((p) => p.calls)).size, 1)
    const images = []
    for (const [i, p] of pictures.entries()) {
      const png = Buffer.from(p.png.split(',')[1], 'base64')
      writeFileSync(out + '/' + id + '-' + i + '.png', png)
      images.push(await sharp(png).removeAlpha().raw().toBuffer())
    }
    // Для контроля движения исключаем периметр и отбрасываем шум в младших битах.
    function changes(a, b, threshold = 5) {
      let count = 0
      for (let y = 160; y < 480; y++)
        for (let x = 165; x < 859; x++) {
          const i = (y * 1024 + x) * 3
          if (
            Math.max(
              Math.abs(a[i] - b[i]),
              Math.abs(a[i + 1] - b[i + 1]),
              Math.abs(a[i + 2] - b[i + 2]),
            ) > threshold
          )
            count++
        }
      return count
    }
    const moving = changes(images[0], images[1])
    const repeat = changes(images[0], images[3])
    // В отражённой полосе прежде были сотни пикселей с перепадом >40
    // уровней. Оставляем запас на различия фильтрации между видеокартами.
    const strong = changes(images[0], images[1], 40)
    console.log(id, { moving, repeat, strong, calls: pictures[0].calls })
    assert.ok(strong < 70, id + ' · разметка отражается как в зеркале')
    assert.ok(
      moving > 100 && repeat <= moving * 0.01,
      id + ' · отражение не движется или не повторяется',
    )
    await page.close()
  }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
