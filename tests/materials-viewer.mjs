import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright'
import sharp from 'sharp'

const url = process.env.GARAGE_URL || 'http://127.0.0.1:5189/'
const out = process.env.GARAGE_QA_DIR || '.cache/qa/materials'
const viewport = { width: 1024, height: 640 }
mkdirSync(out, { recursive: true })

// Одинаковые участки во всех состояниях. Отбор по зелёному в мокром
// кадре отбросил бы самый яркий участок отражения на крыше кабины.
async function measure(image) {
  const { data, info } = await sharp(image)
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })
  assert.equal(info.width, viewport.width)
  assert.equal(info.height, viewport.height)
  function region(x, y, w, h) {
    const values = []
    let green = 0
    for (let j = y; j < y + h; j++) {
      for (let i = x; i < x + w; i++) {
        const k = (j * info.width + i) * info.channels
        const r = data[k],
          g = data[k + 1],
          b = data[k + 2]
        values.push(0.2126 * r + 0.7152 * g + 0.0722 * b)
        if (g > Math.max(r, b) + 15) green++
      }
    }
    values.sort((a, b) => a - b)
    const at = (p) => Math.round(values[Math.floor(p * values.length)])
    return { median: at(0.5), p95: at(0.95), green: +(green / values.length).toFixed(3) }
  }
  const box = region(270, 239, 125, 49)
  const lettering = region(289, 198, 130, 31)
  const roof = region(683, 235, 121, 12)
  return {
    side: box.median,
    green: box.green,
    ink: lettering.p95,
    roof: roof.median,
    peak: roof.p95,
  }
}

function check(frames) {
  for (const [name, f] of Object.entries(frames)) {
    assert.ok(f.green > 0.6, name + ' · потерян зелёный борт кунга')
    assert.ok(f.ink > f.side + 30, name + ' · надпись сливается с бортом')
  }
  const { day, bridge, dusk, night, gap, wet, wetGap, before, gloss, drying, dry, rain } = frames
  assert.deepEqual([day.phase, bridge.phase, dusk.phase, night.phase], [0, 0, 0.5, 1])
  assert.deepEqual([rain.phase, rain.wet, rain.rain], [0, 1, 1])
  assert.deepEqual([gap.wet, night.wet, wetGap.wet, wet.wet], [0, 0, 1, 1])
  assert.deepEqual(
    [before, gloss, drying, dry].map((f) => f.wet),
    [0, 1, 0.5, 0],
  )
  assert.ok(
    [before, gloss, drying, dry].every((f) => f.phase === 1),
    'Высыхание должно идти ночью',
  )
  assert.ok(day.side > rain.side + 12, 'Нет реакции борта на дневную облачность')
  assert.ok(day.side > bridge.side + 12, 'Нет тени от парного пролёта на 432 м')
  assert.ok(day.side > dusk.side && dusk.side > night.side, 'Яркость борта на закате')
  for (const [label, dark, lit] of [
    ['Сухо', gap, night],
    ['Дождь', wetGap, wet],
  ]) {
    assert.ok(dark.side < day.side * 0.45, label + ' · слишком светло между фонарями')
    assert.ok(lit.side > dark.side + 10, label + ' · пропал свет фонаря на борту')
  }
  // На 93 м пик должен выделяться и на самой крыше, и относительно
  // соседней позиции. Ослабление проверяем при том же свете и ракурсе.
  assert.ok(gloss.peak > Math.max(gloss.roof, wet.peak) + 25, 'Нет локального блика на крыше')
  assert.ok(gloss.peak > drying.peak + 12 && drying.peak > dry.peak + 12, 'Блик не гаснет плавно')
  for (const key of ['side', 'roof', 'peak']) {
    assert.ok(Math.abs(dry[key] - before[key]) <= 5, 'Через 12 с остался мокрый слой · ' + key)
  }
}

const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--enable-gpu', '--use-angle=metal'],
})
try {
  const page = await browser.newPage({ viewport, deviceScaleFactor: 1 })
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => {
    if (m.type() === 'error' || /WebGL: INVALID|GL_INVALID_/.test(m.text())) errors.push(m.text())
  })
  await page.goto(url + '?qa&movie&start=kamaz')
  await page.locator('main.ready[data-car=kamaz]').waitFor()
  const button = (id) => page.locator('[data-id=' + id + ']')
  async function toggle(key, on) {
    if (key === 'rain') await button('options').click()
    await button(key).click()
    if (key === 'rain') await page.keyboard.press('Escape')
    await page.waitForFunction(([key, on]) => inspectPoer.environment.target[key] === on, [key, on])
  }

  const frames = {}
  async function shot(name, s, dt = 0) {
    const { png, ...state } = await page.evaluate(
      ({ s, dt }) => {
        const { camera, gl, scene, environment, roadScene } = inspectPoer
        if (dt) environment.advance(dt)
        roadScene.update(s, -3.75, 0)
        const view = camera.clone()
        view.position.set(7.8, 3.8, -6.8)
        view.lookAt(0, 1.77, 0)
        view.fov = 33
        view.clearViewOffset()
        view.updateProjectionMatrix()
        // Убираем только летящие капли, не трогаем материал и влажность.
        const rain = scene.getObjectByName('Дождь')
        const visible = rain.visible
        rain.visible = false
        gl.render(scene, view)
        rain.visible = visible
        return {
          png: gl.domElement.toDataURL(),
          phase: environment.light.phase,
          ...environment.weather,
        }
      },
      { s, dt },
    )
    const image = Buffer.from(png.split(',')[1], 'base64')
    writeFileSync(out + '/kamaz-' + name + '.png', image)
    frames[name] = { s, ...state, ...(await measure(image)) }
  }
  await shot('day', 86)
  await toggle('night', true)
  await shot('dusk', 86, 4)
  await shot('night', 86, 4)
  await shot('gap', 66)
  await shot('before', 93)
  await toggle('rain', true)
  await shot('wet', 86, 6)
  await shot('wetGap', 66)
  await shot('gloss', 93)
  await toggle('rain', false)
  await shot('drying', 93, 6)
  await shot('dry', 93, 6)
  await toggle('night', false)
  // Дальний сектор оставляем напоследок. Выбор обочины зависит от
  // предыдущей позиции и меняет набор фонарей на первом участке.
  await shot('bridge', 432, 8)
  await toggle('rain', true)
  await shot('rain', 86, 6)
  writeFileSync(out + '/materials.json', JSON.stringify(frames, null, 2))
  console.table(frames)
  assert.deepEqual(errors, [])
  check(frames)

  // Первая ночная карта отражений захватывается у велостанции.
  // Дефект нормалей здесь давал чёрный цвет даже на удалённых материалах.
  await page.goto(url + '?qa&movie&start=poer')
  await page.locator('main.ready[data-car=poer]').waitFor()
  await button('catalog').click()
  await page.locator('button[data-car=velo]').click()
  await page.waitForFunction(() => !!inspectPoer.vehicles.velo)
  await page.evaluate(() => {
    const { sim, advance } = inspectPoer
    for (let i = 0; i < 240 && sim.current !== 'velo'; i++)
      advance(0.1, { id: 'velo', park: false, name: 'drive' }, {})
  })
  await page.locator('main.ready[data-car=velo]').waitFor()
  for (const key of ['night', 'rain']) {
    await toggle(key, true)
    const png = await page.evaluate(() => {
      const { environment, gl, scene, camera } = inspectPoer
      environment.advance(9)
      gl.render(scene, camera)
      return gl.domElement.toDataURL()
    })
    const image = Buffer.from(png.split(',')[1], 'base64')
    writeFileSync(out + '/velo-' + key + '.png', image)
    const rgb = await sharp(image).removeAlpha().raw().toBuffer()
    let black = 0
    for (let i = 0; i < rgb.length; i += 3) if (rgb[i] + rgb[i + 1] + rgb[i + 2] === 0) black++
    assert.ok(black < 0.01 * viewport.width * viewport.height, key + ' · чёрных пикселей ' + black)
  }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
