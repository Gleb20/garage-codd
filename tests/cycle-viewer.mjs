import { chromium } from 'playwright'
import { mkdirSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { parkBounds } from '../src/world/masks.ts'
import { block } from '../src/world/ring.ts'
import { cycleStation, cycleLength } from '../src/world/cycle.ts'
import { rideStart, rideEnd } from '../src/camera/cycle.ts'

const dir = process.env.GARAGE_QA_DIR || '.cache/qa/cycle'
const url = process.env.GARAGE_URL || 'http://127.0.0.1:5189/'
mkdirSync(dir, { recursive: true })
const chrome = await chromium.launch({
  channel: 'chrome',
  args: ['--enable-gpu', '--use-angle=metal'],
})
const errors = []

// Реальная камера в локальной системе машины. Сопоставляем с габаритами
// каждого экземпляра в фиксированной системе станции, включая кроны.
function survey({ station, start, end }) {
  const { roadScene, preview, camera, rig } = inspectPoer
  if (rig.root.visible) throw Error('В кадре осталась машина')
  const { world } = roadScene
  roadScene.update(station.s, 0)
  world.updateMatrixWorld(true)
  const park = world.getObjectByName('Велопарк ЦОДД')
  if (!park.parent.visible) throw Error('Станция скрыта')
  // Сумма площадей треугольников и ориентация обеих кромок полотна.
  const geo = park.getObjectByName('Велопетля').geometry
  const p = geo.attributes.position,
    uv = geo.attributes.uv,
    index = geo.index.array
  let area = 0,
    strip = 0
  for (let i = 0; i < index.length; i += 3) {
    const a = index[i],
      b = index[i + 1],
      c = index[i + 2]
    const normal =
      (p.getZ(b) - p.getZ(a)) * (p.getX(c) - p.getX(a)) -
      (p.getX(b) - p.getX(a)) * (p.getZ(c) - p.getZ(a))
    if (normal < 0) throw Error('Перевёрнутый треугольник парка')
    area += normal / 2
    if (uv.getX(a) >= 0) strip += normal / 2
  }
  const boxes = []
  const matrix = world.matrix.clone()
  world.traverseVisible((mesh) => {
    if (!mesh.isInstancedMesh) return
    const geo = mesh.geometry
    geo.computeBoundingBox()
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, matrix)
      const box = geo.boundingBox.clone().applyMatrix4(matrix.premultiply(mesh.matrixWorld))
      if (box.max.x >= -15 && box.min.x < 180 && box.min.z < 78 && box.max.z > -94) boxes.push(box)
    }
  })
  let view = Infinity,
    path = Infinity,
    roof = Infinity,
    apex = Infinity
  let frame = 0
  const point = camera.position.clone()
  const modes = new Set()
  for (; frame <= Math.ceil(preview.duration * 120); frame++) {
    const t = frame / 120
    const { road } = preview.seek(t)
    point.copy(camera.position)
    point.x += road.x
    point.z += station.s - road.s
    if (!park.parent.visible) throw Error('Исчез парк')
    const riding = t >= start && t <= end
    if (riding) modes.add(road.mode)
    const top = station.flight
    apex = Math.min(apex, Math.hypot(point.x - top.x, point.y - top.y, point.z))
    for (const { min: a, max: b } of boxes) {
      const x = Math.max(0, a.x - point.x, point.x - b.x)
      if (x <= view) {
        const y = Math.max(0, a.y - point.y, point.y - b.y)
        const z = Math.max(0, a.z - point.z, point.z - b.z)
        view = Math.min(view, Math.sqrt(x * x + y * y + z * z))
      }
      if (
        !riding &&
        point.x >= a.x &&
        point.x <= b.x &&
        point.z >= a.z &&
        point.z <= b.z &&
        b.y > 6 &&
        point.x > 58 &&
        point.x < 71
      )
        roof = Math.min(roof, point.y - b.y)
      if (!riding || a.y > 2.4 || b.y <= 0) continue
      const dx = Math.max(0, a.x - road.x, road.x - b.x)
      if (dx > path) continue
      const dz = Math.max(0, a.z - station.s + road.s, station.s - road.s - b.z)
      path = Math.min(path, Math.sqrt(dx * dx + dz * dz))
    }
  }
  const stop = preview.seek(end).road
  return {
    frame,
    area,
    strip,
    view,
    path,
    roof,
    apex,
    stop,
    modes: [...modes],
    boxes: boxes.length,
  }
}

async function run(mobile, night) {
  const viewport = mobile ? { width: 390, height: 844 } : { width: 1366, height: 820 }
  const page = await chrome.newPage({
    viewport,
    isMobile: mobile,
    hasTouch: mobile,
    deviceScaleFactor: mobile ? 2 : 1,
  })
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error' || /GL_INVALID|WebGL: INVALID/.test(m.text())) errors.push(m.text())
  })
  const params = '?qa&cycle' + (night ? '&night' : '')
  await page.goto(url + params + '&movie')
  await page.locator('main.ready').waitFor()
  const result = await page.evaluate(survey, {
    station: cycleStation,
    start: rideStart,
    end: rideEnd,
  })
  console.log(viewport.width, night, result)
  assert.ok(Math.abs(result.area - parkBounds.width * block) < 0.01)
  assert.ok(Math.abs(result.strip - 4.3 * cycleLength) < 0.2)
  assert.ok(Number.isFinite(result.roof))
  assert.ok(result.view > 0.25 && result.path > 2.15 && result.roof > 3 && result.apex < 0.15)
  assert.deepEqual(result.modes, ['park', 'leave', 'ride', 'enter'])
  assert.equal(result.stop.distance, cycleLength)
  assert.equal(result.stop.x, cycleStation.cycle.x)
  assert.equal(result.stop.s, cycleStation.s)
  const label = viewport.width + (night ? '-night' : '-day')
  for (const t of [0, 4.12, 6, rideStart, 19, 28, 44, 66, 79, rideEnd, rideEnd + 1.6]) {
    const data = await page.evaluate((t) => {
      const { preview, gl, camera, scene, roadScene } = inspectPoer
      preview.seek(t)
      gl.render(scene, camera)
      return { image: gl.domElement.toDataURL('image/jpeg', 0.95), night: roadScene.night }
    }, t)
    assert.equal(data.night, night)
    writeFileSync(
      dir + '/' + label + '-' + t.toFixed(2) + '.jpg',
      Buffer.from(data.image.split(',')[1], 'base64'),
    )
  }
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(url + params)
  await page.locator('main.ready').waitFor()
  const read = () => page.evaluate(() => inspectPoer.preview.time)
  const still = await read()
  assert.ok(still >= 6 && still < rideStart)
  await page.waitForTimeout(120)
  assert.equal(await read(), still)
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.waitForFunction((t) => inspectPoer.preview.time > t + 0.1, still)
  await page.evaluate(() => {
    const p = inspectPoer.preview
    p.seek(p.duration - 0.04)
  })
  await page.waitForFunction(() => inspectPoer.preview.time < 1)
  await page.close()
  writeFileSync(dir + '/' + label + '.json', JSON.stringify(result, null, 2))
}

try {
  for (const mobile of [false, true]) for (const night of [false, true]) await run(mobile, night)
  assert.deepEqual(errors, [])
} finally {
  await chrome.close()
}
