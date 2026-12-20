import { settleLight } from './settle-light.mjs'
import { chromium } from 'playwright'
import { mkdirSync, readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { projects, duration } from '../src/simulation/prism.ts'
import { laneWidth, loop } from '../src/world/ring.ts'

const url = process.env.GARAGE_URL || 'http://127.0.0.1:5189/'
const dir = process.env.GARAGE_QA_DIR || '.cache/qa/prism'
mkdirSync(dir, { recursive: true })
const expected = readFileSync('docs/backlog.md', 'utf8')
  .split('### Очерёдность проектов для 22')[1]
  .split('## ')[0]
assert.deepEqual(
  projects.map((p) => p.url),
  Array.from(expected.matchAll(/\]\((https:[^)]+)\)/g), (m) => m[1]),
)

const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--enable-gpu', '--use-angle=metal'],
})
const errors = []
async function check(mobile, reduced = false, night = mobile, place = 0) {
  const offset = 4 * place
  const siteS = place ? 640 : 208
  const width = mobile ? 390 : 1366
  const page = await browser.newPage({
    viewport: { width, height: mobile ? 844 : 820 },
    reducedMotion: reduced ? 'reduce' : 'no-preference',
    isMobile: mobile,
    hasTouch: mobile,
    deviceScaleFactor: mobile ? 2 : 1,
  })
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error' || /WebGL: INVALID|GL_INVALID_/.test(m.text())) errors.push(m.text())
  })
  const client = await page.context().newCDPSession(page)
  const safe = (insets) => client.send('Emulation.setSafeAreaInsetsOverride', { insets })
  if (mobile) await safe({ top: 47, bottom: 34 })
  const light = night === mobile ? '' : night ? 'night-' : 'day-'
  const shot = (n) =>
    page.screenshot({
      path:
        dir +
        '/' +
        (place ? 'second-' : '') +
        width +
        '-' +
        light +
        (reduced ? 'reduced-' : '') +
        n +
        '.jpg',
      quality: 94,
    })
  const tick = (dt) =>
    page.evaluate((dt) => {
      const { advance } = inspectPoer
      window.roadIntent ??= { id: 'poer', name: 'drive', park: false }
      advance(dt, roadIntent, {})
    }, dt)
  const snap = () =>
    page.evaluate(() => {
      const { camera, sim } = inspectPoer
      return [
        sim.road.s,
        sim.road.x,
        sim.road.travel,
        ...camera.position.toArray(),
        // Противоположные знаки всех компонент задают один поворот.
        ...camera.quaternion.toArray().map((v) => (camera.quaternion.w < 0 ? -v : v)),
        camera.fov,
        camera.view.offsetX,
        camera.view.offsetY,
      ]
    })
  const hit = async (btn) => (mobile ? btn.tap() : btn.click())
  const by = (s) => page.locator('.projects' + s)
  const link = by(' a'),
    back = by('-back'),
    prev = by('-nav button').first(),
    next = by('-nav button').last()
  const trigger = by('-trigger'),
    board = by('-hit')
  const locked = async () => {
    assert.equal(await link.getAttribute('href'), null)
    for (const b of [prev, next, link]) assert.equal(await b.getAttribute('aria-disabled'), 'true')
  }
  const visible = async (base, target = place) => {
    const i = (base + 4 * target) % 8
    await page.locator('.projects a[href]').waitFor()
    assert.equal(await link.getAttribute('href'), projects[i].url)
    assert.equal(await link.getAttribute('target'), '_blank')
    assert.equal(await by(' h2').textContent(), projects[i].title)
    assert.equal(await by('-nav span').textContent(), '0' + (i + 1) + ' / 08')
    assert.equal(await trigger.isVisible(), false)
    assert.equal(await board.isVisible(), false)
    const actual = await page.evaluate((place) => {
      const { roadScene, sim } = inspectPoer
      const { prism } = sim
      const { boards } = roadScene.billboard
      for (const [k, board] of boards.entries()) {
        const slots = board.faces.value.toArray()
        if (slots.some((value, j) => value !== (prism.faces[j] + k * 4) % 8))
          throw Error('Несовпадение печати на гранях')
        if (slots[prism.front] !== board.current.value)
          throw Error('Дальний план расходится с ламелями')
      }
      const { root, faces, site } = boards[place]
      const bars = root.children.find((child) => child.isInstancedMesh)
      const m = bars.matrix.clone()
      for (let j = 0; j < bars.count; j++) {
        bars.getMatrixAt(j, m)
        const a = (prism.front * Math.PI * 2) / 3
        if (
          Math.abs(m.elements[0] - Math.cos(a)) > 1e-6 ||
          Math.abs(m.elements[8] - Math.sin(a)) > 1e-6
        )
          throw Error('Полоса не встала на место')
      }
      return [site.s, faces.value.getComponent(prism.front), prism.moving, bars.visible]
    }, target)
    assert.deepEqual(actual, [target ? 640 : 208, i, false, true])
  }
  async function bounds() {
    const report = await page.evaluate((place) => {
      const { roadScene, camera } = inspectPoer
      const b = roadScene.billboard.boards[place].root
      camera.updateMatrixWorld()
      const rect = (selector) => document.querySelector(selector).getBoundingClientRect()
      const nav = rect('.projects-bar'),
        top = rect('.projects-back')
      const outside = []
      for (const child of b.children) {
        if (!child.visible || child.isInstancedMesh) continue
        const attr = child.geometry.attributes.position
        const point = camera.position.clone()
        for (let i = 0; i < attr.count; i++) {
          point.fromBufferAttribute(attr, i)
          if (point.y < -2.04) continue
          point.applyMatrix4(child.matrixWorld).project(camera)
          const x = ((1 + point.x) * innerWidth) / 2,
            y = ((1 - point.y) * innerHeight) / 2
          if (y < top.bottom || y > nav.top || x < 0 || x > innerWidth)
            outside.push([child.name, x, y])
        }
      }
      for (const el of document.querySelectorAll('.projects button,.projects a,.projects h2')) {
        const r = el.getBoundingClientRect()
        if (
          r.left < 0 ||
          r.right > innerWidth ||
          r.top < 0 ||
          r.bottom > innerHeight ||
          el.scrollWidth > el.clientWidth + 1 ||
          (!el.matches('h2') && (r.height < 44 || r.width < 44))
        )
          outside.push([el.outerHTML.slice(0, 90), r])
      }
      return outside.slice(0, 5)
    }, place)
    assert.deepEqual(report, [])
  }
  await page.goto(url + '?qa&movie')
  await page.locator('main.ready').waitFor()
  if (night) await hit(page.locator('[data-id=night]'))
  await settleLight(page, night)
  await tick(((siteS - 43 - 47) * 3.6) / 80)
  assert.equal(await by('').count(), 0)
  const atlas = await page.evaluate(() => {
    const { boards } = inspectPoer.roadScene.billboard
    const [a, b] = boards.map((board) => board.root.children)
    const map = a.find((child) => child.isInstancedMesh).material.map
    return {
      shared: [...a, ...b].filter((child) => child.material.map === map).length,
      sameGeometry: a.length === b.length && a.every((mesh, i) => mesh.geometry === b[i].geometry),
      initial: boards.map((v) => v.current.value),
      width: map.image.width,
      height: map.image.height,
    }
  })
  assert.equal(atlas.shared, 4)
  assert.ok(atlas.sameGeometry)
  assert.deepEqual(atlas.initial, [0, 4])
  assert.equal(atlas.width, atlas.height)
  assert.ok(atlas.width > 0 && atlas.width < 2048, JSON.stringify(atlas))
  // На обеих площадках проверяем клик и касание по полотну, а также кнопку.
  const direct = !reduced && (!mobile || !night)
  if (direct) {
    // Поворачиваем орбиту вручную, кино само не наводится на щит.
    const delta = await page.evaluate(() => {
      const { x, z } = inspectPoer.camera.position
      const angle = Math.atan2(x, z) + Math.atan2(14.25, 43)
      return (Math.atan2(Math.sin(angle), Math.cos(angle)) * innerHeight) / (Math.PI * 2 * 0.64)
    })
    const steps = Math.ceil(Math.abs(delta) / (width * 0.65))
    for (let n = 0; n < steps; n++) {
      const start = width / 2 - delta / steps / 2
      await page.mouse.move(start, 410)
      await page.mouse.down()
      await page.mouse.move(start + delta / steps, 410 - (place && !mobile ? 42 : 0), { steps: 10 })
      await page.mouse.up()
      await tick(0)
    }
    await board.waitFor({ timeout: 3000 })
  }
  const initial = await snap()
  await shot('road')
  if (reduced) {
    await trigger.focus()
    await page.keyboard.press('Enter')
  } else await hit(direct ? board : trigger)
  await back.waitFor()
  assert.equal(await back.evaluate((el) => document.activeElement === el), true)
  if (!reduced) {
    await locked()
    await tick(0.64)
    await shot('flight')
  }
  await tick(reduced ? 0 : 1)
  await visible(0)
  await bounds()
  await shot(String(offset))
  let i = 0
  for (const d of [1, -1]) {
    for (let k = 0; k < 8; k++) {
      const before = await page.evaluate(() => inspectPoer.sim.prism.faces.slice())
      if (mobile) await hit(d === 1 ? next : prev)
      else await page.keyboard.press(d === 1 ? 'ArrowRight' : 'ArrowLeft')
      if (!reduced) {
        await locked()
        await tick(0.68)
        await page.keyboard.press('ArrowRight')
        await page.keyboard.press('ArrowLeft')
        if (!k) await shot(d === 1 ? 'wave' : 'reverse')
        await tick(duration - 0.681)
        await locked()
        assert.deepEqual(await page.evaluate(() => inspectPoer.sim.prism.faces), before)
      }
      await tick(reduced ? 0 : 0.002)
      i = (i + d + 8) % 8
      await visible(i)
      assert.equal((await snap())[0], initial[0])
      if (d === 1 && !reduced) await shot(String((i + offset) % 8))
    }
  }
  if (mobile && !reduced) {
    await hit(next)
    await tick(1.5)
    for (const [w, h, insets] of [
      [320, 568, { top: 20, bottom: 20 }],
      [640, 320, { left: 44, right: 44, bottom: 21 }],
      [844, 390, { left: 59, right: 59, bottom: 21 }],
      [390, 844, { top: 47, bottom: 34 }],
    ]) {
      await safe(insets)
      await page.setViewportSize({ width: w, height: h })
      await page.waitForTimeout(220)
      await tick(0)
      await bounds()
      await shot('safe-' + w)
    }
    await hit(prev)
    await tick(1.5)
  }
  if (!mobile) {
    // Проверяем новую вкладку, не делая доступность стороннего сервера условием CI.
    const dest = projects[offset].url
    await page
      .context()
      .route(dest, (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html>' }))
    const [tab] = await Promise.all([page.waitForEvent('popup'), link.click()])
    await tab.waitForURL(dest)
    assert.equal(await tab.evaluate(() => opener === null), true)
    await tab.close()
  }
  await hit(prev)
  await tick(1.5)
  await visible(7)
  if (mobile) await hit(back)
  else await page.keyboard.press('Escape')
  await tick(1.5)
  await by('').waitFor({ state: 'detached' })
  assert.equal(await trigger.evaluate((el) => document.activeElement === el), true)
  const end = await snap()
  assert.ok(
    end.every((v, n) => Math.abs(v - initial[n]) < 1e-6),
    JSON.stringify({ initial, end }),
  )
  await tick((3 * loop * 3.6) / 80)
  await hit(trigger)
  await tick(1.5)
  await visible(2)
  await shot('three-laps')
  await hit(next)
  await tick(0.36)
  await page.keyboard.press('Escape')
  await tick(1.5)
  await tick((loop * 3.6) / 80)
  await hit(trigger)
  await tick(1.5)
  await visible(4)
  // Каждый проект должен появиться также в движении, включая переход 08 → 01.
  if (!reduced) {
    for (let k = 1; k <= projects.length; k++) {
      const index = (4 + k) % projects.length
      await hit(back)
      await tick(1.5)
      await tick((loop * 3.6) / 80)
      const road = await page.evaluate(() => {
        const { sim } = inspectPoer
        return [sim.road.x, sim.road.speed, sim.prism.index, sim.prism.moving]
      })
      assert.deepEqual(road, [-laneWidth, 80 / 3.6, index, false])
      await shot('drive-' + ((index + offset) % 8))
      await hit(trigger)
      await tick(1.5)
      await visible(index)
    }
  }
  if (reduced && !place) {
    // Одна непрерывная поездка. До второго щита круг ещё не закончился.
    const visit = async (meters) => {
      await hit(back)
      await tick(0)
      await tick((meters * 3.6) / 80)
      await hit(trigger)
      await tick(0)
    }
    await visit(640 - 208)
    await visible(4, 1)
    await hit(prev)
    await tick(0)
    await visible(3, 1)
    await visit(loop - (640 - 208))
    await visible(4, 0)
  }
  await page.close()
  console.log(
    width,
    siteS,
    night ? 'ночь' : 'день',
    reduced ? 'уменьшенное движение, 4 круга' : 'волна, 12 кругов',
    '16 поворотов, возврат',
  )
}
try {
  for (const place of [1, 0]) {
    await check(false, false, true, place)
    await check(true, false, false, place)
    await check(true, true, true, place)
    await check(false, false, false, place)
    await check(true, false, true, place)
  }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
