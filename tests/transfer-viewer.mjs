import { chromium } from 'playwright'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { once } from 'node:events'
import assert from 'node:assert/strict'
import { serve } from './bench/server.mjs'

const dir = process.env.GARAGE_QA_DIR || '.cache/qa/transfer'
mkdirSync(dir, { recursive: true })
const server = serve(resolve('dist')).listen(0, '127.0.0.1')
await once(server, 'listening')
const url = 'http://127.0.0.1:' + server.address().port + '/'
const errors = []
let browser
try {
  browser = await chromium.launch({
    channel: 'chrome',
    args: ['--enable-gpu', '--use-angle=metal'],
  })
  for (const [source, id, width, dark] of [
    ['poer', 'poer', 1366, false],
    ['bus', 'velo', 320, false],
    ['bus', 'kater', 390, true],
  ]) {
    const page = await browser.newPage({ viewport: { width, height: width < 500 ? 844 : 820 } })
    page.on('pageerror', (e) => errors.push(String(e)))
    page.on('console', (m) => {
      if (m.type() === 'error' || /GL_INVALID|WebGL: INVALID/.test(m.text())) errors.push(m.text())
    })
    await page.goto(url + '?qa&movie&start=' + source + (dark ? '&night=1&rain=1' : ''))
    await page.locator('main.ready[data-car=' + source + '][data-mode=drive]').waitFor()
    if (source !== id) {
      await page.locator('[data-id=catalog]').click()
      await page.locator('button[data-car=' + id + ']').click()
      await page.waitForFunction((id) => !!inspectPoer.vehicles[id], id)
    } else await page.locator('[data-id=trip]').click()
    const samples = await page.evaluate(checkCut, { id, park: source === id })
    for (const { time, image, ...result } of samples) {
      writeFileSync(
        dir + '/' + id + '-' + time + '.jpg',
        Buffer.from(image.split(',')[1], 'base64'),
      )
      console.log(id, time, result)
      assert.equal(result.speed, 80)
      if (Math.abs(time) === 220) continue
      assert.equal(result.calls, 1)
      if (Math.abs(time) < 50) {
        assert.equal(result.leaks, 0)
        assert.ok(result.light > 25)
      } else assert.ok(result.soft > 0.02 && result.leaks > 0.1 && result.leaks < 0.9)
    }
    await page.close()
  }
  assert.deepEqual(errors, [])
} finally {
  if (errors.length) console.error(errors)
  await browser?.close()
  server.close()
}

// Сравниваем всю площадь основного кадра с той же опорой на белом.
// Дополнительную текстуру не создаём, читаем буфер сразу после отрисовки.
function checkCut({ id, park }) {
  const { gl, scene, camera, sim, advance } = inspectPoer
  const post = scene.getObjectByName('Опора портала')
  const gpu = gl.getContext()
  const { drawingBufferWidth: w, drawingBufferHeight: h } = gpu
  const req = { id, park, name: park ? 'home' : 'drive' }
  const pixels = () => {
    const p = new Uint8Array(w * h * 4)
    gl.render(scene, camera)
    gpu.readPixels(0, 0, w, h, gpu.RGBA, gpu.UNSIGNED_BYTE, p)
    return p
  }
  advance(0, req, {})
  let elapsed = 0,
    moved = 0
  const cut = id === 'kater' ? 2.33 : 1.12
  const samples = []
  for (const time of [-220, -120, -44, 0, 44, 120, 220]) {
    const target = cut + time / 1000
    const dt = target - elapsed
    const s = () => (sim.origin ?? sim.road).s
    const before = s()
    advance(dt, req, {})
    if (Math.abs(s() - before - (dt * 80) / 3.6) > 1) moved++
    if (moved !== Number(time >= 0)) throw Error('Перенос фона вне стыка')
    elapsed = target
    const original = pixels()
    const image = gl.domElement.toDataURL('image/jpeg', 0.94)
    const speed = +document.getElementById('speed').textContent
    if (Math.abs(time) === 220) {
      if (post.visible) throw Error('Опора осталась в кадре')
      samples.push({ time, image, speed })
      continue
    }
    const calls = gl.info.render.calls
    post.visible = false
    gl.render(scene, camera)
    const cost = calls - gl.info.render.calls
    post.visible = true
    const others = scene.children.filter((o) => o !== post && o.visible)
    const color = gl.getClearColor(scene.children.find((o) => o.isLight).color.clone()),
      alpha = gl.getClearAlpha()
    others.forEach((o) => {
      o.visible = false
    })
    gl.setClearColor(0xffffff, 1)
    const white = pixels()
    gl.setClearColor(0x000000, 1)
    const black = pixels()
    gl.setClearColor(color, alpha)
    others.forEach((o) => {
      o.visible = true
    })
    let leaks = 0,
      soft = 0,
      light = 0
    for (let i = 0; i < original.length; i += 4) {
      const delta = white[i + 1] - black[i + 1]
      if (
        delta > 0 ||
        white[i] !== black[i] ||
        white[i + 2] !== black[i + 2] ||
        original[i] !== white[i] ||
        original[i + 1] !== white[i + 1] ||
        original[i + 2] !== white[i + 2]
      )
        leaks++
      if (delta > 10 && delta < 245) soft++
      light += original[i + 1]
    }
    samples.push({
      time,
      image,
      calls: cost,
      speed,
      leaks: leaks / (w * h),
      soft: soft / (w * h),
      light: light / (w * h),
    })
  }
  return samples
}
