import { settleLight } from './settle-light.mjs'
import { checkManeuvers } from './maneuver.mjs'
import { chromium } from 'playwright'
import { mkdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
const dir = process.env.GARAGE_QA_DIR
  ? process.env.GARAGE_QA_DIR + '/'
  : fileURLToPath(new URL('../.cache/qa/', import.meta.url))
mkdirSync(dir, { recursive: true })
const url = process.env.GARAGE_URL || 'http://127.0.0.1:5189/'
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--enable-gpu', '--use-angle=metal'],
})
const page = await browser.newPage(
  process.env.GARAGE_PORTRAIT === '1'
    ? {
        viewport: { width: 390, height: 844 },
        deviceScaleFactor: 2,
        isMobile: true,
        hasTouch: true,
      }
    : { viewport: { width: 1366, height: 820 } },
)
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
page.on('console', (m) => {
  if (m.type() === 'error' || /WebGL: INVALID|GL_INVALID_/.test(m.text()))
    errors.push(m.text().slice(0, 1500))
})
try {
  const start = Date.now()
  await page.goto(url + '?qa&movie' + (process.env.GARAGE_REBAKE === '1' ? '&rebake' : ''))
  await page.waitForSelector('main.ready', { timeout: 24000 })
  const startup = Date.now() - start
  const night = process.env.GARAGE_NIGHT === '1'
  const toggle = page.getByRole('button', { name: 'Ночной режим' })
  assert.equal(await toggle.getAttribute('aria-pressed'), 'false')
  if (night) {
    if (process.env.GARAGE_PORTRAIT === '1') await toggle.tap()
    else await toggle.click()
    await settleLight(page, true)
  }
  await page.mouse.move(4, 4)
  await page.locator('.stage canvas[aria-busy=false]').waitFor()
  const header = await page.evaluate(() => {
    const rect = (selector) => document.querySelector(selector).getBoundingClientRect()
    return {
      fleet: rect('[data-id=catalog]').right,
      actions: rect('.actions').left,
      right: rect('.actions').right,
      width: innerWidth,
    }
  })
  assert.ok(header.right <= header.width && header.fleet <= header.actions, JSON.stringify(header))
  await page.screenshot({ path: dir + 'ui.jpg', quality: 93 })
  await page.exposeFunction('save', (name, img) =>
    writeFileSync(dir + name + '.jpg', Buffer.from(img.split(',')[1], 'base64')),
  )
  const poses = await page.evaluate(async () => {
    const { sim, gl, scene, camera, advance, vehicles } = inspectPoer
    const frames = []
    const snap = async (name) => {
      gl.render(scene, camera)
      const { x, s, speed } = sim.road
      frames.push({
        name,
        x,
        s,
        speed,
        mode: sim.mode,
        calls: gl.info.render.calls,
        tris: gl.info.render.triangles,
      })
      await window.save(name, gl.domElement.toDataURL('image/jpeg', 0.94))
    }
    const road = { id: 'poer', park: false, name: 'drive' }
    const park = { id: 'poer', park: true, name: 'cargo' }
    const stop = { id: 'poer', park: false, name: 'drive' }
    // Seek on the same road, retaining the exact viewer camera and geometry.

    for (const [s, name] of [
      [47, 'start'],
      [78, 'bridges'],
      [135, 'screen'],
      [215, 'portal'],
      [306, 'overview'],
      [345, 'wide'],
      [373, 'approach'],
      [403, 'deck'],
      [422, 'under'],
      [432, 'crossing'],
      [475, 'dual'],
      [777, 'arch-wide'],
      [803, 'arch-near'],
      [828, 'arch-front'],
      [927, 'arch'],
      [1343, 'loop'],
    ]) {
      advance(((s - sim.road.s) * 3.6) / 80, road, {})
      await snap(name)
    }
    advance(0, park, { cargo: true })
    // После крупного плана снимаем те же участки дороги по метрам от стоянки.
    const approach = [
      [124, 'sweep'],
      [106, 'entry'],
      [93, 'ramp-sign'],
      [82, 'gore'],
      [65, 'curve'],
      [50, 'turn'],
      [26, 'apron'],
      [1, 'stop'],
    ]
    const car = vehicles[road.id]
    const entrySteps = Math.ceil(sim.road.remaining * 10) + 1
    for (let i = 1; i <= entrySteps && sim.mode !== 'park'; i++) {
      advance(0.1, park, { cargo: true })
      if (sim.mode !== 'park' && !car.closed()) throw Error('Opened before parking')
      if (i === 10) await snap('front')
      const { station, s } = sim.road
      if (station != null && approach.length && station - s <= approach[0][0])
        await snap(approach.shift()[1])
    }
    if (sim.mode !== 'park' || approach.length) throw Error('Incomplete approach')
    const station = sim.road.s
    // После остановки оставляем прежние 4,1 с на полное раскрытие.
    for (let i = 1; i <= 41; i++) {
      advance(0.1, park, { cargo: true })
      if (i === 38) await snap('tools')
    }
    if (car.closed() || car.clips.Tray.t !== car.clips.Tray.d) throw Error('Missing cargo')
    const departure = [
      [13, 'return24'],
      [42, 'return38'],
      [55, 'return47'],
      [66, 'return54'],
      [77, 'return60'],
    ]
    // На закрытие и посадку до 5 с, затем выезд не длиннее заезда.
    for (let n = 0; n < 50 + entrySteps; n++) {
      advance(0.1, stop, {})
      if (sim.road.mode === 'leave') {
        if (!car.closed()) throw Error('Open hatch on exit')
        if (departure.length && sim.road.s - station >= departure[0][0])
          await snap(departure.shift()[1])
      } else if (sim.mode === 'drive') break
    }
    if (sim.mode !== 'drive' || departure.length) throw Error('No return to road')
    await snap('resumed')
    return frames
  })
  // После съёмки переключаем реальные обочины, не затрагивая контрольные ракурсы.
  const layout = await page.evaluate(checkSites)
  assert.deepEqual(layout, [0, 216, 432, 648, 864, 1080])
  const checks = await checkManeuvers(page)
  writeFileSync(dir + 'maneuvers.json', JSON.stringify(checks, null, 2))
  writeFileSync(
    dir + 'poses.json',
    JSON.stringify({ startup, night, header, poses, errors }, null, 2),
  )
  console.log({ startup, frames: poses.length, maneuvers: checks.length * 4, errors })
  assert.equal(errors.length, 0)
} finally {
  await browser.close()
}

// Метры относительно машины. Проверяем каждый экземпляр отдельно, иначе
// общий габарит целого ряда ограждений или деревьев закроет свободный проход.
function checkSites() {
  const { world, update } = inspectPoer.roadScene
  const board = inspectPoer.roadScene.billboard.root
  const tiles = world.children.filter((o) => o.userData.sector)
  const [{ prismatron }, { station }, { bridge }] = [1, 2, 5].map((i) => tiles[i].userData.sector)
  function inspect(s, target, check) {
    // Сбросить удержанный съезд после манёвра из последнего снимка.
    update(s + 648, 0)
    update(s, 0, 0, target)
    world.updateMatrixWorld(true)
    let nearby = 0
    const matrix = world.matrix.clone()
    world.traverseVisible((mesh) => {
      if (mesh.name === 'Depot_Markings' && Math.abs(mesh.matrixWorld.elements[14]) < 120) {
        nearby++
        if (mesh.matrixWorld.elements[14] !== s - (target ?? station.s))
          throw Error('Смещена стоянка')
      }
      if (!mesh.isInstancedMesh) return
      // Резерв занят самим щитом. Проверяем его габарит отдельно от окружения.
      const blade = mesh.parent === board
      if (blade) {
        if (mesh.name !== 'Тривижн · ламели' || mesh.count !== 40) throw Error('Неверные ламели')
      }
      const geometry = mesh.geometry
      if (!geometry.boundingBox) geometry.computeBoundingBox()
      const box = geometry.boundingBox.clone()
      for (let i = 0; i < mesh.count; i++) {
        mesh.getMatrixAt(i, matrix)
        box.copy(geometry.boundingBox).applyMatrix4(matrix.premultiply(mesh.matrixWorld))
        if (blade) {
          const [x, y, z] = board.matrixWorld.elements.slice(12, 15)
          if (
            box.min.x < x - 3.015 ||
            box.max.x > x + 3.015 ||
            box.min.z < z - 0.14 ||
            box.max.z > z + 0.05 ||
            box.min.y < y - 1.501 ||
            box.max.y > y + 1.501
          )
            throw Error('Ламель за пределами рамы')
        } else if (!check(box.min, box.max))
          throw Error('Занятый резерв s=' + s + ' цель ' + target + ' ' + JSON.stringify(box))
      }
    })
    const expected = target != null || s === station.s ? 1 : 0
    if (nearby !== expected) throw Error('Неверное число стоянок у s=' + s)
  }
  if (
    board.parent !== tiles[1] ||
    board.position.z !== -prismatron.offset ||
    board.position.x !== prismatron.x ||
    board.position.y !== prismatron.y
  )
    throw Error('Смещён щит')
  for (const part of board.children) {
    if (part.isInstancedMesh) continue
    part.geometry.computeBoundingBox()
    const { min: a, max: b } = part.geometry.boundingBox
    if (a.x < -3.16 || b.x > 3.16 || a.y < -9.2 || b.y > 2.01 || a.z < -1 || b.z > 1)
      throw Error('Выход за край рамы ' + part.name)
  }
  for (const [index, site] of [
    [1, prismatron],
    [5, bridge],
  ]) {
    const previous = tiles[index - 1].userData.sector
    const next = tiles[index].userData.sector
    // Сначала обычные обочины, затем предыдущий выезд и следующий съезд.
    for (const target of [null, previous.stop, next.stop]) {
      if (site === prismatron) {
        const { x, y, width, height } = site
        inspect(
          site.s,
          target,
          (a, b) =>
            a.z > 1 ||
            b.z < -1 ||
            a.x > x + width / 2 + 0.16 ||
            b.x < x - width / 2 - 0.16 ||
            a.y > y + height / 2 + 0.51 ||
            b.y < 0,
        )
      } else {
        // Портал и экраны внутри пролёта можно опереть на настил. Берега свободны.
        inspect(
          site.s,
          target,
          (a, b) =>
            a.z > site.span / 2 || b.z < -site.span / 2 || (a.x >= site.minX && b.x <= site.maxX),
        )
      }
    }
  }
  // Две правые полосы вплоть до внешних линий. Проверяем каждую
  // обочину без стоянки и со стоянкой, с запасом по высоте MAN.
  for (const tile of tiles) {
    const { stop } = tile.userData.sector
    for (const target of [null, stop])
      inspect(stop, target, (a, b) => a.x > 1.98 || b.x < -5.625 || a.y > 3.99 || b.y <= 0)
  }
  const { cycle, flight } = station
  inspect(station.s, null, (a, b) => {
    const landing = a.z > 4 || b.z < -4 || a.x > cycle.x + 2 || b.x < cycle.x - 2 || b.y <= 0
    const overhead = a.z > 1 || b.z < -1 || a.x > cycle.x || b.x < station.x || b.y < flight.y - 1
    return landing && overhead
  })
  return tiles.map((tile) => tile.userData.sector.crossing)
}
