import { chromium } from 'playwright'
import { mkdirSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { bridge } from '../src/world/river.ts'
import { wakeStill } from '../src/camera/wake.ts'

const dir = process.env.GARAGE_QA_DIR || '.cache/qa/water'
const url = process.env.GARAGE_URL || 'http://127.0.0.1:5189/'
mkdirSync(dir, { recursive: true })
const chrome = await chromium.launch({
  channel: 'chrome',
  args: ['--enable-gpu', '--use-angle=metal'],
})
const errors = []

function inspect({ bridge, withWake, night }) {
  const { preview, roadScene, gl, camera, scene } = inspectPoer
  const mesh = roadScene.world.getObjectByName('Река')
  const { seconds, dusk, atlas, ripples } = mesh.material.uniforms
  const trail = roadScene.wake?.mesh
  const check = (ok, message) => {
    if (!ok) throw Error(message)
  }
  check(!!trail === withWake && dusk.value === Number(night), 'Режим воды')
  const draw = () => {
    const before = gl.info.render.frame
    gl.render(scene, camera)
    check(gl.info.render.frame === before + 1, 'Дополнительный проход')
    return gl.info.render.calls
  }
  const memory = () =>
    JSON.stringify([gl.info.memory.geometries, gl.info.memory.textures, gl.info.programs.length])
  const pixels = () => {
    draw()
    return gl.domElement.toDataURL('image/jpeg', 0.96)
  }
  const moments = withWake ? [0, 2, 6, 7.5, 9, 10, 12, 15] : [5, 7, 9, 11, 16, 19, 22, 25]
  const frames = []
  for (const time of moments) {
    preview.seek(time)
    check(seconds.value === time, 'Привязка времени')
    const calls = draw()
    if (trail) {
      check(trail.visible === (time > 0 && time < 15), 'Видимость кильватера')
      check((preview.stern.speed === 0) === time >= 10, 'Торможение')
      if (trail.visible) {
        trail.visible = false
        check(draw() === calls - 1, 'Стоимость следа')
        const off = pixels()
        trail.visible = true
        check(pixels() !== off, 'Пустой след')
      }
    }
    frames.push({ time, calls, triangles: gl.info.render.triangles, speed: preview.stern?.speed })
  }
  const refTime = withWake ? 7.5 : 7
  preview.seek(refTime)
  const still = pixels()
  seconds.value += 0.5
  check(pixels() !== still, 'Нет движения ряби в неподвижной камере')
  preview.seek(refTime)
  check(pixels() === still, 'Неточный seek')
  const initial = memory()
  for (let i = 0; i < 24; i++) {
    roadScene.update(bridge.s + 648, 0, 0, undefined, 555)
    check(!mesh.parent.visible && seconds.value === refTime, 'Обновление невидимой воды')
    preview.seek(preview.duration)
    draw()
    preview.seek(0)
    check(!trail?.visible, 'Сброс')
    draw()
    preview.seek(refTime)
    draw()
  }
  check(initial === memory(), 'Рост ресурсов')
  check(pixels() === still, 'Повтор не совпал')
  // Отсоединяем сцену в конце замера. Текстуры воды принадлежат маршруту.
  const resources = [mesh.geometry, mesh.material, atlas.value, ripples.value]
  if (trail) resources.push(trail.geometry, trail.material, trail.material.uniforms.map.value)
  let released = 0
  for (const item of resources) item.addEventListener('dispose', () => released++)
  roadScene.world.removeFromParent()
  roadScene.dispose()
  check(released === resources.length, 'Освобождение воды')
  return { frames, initial, released }
}

try {
  for (const portrait of [false, true]) {
    const page = await chrome.newPage(
      portrait
        ? {
            viewport: { width: 390, height: 844 },
            isMobile: true,
            hasTouch: true,
            deviceScaleFactor: 2,
          }
        : { viewport: { width: 1366, height: 820 } },
    )
    page.on('pageerror', (e) => errors.push(String(e)))
    page.on('console', (m) => {
      if (m.type() === 'error' || /WebGL: INVALID|GL_INVALID_/.test(m.text())) errors.push(m.text())
    })
    let loads = 0
    page.on('request', (req) => {
      if (/\/wake-[\w-]+\.webp/.test(req.url())) loads++
    })
    await page.exposeFunction('save', (name, data) =>
      writeFileSync(dir + '/' + name + '.jpg', Buffer.from(data.split(',')[1], 'base64')),
    )
    for (const withWake of [false, true])
      for (const night of [false, true]) {
        const prefix =
          (portrait ? 'portrait' : 'wide') +
          (night ? '-night' : '-day') +
          (withWake ? '-wake' : '-river')
        const link = url + '?qa&river' + (withWake ? '&wake' : '') + (night ? '&night' : '')
        await page.goto(link + '&movie')
        await page.locator('main.ready').waitFor()
        if (!withWake) assert.equal(loads, 0)
        await page.evaluate(
          async ({ prefix, withWake }) => {
            const { preview, gl, camera, scene } = inspectPoer
            for (const t of withWake ? [0, 2, 4, 6, 7.5, 9, 10, 11, 12, 15] : [7, 11, 22]) {
              preview.seek(t)
              gl.render(scene, camera)
              await window.save(prefix + '-' + t, gl.domElement.toDataURL('image/jpeg', 0.97))
            }
          },
          { prefix, withWake },
        )
        const before = await page.evaluate(() => inspectPoer.preview.time)
        await page.waitForTimeout(140)
        assert.equal(await page.evaluate(() => inspectPoer.preview.time), before)
        const report = await page.evaluate(inspect, { bridge, withWake, night })
        writeFileSync(dir + '/' + prefix + '.json', JSON.stringify(report))
        console.log(prefix, report.initial, report.released)
      }
    assert.ok(loads > 0)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto(url + '?qa&river&wake')
    await page.locator('main.ready').waitFor()
    await page.waitForTimeout(300)
    assert.equal(await page.evaluate(() => inspectPoer.preview.time), wakeStill)
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await page.waitForFunction((t) => inspectPoer.preview.time > t + 0.12, wakeStill)
    await page.close()
  }
  assert.deepEqual(errors, [])
} finally {
  await chrome.close()
}
