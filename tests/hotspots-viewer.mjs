import { chromium } from 'playwright'
import { mkdirSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'

const url = process.env.GARAGE_URL || 'http://127.0.0.1:5189/'
const dir = process.env.GARAGE_QA_DIR || '.cache/qa/hotspots'
const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--enable-gpu', '--use-angle=metal'],
})
const errors = []
const frames = []

// Проверяем именно видимые кнопки по центру исходных координат GLB.
function inspect() {
  const { rig, camera, sim } = inspectPoer
  const screen = document.querySelector('canvas').getBoundingClientRect()
  const markers = {}
  for (const button of document.querySelectorAll('[data-hotspot]:not([hidden])')) {
    if (!sim.inspectable || rig.root.getObjectByName('Driver')?.visible) throw Error('Ранний показ')
    const id = button.dataset.hotspot
    const { node, position } = rig.definition.points[id]
    const v = camera.position.clone().fromArray(position)
    rig.group.getObjectByName(node).localToWorld(v).project(camera)
    const { width, height, left, top } = button.getBoundingClientRect()
    const x = left + width / 2,
      y = top + height / 2
    if (
      Math.abs(x - screen.left - ((1 + v.x) * screen.width) / 2) > 0.51 ||
      Math.abs(y - screen.top - ((1 - v.y) * screen.height) / 2) > 0.51
    )
      throw Error('Смещение ' + id)
    if (width < 44 || height < 44 || !button.contains(document.elementFromPoint(x, y)))
      throw Error('Кнопка недоступна ' + id)
    for (const [a, b] of Object.values(markers))
      if (Math.abs(x - a) < 44 && Math.abs(y - b) < 44) throw Error('Перекрытие ' + id)
    markers[id] = [x, y]
  }
  for (const el of document.querySelectorAll('footer button, .equipment-card, .equipment-list')) {
    const r = el.getBoundingClientRect()
    if (
      r.left < 0 ||
      r.right > innerWidth ||
      r.top < 0 ||
      r.bottom > innerHeight ||
      el.scrollWidth > el.clientWidth + 1
    )
      throw Error('Выход за край ' + el.className + ' ' + el.textContent)
  }
  return {
    mode: sim.mode,
    car: sim.current,
    markers,
    title: document.querySelector('#point-title')?.textContent,
  }
}

async function run(mobile) {
  const size = mobile ? 'portrait' : 'desktop'
  const viewport = mobile ? { width: 390, height: 844 } : { width: 1366, height: 820 }
  const page = await browser.newPage({
    viewport,
    isMobile: mobile,
    hasTouch: mobile,
    deviceScaleFactor: mobile ? 2 : 1,
    reducedMotion: 'reduce',
  })
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error' || /WebGL: INVALID|GL_INVALID_/.test(m.text())) errors.push(m.text())
  })
  const hit = async (selector) => {
    if (selector.startsWith('button[data-car')) await hit('[data-id=catalog]')
    if (selector.startsWith('nav ')) await hit('[data-id=equipment]')
    const target = page.locator(selector)
    if (mobile) await target.tap()
    else {
      await target.click()
      await page.mouse.move(5, 5)
    }
  }
  const shot = async (label) => {
    await page.evaluate(
      () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))),
    )
    await page.evaluate(() =>
      Promise.all(document.getAnimations().map((a) => a.finished.catch(() => {}))),
    )
    const record = await page.evaluate(inspect)
    frames.push({ size, label, ...record })
    await page.screenshot({ path: dir + '/' + size + '-' + label + '.jpg', quality: 94 })
    console.log(size, label, record.mode, Object.keys(record.markers).join(' '))
    return record
  }
  const focus = () =>
    page.evaluate(
      () =>
        document.activeElement?.dataset.id ||
        document.activeElement?.dataset.hotspot ||
        document.activeElement?.className,
    )
  const card = page.locator('.equipment-card')
  const noPoints = async () => {
    assert.equal(await page.locator('.hotspots,.equipment-card').count(), 0)
  }
  const marker = (id) => '[data-hotspot=' + id + ']'
  const list = (id) => 'nav [data-id=' + id + ']'
  const waitMode = async (mode, id = 'poer') =>
    page.locator('main[data-car=' + id + '][data-mode=' + mode + ']').waitFor({ timeout: 24000 })
  const done = async () => page.waitForFunction(() => inspectPoer.rig.closed())
  await page.goto(url + '?qa')
  await page.locator('main.ready').waitFor()
  await noPoints()
  if (mobile) await hit(list('winch'))
  else {
    await page.locator('[data-id=equipment]').press('Enter')
    await page.locator(list('winch')).press('Enter')
  }
  await waitMode('enter')
  await noPoints()
  await waitMode('park')
  await card.waitFor()
  assert.equal((await shot('winch')).title, 'Лебёдка')
  assert.equal(await card.locator('.toggle-point').count(), 0)
  assert.equal(await focus(), 'equipment-card')
  await page.keyboard.press('Escape')
  assert.equal(await focus(), 'equipment')
  await page.locator(marker('left')).waitFor()
  const home = await shot('home')
  assert.ok(home.markers.left && home.markers.winch && !home.markers.right && !home.markers.cargo)
  // Один жест орбиты открывает обратную сторону без выбора детали.
  if (!mobile) {
    await page.mouse.move(370, 475)
    await page.mouse.down()
    await page.mouse.move(1010, 475, { steps: 10 })
    await page.mouse.up()
    await page.mouse.move(5, 5)
    assert.equal(await card.count(), 0)
    const rotated = await shot('orbit')
    assert.ok(rotated.markers.right && !rotated.markers.left)
    await hit('[data-id=options]')
    await hit('dialog button:has-text("Общий вид")')
    await page.locator(marker('left')).waitFor()
  }
  const [x, y] = home.markers.left
  if (mobile) {
    const cdp = await page.context().newCDPSession(page)
    for (const [type, dx] of [
      ['touchStart', 0],
      ['touchMove', 70],
      ['touchMove', 0],
      ['touchEnd', 0],
    ])
      await cdp.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: type === 'touchEnd' ? [] : [{ x: x + dx, y }],
      })
    await cdp.detach()
  } else {
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x - 60, y)
    await page.mouse.move(x, y)
    await page.mouse.up()
  }
  assert.equal(await card.count(), 0)
  await hit(marker('left'))
  await card.waitFor()
  const movement = await page.evaluate(async () => {
    const ys = []
    for (let i = 0; i < 60; i++) {
      await new Promise(requestAnimationFrame)
      const el = document.querySelector('[data-hotspot=left]')
      if (!el.hidden) ys.push(el.getBoundingClientRect().y)
    }
    return new Set(ys).size
  })
  assert.ok(movement > 4, 'Точка не движется со створкой')
  assert.equal((await shot('left')).title, 'Левый люк')
  await hit('.toggle-point')
  await done()
  assert.equal(await page.locator('.toggle-point').textContent(), 'Открыть')
  await hit('.close-point')
  assert.equal(await focus(), 'left')
  await hit(marker('winch'))
  assert.equal((await shot('winch-repeat')).title, 'Лебёдка')
  await hit('.close-point')
  assert.equal(await focus(), 'equipment')
  await hit(marker('cabin'))
  assert.equal((await shot('cabin')).title, 'Салон')
  assert.equal(await page.locator('.hotspots').count(), 0)
  if (mobile) await page.touchscreen.tap(155, 380)
  else await page.mouse.click(610, 380)
  assert.equal(await page.locator('#point-title').textContent(), 'Салон')
  await hit('.close-point')
  assert.equal(await focus(), 'equipment')
  if (!mobile) {
    await page.locator(marker('display')).press('Space')
    await page.waitForFunction(
      () => inspectPoer.rig.clips.Display.t === inspectPoer.rig.clips.Display.d,
    )
    assert.equal((await shot('display')).title, 'Табло')
    await page.keyboard.press('Tab')
    assert.equal(await focus(), 'toggle-point')
    await page.keyboard.press('Enter')
    await done()
    await page.keyboard.press('Escape')
  }
  await hit(list('cargo'))
  await page.waitForFunction(() => inspectPoer.rig.clips.Tray.t === inspectPoer.rig.clips.Tray.d)
  assert.equal((await shot('cargo')).title, 'Багажник')
  await hit('.tools')
  const tools = await shot('tools')
  assert.ok(tools.markers.cones)
  await hit(marker('cones'))
  assert.equal((await shot('cones')).title, 'Конусы')
  await hit('.close-point')
  await hit(list('right'))
  await page.waitForFunction(
    () => inspectPoer.rig.clips.SideRight.t === inspectPoer.rig.clips.SideRight.d,
  )
  assert.ok((await shot('right')).markers.meter)
  await hit(marker('meter'))
  assert.equal((await shot('meter')).title, 'Курвиметр')
  await hit('.close-point')
  await hit('[data-id=options]')
  await hit('dialog button:has-text("Сбросить всё")')
  await done()
  for (const [id, clip] of [
    ['meter', 'SideRight'],
    ['cones', 'Tray'],
  ]) {
    await hit(list(id))
    await page.waitForFunction(
      (k) => inspectPoer.rig.clips[k].t === inspectPoer.rig.clips[k].d,
      clip,
    )
    assert.equal(await card.locator('.toggle-point').count(), 0)
    await shot('list-' + id)
  }
  // Отмена незавершённой загрузки сохраняет текущую модель и её оборудование.
  let resume
  const pause = new Promise((resolve) => {
    resume = resolve
  })
  await page.route(
    /\/moskvich\.glb(?:\?|$)/,
    async (route) => {
      await pause
      await route.continue()
    },
    { times: 1 },
  )
  await hit('button[data-car=moskvich]')
  await page.locator('.notice [role=status]').waitFor()
  await noPoints()
  await hit(list('winch'))
  assert.equal(await page.locator('#point-title').textContent(), 'Лебёдка')
  await hit('[data-id=equipment]')
  assert.equal(await page.locator(list('cargo')).getAttribute('aria-pressed'), 'true')
  await page.keyboard.press('Escape')
  await hit('button[data-car=moskvich]')
  resume()
  await waitMode('closing')
  await noPoints()
  // При reduced-motion после складывания сразу видна новая машина.
  await waitMode('park', 'moskvich')
  await hit(marker('lightbar'))
  assert.equal((await shot('moskvich')).title, 'Сигнальная балка')
  await hit('button[data-car=kamaz]')
  await waitMode('park', 'kamaz')
  await hit(marker('lightbar'))
  await shot('kamaz')
  await hit(list('hook'))
  assert.equal((await shot('hook')).title, 'Передний крюк')
  await hit('[data-id=trip]')
  await waitMode('leave', 'kamaz')
  await noPoints()
  await waitMode('drive', 'kamaz')
  await hit('button[data-car=bus]')
  await waitMode('drive', 'bus')
  await hit(list('entry'))
  await waitMode('park', 'bus')
  await page.waitForFunction(
    () => inspectPoer.rig.clips.EntryDoor.t === inspectPoer.rig.clips.EntryDoor.d,
  )
  assert.equal((await shot('bus-entry')).title, 'Передняя дверь')
  for (const [id, label] of [
    ['cabin', 'Место водителя'],
    ['desks', 'Рабочие места'],
    ['office', 'Служебная зона'],
    ['network', 'Оборудование связи'],
    ['meeting', 'Переговорная'],
    ['wall', 'Экраны'],
    ['desks', 'Рабочие места'],
  ]) {
    assert.equal(await page.locator('.tools').textContent(), label)
    if (mobile) await hit('.tools')
    else await page.locator('.tools').press('Enter')
    assert.equal((await shot('bus-' + id)).title, label)
    assert.ok(await page.evaluate(() => Math.abs(inspectPoer.camera.position.x) < 1.17))
  }
  await page.keyboard.press('Escape')
  assert.equal(await card.count(), 0)
  await hit(list('middle'))
  await page.waitForFunction(() => inspectPoer.rig.clips.MiddleDoor.t === 0)
  await hit('.toggle-point')
  await page.waitForFunction(
    () => inspectPoer.rig.clips.MiddleDoor.t === inspectPoer.rig.clips.MiddleDoor.d,
  )
  await hit('.tools')
  assert.equal((await shot('bus-middle-meeting')).title, 'Переговорная')
  await hit(list('mast'))
  await page.waitForFunction(
    () => inspectPoer.rig.clips.MastLift.t === inspectPoer.rig.clips.MastLift.d,
  )
  assert.equal((await shot('bus-mast')).title, 'Телескопическая мачта')
  await hit('.tools')
  assert.equal((await shot('bus-camera')).title, 'Цифровая камера')
  await hit('[data-id=trip]')
  await waitMode('leave', 'bus')
  await done()
  assert.equal(await page.evaluate(() => inspectPoer.rig.clips.MastLift.t), 0)
  await noPoints()
  await waitMode('drive', 'bus')
  await hit('button[data-car=moto]')
  await waitMode('drive', 'moto')
  await hit(list('left'))
  await waitMode('park', 'moto')
  for (const [key, clip, label, inside] of [
    ['left', 'LeftCase', 'Левый кофр', 'Конусы и огнетушитель'],
    ['top', 'TopCase', 'Верхний кофр', 'Аптечка и бланки'],
    ['right', 'RightCase', 'Правый кофр', 'Помощь на дороге'],
  ]) {
    if (key !== 'left') await hit(list(key))
    await page.waitForFunction((name) => {
      const c = inspectPoer.rig.clips[name]
      return c.t === c.d
    }, clip)
    assert.equal((await shot('moto-' + key)).title, label)
    assert.equal(await page.locator('.tools').textContent(), inside)
    if (mobile) await hit('.tools')
    else await page.locator('.tools').press('Enter')
    assert.equal((await shot('moto-' + key + '-gear')).title, inside)
  }
  for (const [id, title] of [
    ['motor', 'Двигатель'],
    ['dash', 'Место водителя'],
    ['recorder', 'Задняя камера'],
    ['lightbar', 'Маячки'],
  ]) {
    await hit(list(id))
    assert.equal((await shot('moto-' + id)).title, title)
  }
  await hit('[data-id=trip]')
  await waitMode('leave', 'moto')
  await done()
  await noPoints()
  assert.equal(await page.evaluate(() => inspectPoer.rig.clips.Beacons.t), 0)
  await page.close()
}
// Фиксируем время, но down и up проходят через настоящий Canvas и пересечения R3F.
async function checkPress() {
  const page = await browser.newPage({
    viewport: { width: 1366, height: 820 },
    reducedMotion: 'reduce',
  })
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(url + '?qa&movie')
  await page.locator('main.ready').waitFor()
  const view = async (name) => {
    await page.evaluate((n) => inspectPoer.focus(n), name)
    await page.evaluate(
      () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))),
    )
  }
  const pressed = async (side) => {
    await page.locator('[data-id=equipment]').click()
    const value = await page.locator('nav [data-id=' + side + ']').getAttribute('aria-pressed')
    await page.keyboard.press('Escape')
    return value
  }
  const trip = page.locator('[data-id=trip]')
  const x = 683,
    y = 365
  await page.evaluate(() =>
    inspectPoer.advance(0.1, { id: 'poer', park: false, name: 'drive' }, {}),
  )
  await view('left')
  await page.mouse.click(x, y)
  assert.equal(await pressed('left'), 'true', 'Прямой выбор на ходу')
  assert.equal(await trip.textContent(), 'На МКАД')
  await page.locator('[data-id=options]').click()
  await page.getByRole('button', { name: 'Сбросить всё' }).click()
  await page.evaluate(() => {
    const { advance, sim } = inspectPoer
    const req = { id: 'poer', park: true, name: 'home' }
    advance(0, req, {})
    advance(sim.road.remaining - 0.05, req, {})
  })
  await page.locator('main[data-mode=enter]').waitFor()
  await view('left')
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.evaluate(() => inspectPoer.advance(0.1, { id: 'poer', park: true, name: 'home' }, {}))
  await page.locator('main[data-mode=park]').waitFor()
  await view('left')
  await page.mouse.up()
  assert.equal(await pressed('left'), 'false', 'Удержание от съезда до стоянки')
  await page.mouse.move(x, y)
  await page.mouse.down()
  await view('right')
  await page.mouse.up()
  assert.equal(await pressed('right'), 'false', 'Другая деталь под указателем')
  await page.mouse.click(x, y)
  assert.equal(await pressed('right'), 'true', 'Обычный клик по правому люку')
  await page.close()
  console.log('Проверены клик на ходу, смена фазы и детали, клик после остановки')
}

mkdirSync(dir, { recursive: true })
try {
  await checkPress()
  for (const mobile of [false, true]) await run(mobile)
  assert.deepEqual(errors, [])
} finally {
  writeFileSync(
    dir + '/hotspots.json',
    JSON.stringify({ browser: browser.version(), frames, errors }, null, 2),
  )
  await browser.close()
}
