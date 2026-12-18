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
  await page.goto(url + '?qa&movie')
  await page.waitForSelector('main.ready', { timeout: 24000 })
  const startup = Date.now() - start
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
    let parked = false
    const cues = {
      10: 'front',
      22: 'sweep',
      30: 'entry',
      36: 'ramp-sign',
      41: 'gore',
      50: 'curve',
      60: 'turn',
      73: 'apron',
      96: 'stop',
      142: 'tools',
    }
    for (let i = 1; i <= 145; i++) {
      advance(0.1, park, { cargo: true })
      if (sim.mode === 'park') parked = true
      if (!parked && !vehicles[road.id].closed()) throw Error('Opened before parking')
      if (cues[i]) await snap(cues[i])
    }
    if (!parked || vehicles[road.id].closed()) throw Error('Missing cargo')
    let i = 0
    for (let n = 0; n < 150; n++) {
      advance(0.1, stop, {})
      if (sim.mode === 'leave') {
        if (!vehicles[road.id].closed()) throw Error('Open hatch on exit')
        if ([24, 38, 47, 54, 60].includes(i)) await snap('return' + i)
        i++
      } else if (sim.mode === 'drive') break
    }
    if (sim.mode !== 'drive') throw Error('No return to road')
    await snap('resumed')
    return frames
  })
  writeFileSync(dir + 'poses.json', JSON.stringify({ startup, poses, errors }, null, 2))
  console.log({ startup, frames: poses.length, errors })
  assert.equal(errors.length, 0)
} finally {
  await browser.close()
}
