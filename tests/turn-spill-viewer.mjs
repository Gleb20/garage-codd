import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright'

const out = process.env.GARAGE_QA_DIR || '.cache/qa/turn-spill'
const url = process.env.GARAGE_URL || 'http://127.0.0.1:5189/'
mkdirSync(out, { recursive: true })
const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--enable-gpu', '--use-angle=metal'],
})
const errors = []
try {
  const page = await browser.newPage({ viewport: { width: 960, height: 600 } })
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error' || /WebGL: INVALID|GL_INVALID_/.test(m.text())) errors.push(m.text())
  })
  await page.exposeFunction('save', (name, image) =>
    writeFileSync(out + '/' + name + '.jpg', Buffer.from(image.split(',')[1], 'base64')),
  )
  for (const light of ['day', 'night', 'wet']) {
    await page.goto(
      url +
        '?qa&movie&start=poer&night=' +
        Number(light !== 'day') +
        '&rain=' +
        Number(light === 'wet'),
    )
    await page.locator('main.ready').waitFor()
    const rows = await page.evaluate(check, light)
    console.log(light, rows)
    for (const [label, near, opposite, reflection] of rows) {
      const description = light + ' ' + label
      assert.ok(light === 'day' ? near === 0 : near > 15, description + ' у фонаря')
      assert.equal(opposite, 0, description + ' на другом борту')
      assert.ok(light === 'wet' ? reflection > 10 : reflection < 4, description + ' в отражении')
    }
  }
  assert.deepEqual(errors, [])
} finally {
  if (errors.length) console.error(errors)
  await browser.close()
}

// Сравнение при неподвижной сцене. Первый кадр получает свет от симуляции,
// затем гасим только указатель и повторяем кадр без сдвига камеры и дождя.
async function check(light) {
  const { rig, scene, camera, advance, gl, sim, roadScene, vehicles } = inspectPoer
  const road = sim.road
  const drive = { id: 'poer', park: false, name: 'drive' }
  const park = { id: 'poer', park: true, name: 'home' }
  const gpu = gl.getContext()
  const view = camera.clone()
  view.clearViewOffset()
  view.fov = 39
  view.updateProjectionMatrix()
  const rows = []
  function rgb(point) {
    const p = point.clone().project(view)
    if (Math.max(Math.abs(p.x), Math.abs(p.y)) > 0.98) throw Error('Проба вне кадра')
    const data = new Uint8Array(9 * 9 * 4)
    gpu.readPixels(
      Math.floor(((p.x + 1) * gpu.drawingBufferWidth) / 2) - 4,
      Math.floor(((p.y + 1) * gpu.drawingBufferHeight) / 2) - 4,
      9,
      9,
      gpu.RGBA,
      gpu.UNSIGNED_BYTE,
      data,
    )
    return [0, 1, 2].map((channel) => {
      let sum = 0
      for (let i = channel; i < data.length; i += 4) sum += data[i]
      return sum / 81
    })
  }
  async function capture(label, req, elapsed, lateral = 1.6) {
    advance(elapsed - road.elapsed, req, {})
    const side = road.indicator
    const sign = side === 'right' ? 1 : -1
    for (const end of ['front', 'rear']) {
      const dir = end === 'front' ? -1 : 1
      const lamp = rig.root.getObjectByName('Indicator_' + end + '_' + side)
      if (!lamp.visible) throw Error('Погашен ' + lamp.name)
      const point = lamp.getWorldPosition(camera.position.clone())
      const offset = (x, y, z) =>
        point
          .clone()
          .set(x * sign, y, z * dir)
          .applyQuaternion(rig.root.quaternion)
      const foot = point.clone().setY(-0.006)
      view.position.copy(foot).add(offset(lateral, 1.58, 6.6))
      view.lookAt(foot.clone().add(offset(-0.69, 0.55, 0.3)))
      const near = foot.clone().add(offset(0.36, 0, 0.62))
      const opposite = foot.clone().add(offset(-2, 0, 0.62))
      const reflection = foot
        .clone()
        .lerp(view.position, (point.y + 0.006) / (point.y + 0.006 + 1.58))
        .setY(-0.006)
      function sample() {
        gl.render(scene, view)
        return [near, opposite, reflection].map(rgb).flat()
      }
      const on = sample()
      const name = label + '-' + end
      await window.save(light + '-' + name, gl.domElement.toDataURL('image/jpeg', 0.95))
      rig.indicate(null)
      roadScene.lightCars(vehicles)
      const off = sample()
      const delta = on.map((v, i) => Math.round(v - off[i]))
      const [r, g, b] = delta
      if (light === 'night' && !(r > g && g > b + 8))
        throw Error('Цвет сухого отсвета ' + name + ' ' + [r, g, b])
      rows.push([name, r, Math.max(...delta.slice(3, 6).map(Math.abs)), delta[6]])
      advance(0, req, {})
    }
  }
  advance((324 - 149.1 - road.s) / road.speed, drive, {})
  advance(0, park, {})
  await capture('mkad-right', park, 0.92)
  await capture('ramp-right', park, 5.2)
  // С той же позы смотрим вдоль оси фары. Камера остаётся внутри отбойника.
  if (light === 'wet') await capture('ramp-rotate', park, 5.2, 0.05)
  advance(road.remaining, park, {})
  advance(0.5, drive, {})
  await capture('ramp-left', drive, 3.04)
  return rows
}
