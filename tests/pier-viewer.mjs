import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { bridge } from '../src/world/river.ts'

const dir = process.env.GARAGE_QA_DIR || '.cache/qa/pier'
const url = process.env.GARAGE_URL || 'http://127.0.0.1:5189/'
mkdirSync(dir, { recursive: true })
const chrome = await chromium.launch({
  channel: 'chrome',
  args: ['--enable-gpu', '--use-angle=metal'],
})
const errors = []

// Реальные матрицы ограждений, опор и крон, включая прозрачные части
// плоскостей деревьев. Локальный ноль в центре моста на всей петле.
function survey(bridge) {
  const { preview, roadScene, camera, rig } = inspectPoer
  if (rig.root.visible || document.querySelector('header,.actions')) throw Error('Интерфейс машины')
  const { world } = roadScene
  const matrix = world.matrix.clone(),
    boxes = []
  roadScene.update(bridge.s, 0)
  world.updateMatrixWorld(true)
  world.traverseVisible((mesh) => {
    if (!mesh.isInstancedMesh) return
    mesh.geometry.computeBoundingBox()
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, matrix)
      const box = mesh.geometry.boundingBox
        .clone()
        .applyMatrix4(matrix.premultiply(mesh.matrixWorld))
      const { min: a, max: b } = box
      if (a.x < 123 && b.x > -111 && a.z < 26 && b.z > -18 && a.y < 5) boxes.push(box)
    }
  })
  const dock = world.getObjectByName('Пирс')
  dock.geometry.computeBoundingBox()
  const bounds = dock.geometry.boundingBox.clone().applyMatrix4(dock.matrixWorld)
  const eye = camera.position.clone(),
    point = eye.clone(),
    dir = eye.clone()
  const hull = bounds.clone(),
    local = bounds.clone(),
    inverse = matrix.clone()
  local.min.set(-1.6, -0.9, -6)
  local.max.set(1.6, 4.65, 6)
  const rotation = camera.rotation.clone()
  let extent = 0,
    clearance = Infinity,
    speed = 0,
    rate = 0,
    prev,
    start
  const dt = 1 / 120
  const trail = roadScene.wake.mesh
  for (let i = 0; i <= preview.duration * 120; i++) {
    const t = i / 120
    const { road, aim } = preview.seek(t)
    eye.set(road.x, camera.position.y, bridge.s - road.s)
    dir.copy(aim).sub(camera.position)
    if (i === 0) start = { eye: eye.clone(), dir: dir.clone() }
    if (prev) {
      speed = Math.max(speed, eye.distanceTo(prev.eye) / dt)
      rate = Math.max(rate, dir.angleTo(prev.dir) / dt)
    }
    prev = { eye: eye.clone(), dir: dir.clone() }
    const boat = preview.boat
    if (boat.speed > 3 && !trail.visible) throw Error('Нет следа в ' + t)
    if (t > preview.arrive + 5 && t < preview.depart && trail.visible)
      throw Error('След на стоянке')
    if (eye.y < bridge.waterY + 3) throw Error('Низкая камера')
    if (eye.z > 10 && eye.y < -2.4) throw Error('Камера у настила')
    if (t >= preview.arrive && t <= preview.depart) {
      const offset = point.set(boat.x - road.x, boat.y + 1.5, boat.z - eye.z)
      const delta = offset.clone().sub(camera.position)
      if (delta.length() < 12) throw Error('Камера в габарите')
    }
    // Проекция верхних и нижних углов, запас до отбойников и опор.
    hull.makeEmpty()
    rotation.set(-boat.pitch, Math.PI / 2 - boat.heading, boat.roll, 'YXZ')
    inverse.makeRotationFromEuler(rotation).setPosition(boat.x, boat.y, boat.z).invert()
    for (const w of [-1.6, 1.6])
      for (const y of [-0.9, 4.65])
        for (const u of [-6, 6]) {
          point.set(w, y, u).applyEuler(rotation)
          point.x += boat.x
          point.z += boat.z
          point.y += boat.y
          hull.expandByPoint(point)
          point.x -= road.x
          point.z -= eye.z
          point.project(camera)
          extent = Math.max(extent, Math.abs(point.x), Math.abs(point.y))
        }
    if (extent >= 0.99) throw Error('Кадр обрезан в ' + t + ' ' + extent)
    if (bounds.intersectsBox(hull)) throw Error('Габарит касается пирса в ' + t)
    if (bounds.distanceToPoint(eye) < 0.4) throw Error('Камера касается пирса в ' + t)
    for (const box of boxes) {
      if (hull.intersectsBox(box) && local.intersectsBox(box.clone().applyMatrix4(inverse)))
        throw Error('Габарит у препятствия в ' + t + JSON.stringify({ box, hull }))
      if (box.min.x > eye.x + clearance || box.max.x < eye.x - clearance) continue
      clearance = Math.min(clearance, box.distanceToPoint(eye))
      if (clearance < 0.3) throw Error('Пересечение камеры в ' + t + JSON.stringify({ eye, box }))
    }
  }
  if (eye.distanceTo(start.eye) > 1e-6 || dir.angleTo(start.dir) > 1e-6 || speed > 11 || rate > 0.8)
    throw Error('Скачок камеры')
  return {
    clearance,
    speed,
    rate,
    extent,
    instances: boxes.length,
    bounds,
    triangles: dock.geometry.index.count / 3,
  }
}
try {
  for (const phone of [false, true]) {
    const page = await chrome.newPage(
      phone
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
    page.on('request', (r) => {
      if (/kater|\.gltf/i.test(r.url())) errors.push(r.url())
    })
    await page.exposeFunction('save', (n, img) =>
      writeFileSync(dir + '/' + n + '.jpg', Buffer.from(img.split(',')[1], 'base64')),
    )
    for (const night of [false, true]) {
      const label = (phone ? 'portrait' : 'wide') + (night ? '-night' : '-day')
      const link = url + '?qa&river&pier' + (night ? '&night' : '')
      await page.goto(link + '&movie')
      await page.locator('main.ready').waitFor()
      const result = await page.evaluate(survey, bridge)
      const metrics = await page.evaluate(
        async ({ label, night }) => {
          const { preview, roadScene, gl, camera, scene } = inspectPoer
          if (roadScene.night !== night) throw Error('Режим')
          const render = (t) => {
            preview.seek(t)
            const frame = gl.info.render.frame
            gl.render(scene, camera)
            if (gl.info.render.frame - frame !== 1) throw Error('Дополнительный проход')
            return gl.domElement.toDataURL('image/jpeg', 0.965)
          }
          for (const t of [
            0, 5, 10, 12, 16, 19, 21, 24, 27, 30, 31, 33, 35, 36, 38, 40, 44, 49, 54, 60, 65, 68,
            72, 80, 92, 102, 112, 126, 128,
          ])
            await window.save(label + '-' + t, render(t))
          const still = render(18.5)
          const memory = () =>
            JSON.stringify([
              gl.info.memory.geometries,
              gl.info.memory.textures,
              gl.info.programs.length,
            ])
          const counts = memory()
          for (let i = 0; i < 8; i++) {
            render(preview.arrive + 6)
            render(preview.depart + 8)
            render(0)
            if (render(18.5) !== still || memory() !== counts)
              throw Error('Перемотка или рост ресурсов')
          }
          return {
            counts,
            arrive: preview.arrive,
            depart: preview.depart,
            duration: preview.duration,
          }
        },
        { label, night },
      )
      console.log(label, result, metrics)
      writeFileSync(dir + '/' + label + '.json', JSON.stringify({ ...result, ...metrics }))
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await page.goto(link)
      await page.locator('main.ready').waitFor()
      await page.waitForTimeout(300)
      assert.equal(await page.evaluate(() => inspectPoer.preview.time), metrics.arrive + 1)
      await page.emulateMedia({ reducedMotion: 'no-preference' })
      await page.waitForFunction((t) => inspectPoer.preview.time > t + 1.1, metrics.arrive)
    }
    await page.close()
  }
  assert.deepEqual(errors, [])
} finally {
  await chrome.close()
}
