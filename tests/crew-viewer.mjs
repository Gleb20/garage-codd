import { settleLight } from './settle-light.mjs'
import { chromium } from 'playwright'
import { mkdirSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import sharp from 'sharp'

const dir = process.env.GARAGE_QA_DIR || '.cache/qa/crew'
const url = process.env.GARAGE_URL || 'http://127.0.0.1:5189/'
const portrait = process.env.GARAGE_PORTRAIT === '1'
mkdirSync(dir, { recursive: true })
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--enable-gpu', '--use-angle=metal'],
})
const page = await browser.newPage(
  portrait
    ? {
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
        deviceScaleFactor: 2,
      }
    : { viewport: { width: 1366, height: 820 } },
)
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
page.on('console', (m) => {
  if (m.type() === 'error' || /WebGL: INVALID|GL_INVALID_/.test(m.text()))
    errors.push(m.text().slice(-1600))
})
const checks = []
await page.exposeFunction('save', async (name, frame, reference, bare) => {
  const rgb = (uri) => sharp(Buffer.from(uri.split(',')[1], 'base64')).removeAlpha()
  const image = rgb(frame)
  await image.jpeg({ quality: 95 }).toFile(dir + '/' + name + '.jpg')
  if (!reference) return
  const before = rgb(reference)
  await before.jpeg({ quality: 95 }).toFile(dir + '/' + name + '-empty.jpg')
  const a = await image.raw().toBuffer(),
    b = await before.raw().toBuffer()
  const raw = bare && (await rgb(bare).raw().toBuffer())
  let changed = 0,
    green = 0,
    bright = 0,
    glazed = 0
  for (let i = 0; i < a.length; i += 3) {
    if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) <= 8)
      continue
    changed++
    if (a[i + 1] - a[i] > 8 && a[i + 1] - a[i + 2] > 5) green++
    if (a[i + 1] >= 245) bright++
    if (
      raw &&
      Math.abs(a[i] - raw[i]) + Math.abs(a[i + 1] - raw[i + 1]) + Math.abs(a[i + 2] - raw[i + 2]) >
        30
    )
      glazed++
  }
  checks.push({ name, changed, green, bright, glazed: raw ? glazed : undefined })
})
try {
  await page.goto(url + '?qa&movie')
  await page.waitForSelector('main.ready', { timeout: 24000 })
  for (const id of ['poer', 'moskvich', 'kamaz', 'bus', 'moto']) {
    if (id !== 'poer') {
      await page.locator('[data-id=catalog]').click()
      await page.locator('button[data-car=' + id + ']').click()
      await page.waitForFunction((id) => !!inspectPoer.vehicles[id], id)
    }
    for (const night of [false, true]) {
      if ((await page.evaluate(() => inspectPoer.roadScene.night)) !== night) {
        await page.locator('button[data-id=night]').click()
        await settleLight(page, night)
      }
      await page.mouse.move(4, 4)
      await page.evaluate(capture, { id, night })
    }
  }
  writeFileSync(dir + '/pixels.json', JSON.stringify(checks, null, 2))
  assert.deepEqual(errors, [])
  assert.equal(checks.length, 90)
  for (const { name, changed, green, bright, glazed } of checks) {
    assert.ok(changed > 80 && green > changed * 0.12, name + ' · видимость водителя')
    assert.ok(bright < changed * 0.01, name + ' · пересвет')
    if (glazed !== undefined) assert.ok(glazed > changed * 0.75, name + ' · стекло поверх силуэта')
  }
  console.log(checks.length, 'пар кадров, оба режима света', portrait ? 'в портрете' : 'на ПК')
} finally {
  await browser.close()
}

async function capture({ id, night }) {
  const { scene, camera, advance, gl, sim, vehicles, focus } = inspectPoer
  const car = vehicles[id]
  const drive = { id, park: false, name: 'drive' }
  const park = { id, park: true, name: 'home' }
  if (sim.current !== id) for (let i = 0; i < 9; i++) advance(0.5, drive, {})
  advance(0, drive, {})
  focus('drive')
  const crew = car.root.getObjectByName('Driver')
  const glass = new Set()
  car.group.traverse((o) => {
    const m = o.material
    if (!m?.transparent || !m.visible) return
    const busGlass =
      id === 'bus' && ['MAN • Панорамное стекло', 'MAN • Стекло кабины'].includes(m.name)
    if (busGlass || ['Solar glass', 'Glass1.001'].includes(m.name)) glass.add(m)
  })
  if (!glass.size) throw Error(id + ' · не найдено стекло')
  const center = crew.position.clone()
  center.y += crew.scale.y * 0.53
  const cam = camera.clone()
  cam.clearViewOffset()
  const key = id + '-' + (night ? 'night' : 'day') + '-'
  function aim(x, y, z, fov, inside = false) {
    cam.position.copy(center)
    cam.position.x += x
    cam.position.y += y
    cam.position.z += z
    if (inside) cam.lookAt(center.x, center.y - 0.106, center.z - 0.19)
    else if (id === 'kamaz' && x < -1) cam.lookAt(center.x, center.y, center.z - 0.15)
    else cam.lookAt(center)
    cam.fov = fov * (cam.aspect < 1 ? (inside ? 1.51 : 1.62) : 1)
    cam.updateProjectionMatrix()
    return cam
  }
  async function snap(name, view, pair = false) {
    const render = () => {
      gl.render(scene, view)
      return gl.domElement.toDataURL()
    }
    const frame = render()
    let empty, bare
    if (pair) {
      if (!crew.visible) throw Error(id + ' · водитель пропал в движении')
      crew.visible = false
      empty = render()
      crew.visible = true
      // Третья экспозиция без тонировки нужна только для проверки композиции слоёв.
      if (id !== 'moto' && (name === 'front-straight' || name === 'side-straight')) {
        for (const pane of glass) pane.visible = false
        try {
          bare = render()
        } finally {
          for (const pane of glass) pane.visible = true
        }
      }
    }
    await window.save(key + name, frame, empty, bare)
  }
  for (const turn of [0, 1.12, id === 'moskvich' ? -2.45 : -2.8]) {
    const tag = turn === 0 ? 'straight' : turn > 0 ? 'turn' : 'cross'
    car.steer(turn / 15)
    await snap('drive-' + tag, camera, true)
    await snap('front-' + tag, aim(-0.33, 0.06, -2.15, 22), true)
    await snap('side-' + tag, aim(-1.75, -0.1, -0.48, 25), true)
    await snap('inside-' + tag, aim(id === 'kamaz' ? 0.91 : 0.73, 0.1, -0.23, 74, true))
  }
  car.steer(0)
  advance(0, park, {})
  advance(sim.road.remaining - 0.24, park, {})
  await snap('braking', aim(-1.75, -0.1, -0.48, 25))
  advance(sim.road.remaining, park, {})
  if (crew.visible || sim.road.speed) throw Error(id + ' · остановка')
  await snap('stop', aim(-1.75, -0.1, -0.48, 25))
  advance(0.24, drive, {})
  if (!crew.visible || sim.road.speed) throw Error(id + ' · посадка')
  await snap('return', aim(-1.75, -0.1, -0.48, 25))
  advance(0.24, drive, {})
  if (sim.road.mode !== 'leave' || !crew.visible) throw Error(id + ' · старт')
  await snap('ready', aim(-1.75, -0.1, -0.48, 25))
  const steps = Math.ceil(sim.road.remaining)
  for (let i = 0; i < steps; i++) advance(1, drive, {})
  if (sim.mode !== 'drive') throw Error(id + ' · незавершённый выезд')
}
