import { chromium } from 'playwright'
import { mkdirSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { bridge, berth } from '../src/world/river.ts'
import { riverStill } from '../src/camera/river.ts'
import { loop } from '../src/world/ring.ts'

const dir = process.env.GARAGE_QA_DIR || '.cache/qa/river'
const url = process.env.GARAGE_URL || 'http://127.0.0.1:5189/'
const chrome = await chromium.launch({
  channel: 'chrome',
  args: ['--enable-gpu', '--use-angle=metal'],
})
const errors = []
mkdirSync(dir, { recursive: true })

// В координатах моста, независимо от плавающего начала сцены.
function survey({ bridge, berth, loop }) {
  const { roadScene, preview, camera, rig } = inspectPoer
  if (rig.root.visible || document.querySelector('header,.actions'))
    throw Error('Включён интерфейс машины')
  const { world, update } = roadScene
  const matrix = world.matrix.clone()
  const tile = world.children.find((o) => o.userData.sector?.bridge)
  const river = tile.getObjectByName('Река')
  const land = world.getObjectByName('Земля')
  const road = tile.children.find((o) => o.receiveShadow && !o.isInstancedMesh)
  const water = river.geometry.attributes.position
  const triangles = river.geometry.index.array
  let area = 0
  for (let i = 0; i < triangles.length; i += 3) {
    const [a, b, c] = triangles.slice(i, i + 3)
    const normal =
      (water.getZ(b) - water.getZ(a)) * (water.getX(c) - water.getX(a)) -
      (water.getX(b) - water.getX(a)) * (water.getZ(c) - water.getZ(a))
    if (normal <= 0 || water.getY(a) !== bridge.waterY) throw Error('Разрыв плоскости воды')
    area += normal / 2
  }
  if (area < 960 * 14) throw Error('Площадь русла')
  // Для каждого поперечного сечения проверяем единый интервал от подошвы
  // до подошвы, без отдельных участков поверх судового хода.
  const rows = new Map()
  for (let i = 0; i < water.count; i++) {
    const x = water.getX(i)
    const z = rows.get(x) ?? []
    z.push(water.getZ(i))
    rows.set(x, z)
  }
  for (const [x, z] of rows) {
    const sorted = z.sort((a, b) => a - b)
    if (sorted[0] > -7 || sorted.at(-1) < 7 || sorted[3] !== 0 || sorted[4] !== 0)
      throw Error('Сужение воды ' + x)
  }
  for (const name of ['Набережные', 'Ростовская и гостиница Украина']) {
    const mesh = tile.getObjectByName(name)
    if (!mesh?.geometry.index) throw Error('Нет сетки ' + name)
    const p = mesh.geometry.attributes.position
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i),
        z = p.getZ(i)
      if (Math.abs(z) < 6.99 && p.getY(i) >= bridge.waterY) throw Error('Берег в русле')
      if (
        x >= berth.from &&
        x <= berth.to &&
        z >= berth.inner &&
        z < berth.shore &&
        p.getY(i) >= bridge.waterY
      )
        throw Error('Занята стоянка на воде')
    }
  }
  let clearance = Infinity,
    gap = Infinity,
    samples = 0
  const boxes = []
  for (const stops of [[], [972], [1188], [972, 1188]]) {
    update(bridge.s + 648, 0)
    update(bridge.s, 0)
    for (const stop of stops) update(bridge.s, 0, 0, stop)
    world.updateMatrixWorld(true)
    let depots = 0
    world.traverseVisible((mesh) => {
      if (mesh.name === 'Depot_Markings' && Math.abs(mesh.matrixWorld.elements[14]) < 120) depots++
      if (!mesh.isInstancedMesh) return
      const geo = mesh.geometry
      geo.computeBoundingBox()
      for (let i = 0; i < mesh.count; i++) {
        mesh.getMatrixAt(i, matrix)
        const box = geo.boundingBox.clone().applyMatrix4(matrix.premultiply(mesh.matrixWorld))
        const { min: a, max: b } = box
        if (a.z < 7 && b.z > -7 && a.y < 0) clearance = Math.min(clearance, a.y - bridge.waterY)
        if (a.z < berth.shore && b.z > berth.inner && a.x < berth.to && b.x > berth.from && a.y < 0)
          throw Error('Препятствие у пирса')
        if (!stops.length && a.x < 35 && b.x > -68 && a.z < 29 && b.z > -10) boxes.push(box)
      }
    })
    if (depots !== stops.length) throw Error('Временные обочины ' + stops)
    for (let s = bridge.s - 56; s <= loop + 30; s += 0.5) {
      update(s, 0)
      const z = s - bridge.s
      const p = land.geometry.attributes.position
      if (tile.position.z !== z || p.getZ(2) !== z - 30 || p.getZ(4) !== z + 30 || !tile.visible)
        throw Error('Смещение берегов')
      if (road.position.y !== bridge.y) throw Error('Высота шва')
      samples++
    }
  }
  if (clearance < 5.2 || clearance > 6) throw Error('Высота судового хода ' + clearance)
  update(bridge.s + 648, 0)
  const point = camera.position.clone()
  for (let i = 0; i <= preview.duration * 120; i++) {
    const { road } = preview.seek(i / 120)
    point.copy(camera.position)
    point.x += road.x
    point.z += bridge.s - road.s
    for (const box of boxes) {
      if (box.min.x > point.x + gap || box.max.x < point.x - gap) continue
      gap = Math.min(gap, box.distanceToPoint(point))
      if (gap < 0.24) throw Error('Камера ' + i / 120 + ' ' + JSON.stringify({ box, point }))
    }
  }
  return { area, clearance, gap, samples, boxes: boxes.length }
}

try {
  for (const portrait of [false, true]) {
    const page = await chrome.newPage(
      portrait
        ? {
            viewport: { width: 390, height: 844 },
            deviceScaleFactor: 2,
            isMobile: true,
            hasTouch: true,
          }
        : { viewport: { width: 1366, height: 820 } },
    )
    page.on('pageerror', (e) => errors.push(String(e)))
    page.on('console', (m) => {
      if (m.type() === 'error' || /WebGL: INVALID|GL_INVALID_/.test(m.text())) errors.push(m.text())
    })
    await page.exposeFunction('save', (n, img) =>
      writeFileSync(dir + '/' + n + '.jpg', Buffer.from(img.split(',')[1], 'base64')),
    )
    for (const night of [false, true]) {
      const prefix = (portrait ? 'portrait' : 'wide') + (night ? '-night' : '-day')
      const link = url + '?qa&river' + (night ? '&night' : '')
      await page.goto(link + '&movie')
      await page.locator('main.ready').waitFor()
      const result = await page.evaluate(survey, { bridge, berth, loop })
      console.log(prefix, result)
      writeFileSync(dir + '/' + prefix + '.json', JSON.stringify(result))
      const mode = await page.evaluate(async (prefix) => {
        const { preview, gl, camera, scene, roadScene } = inspectPoer
        for (let i = 0; i <= preview.duration; i++) {
          preview.seek(i)
          gl.render(scene, camera)
          await window.save(
            prefix + '-' + String(i).padStart(2, '0'),
            gl.domElement.toDataURL('image/jpeg', 0.965),
          )
        }
        return roadScene.night
      }, prefix)
      assert.equal(mode, night)
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await page.goto(link)
      await page.locator('main.ready').waitFor()
      await page.waitForTimeout(300)
      assert.equal(await page.evaluate(() => inspectPoer.preview.time), riverStill)
      await page.emulateMedia({ reducedMotion: 'no-preference' })
      await page.waitForFunction((t) => inspectPoer.preview.time > t + 0.1, riverStill)
    }
    await page.close()
  }
  assert.deepEqual(errors, [])
} finally {
  await chrome.close()
}
