// node tests/bench/fleet-frames.mjs label dist kater,poer,bus,moto quick
// COMPARE_STAGE=label node tests/bench/fleet-frames.mjs other-label dist all full
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createHash } from 'node:crypto'
import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { chromium } from 'playwright'
import sharp from 'sharp'
import { serve } from './server.mjs'
import { cycleLength } from '../../src/world/cycle.ts'

const [label, app = 'dist', fleet = 'all', mode = 'quick'] = process.argv.slice(2)
const quick = mode === 'quick'
const ref = process.env.COMPARE_STAGE
for (const key of [label, ref].filter(Boolean)) assert.match(key, /^[a-zA-Z0-9_-][a-zA-Z0-9._-]*$/)
assert.ok(label && label !== ref)
assert.ok(quick || mode === 'full')
const cameras = {
  kater: {
    bow: [13, 4.55, -2.14, 1.62, 0, 33],
    port: [5.65, 3.8, -7.3, 1.7, -0.4, 31],
    aft: [-14.5, 6.45, -1.34, 1.46, 0, 32],
    starboard: [5.65, 3.8, 7.3, 1.7, 0.4, 31],
  },
  moto: {
    aft: [-0.04, 1.33, 3.4, 0.93, 0.35, 29],
    left: [-3.85, 1.36, -0.8, 0.89, 0, 31],
    right: [3.85, 1.36, -0.8, 0.89, 0, 31],
  },
  poer: {
    right: [4.75, 2.38, -3.84, 1.19, -0.12, 32],
    left: [-4.75, 2.38, -3.84, 1.19, -0.12, 32],
  },
  bus: {
    side: [6.75, 2.96, 2, 2.16, 0, 62],
    right: [9.8, 4, -14, 1.75, 0, 39],
    left: [-10.4, 4, -10, 1.75, 0, 41],
  },
  kamaz: {
    face: [0, 2.52, -6.15, 2.39, -3.3, 25],
    right: [7.8, 3.8, -6.8, 1.77, 0, 33],
    left: [-7.8, 3.8, -6.8, 1.77, 0, 33],
  },
  moskvich: { right: [4.8, 2.2, -4.65, 0.91, 0, 33], left: [-4.8, 2.2, -4.65, 0.91, 0, 33] },
  velo: { left: [-2.7, 1.53, -3.3, 1, 0, 33], right: [2.7, 1.53, -3.3, 1, 0, 33] },
}
const ids = fleet === 'all' ? Object.keys(cameras) : fleet.split(',')
for (const id of ids) assert.ok(Object.hasOwn(cameras, id))
const sizes = quick
  ? [[1024, 640, 1]]
  : [
      [1366, 820, 1],
      [390, 844, 2],
    ]
if (!quick && process.env.CROSS_DPR === '1') sizes.push([1366, 820, 2], [390, 844, 1])
const root = resolve('.cache/qa/fleet-frames/' + label)
assert.ok(!existsSync(root), 'Уже существует каталог ' + root)
const bundle = readFileSync(resolve(app, 'index.html'), 'utf8').match(/assets\/index-[\w-]+\.js/)[0]
const hash = createHash('sha256')
  .update(readFileSync(resolve(app, bundle)))
  .digest('hex')
const server = serve(resolve(app)).listen(0, '127.0.0.1')
await once(server, 'listening')
const metal = process.platform === 'darwin'
const browser = await chromium
  .launch({ channel: 'chrome', args: metal ? ['--enable-gpu', '--use-angle=metal'] : [] })
  .catch((error) => {
    server.close()
    throw error
  })
const errors = []
async function collect(id, [width, height, dpr], dir, records) {
  const initialTime = Date.now()
  const key = width + 'x' + height + '-dpr' + dpr
  const page = await browser.newPage({
    viewport: { width, height },
    deviceScaleFactor: dpr,
    hasTouch: width < 600,
    isMobile: width < 600,
  })
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => {
    if (m.type() === 'error' || /WebGL: INVALID|GL_INVALID_|Shader Error/.test(m.text()))
      errors.push(m.text().slice(0, 350))
  })
  const swap = id === 'moto' || id === 'velo'
  await page.goto(
    'http://127.0.0.1:' + server.address().port + '/?qa&movie&start=' + (swap ? 'poer' : id),
  )
  const button = (n) => page.locator('[data-id=' + n + ']')
  await page.locator('main.ready').waitFor()
  const renderer = await page.evaluate(() => {
    const g = inspectPoer.gl.getContext()
    return g.getParameter(g.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL)
  })
  if (metal) assert.match(renderer, /Metal/)
  async function choose(next) {
    await button('catalog').click()
    await page.locator('button[data-car=' + next + ']').click()
    await page.waitForFunction((n) => !!inspectPoer.vehicles[n], next)
    await page.evaluate((id) => {
      const { sim, advance } = inspectPoer
      for (let j = 0; j < 350 && (sim.current !== id || sim.mode !== 'drive'); j++)
        advance(0.1, { id, park: false, name: 'drive' }, {})
    }, next)
    await page.locator('main.ready[data-car="' + next + '"][data-mode=drive]').waitFor()
  }
  if (swap) await choose(id)
  const travel = (at, park = false) =>
    page.evaluate(
      ({ at, id, park, cycleLength }) => {
        const { sim, advance, rig } = inspectPoer
        const req = { id, park, name: park ? 'home' : 'drive' }
        const run = (sec) => advance(sec, req, {})
        if (park) {
          for (let i = 0; i < 480 && sim.mode !== 'park'; i++) run(1 / 15)
          if (sim.mode !== 'park') throw Error('Не припарковались ' + id + ' ' + sim.mode)
          for (let i = 0; i < 96; i++) run(1 / 15)
          if (id === 'moto') {
            rig.step(3, { left: true, right: true, top: true })
            for (const n of ['LeftCase', 'RightCase'])
              if (rig.clips[n].t !== rig.clips[n].d) throw Error(n)
          }
          return
        }
        const pos = () =>
          id === 'kater' ? sim.boat.x : id === 'velo' ? sim.road.distance : sim.road.s
        const cycle = id === 'kater' ? Infinity : id === 'velo' ? cycleLength : 1296
        if (at < pos() - 1e-5 && cycle === Infinity)
          throw Error('Катер за точкой ' + at + ' x=' + pos())
        while (at < pos() - 1e-5) at += cycle
        let duration = (at - pos()) / sim.road.speed
        if (duration > 6) {
          run(duration - 5.8)
          duration = 5.8
        }
        while (duration > 1e-7) {
          const dt = Math.min(0.1, duration)
          run(dt)
          duration -= dt
        }
        if (Math.abs(pos() - at) > 1e-4) throw Error(id + ' ' + pos() + ' ожидалось ' + at)
      },
      { at, park, id, cycleLength },
    )
  async function change(name, on) {
    if (name === 'rain') await button('options').click()
    await button(name).click()
    if (name === 'rain') await page.keyboard.press('Escape')
    await page.waitForFunction(([k, v]) => inspectPoer.environment.target[k] === v, [name, on])
  }
  const step = (t) => page.evaluate((dt) => inspectPoer.environment.advance(dt), t)
  const allViews = Object.keys(cameras[id])
  async function shoot(place, weather, views = allViews) {
    for (const name of views) {
      const file = [key, place, weather, name].join('-')
      const { pic, ...info } = await page.evaluate(
        ({ id, view, width, height }) => {
          const { gl, scene, camera, roadScene, environment, sim, mirror, rig } = inspectPoer
          if (id === 'poer') mirror.update(false, true, true)
          const v = camera.clone(),
            [x, y, z, cy, cz, fov] = view
          const rain = scene.getObjectByName('Дождь'),
            vis = rain?.visible
          // Изолируем мокрые материалы от случайного положения капель в воздухе.
          if (rain) rain.visible = false
          const yaw = id === 'kater' ? -sim.boat.heading : sim.road.yaw
          const offset = id === 'kater' ? -7.55 : 0
          const place = ([x, y, z]) => [
            x * Math.cos(yaw) + z * Math.sin(yaw),
            y + offset,
            z * Math.cos(yaw) - x * Math.sin(yaw),
          ]
          v.position.set(...place([x, y, z]))
          v.lookAt(...place([0, cy, cz]))
          v.clearViewOffset()
          // Сохраняем горизонтальный охват исходных ракурсов 1024×640.
          v.aspect = width / height
          v.fov = (360 / Math.PI) * Math.atan((Math.tan((fov * Math.PI) / 360) * 1.6) / v.aspect)
          v.updateProjectionMatrix()
          gl.info.reset()
          gl.render(scene, v)
          const pic = gl.domElement.toDataURL()
          if (rain) rain.visible = vis
          return {
            pic,
            model: sim.current,
            mode: sim.mode,
            calls: gl.info.render.calls,
            tris: gl.info.render.triangles,
            programs: gl.info.programs.length,
            phase: environment.light.phase,
            ...environment.weather,
            pose: [
              sim.road.s,
              sim.road.x,
              sim.road.yaw === 0 ? 0 : sim.road.yaw,
              sim.road.speed,
              v.fov,
              gl.toneMappingExposure,
              ...v.position.toArray(),
              ...v.quaternion.toArray(),
            ],
            boat: sim.boat
              ? [
                  sim.boat.x,
                  sim.boat.z,
                  sim.boat.clock,
                  sim.boat.heading,
                  sim.boat.roll,
                  sim.boat.pitch,
                ]
              : null,
            lamps: environment.light.lamps
              ? roadScene.paintLight.nearest.value.map((p) => p.toArray())
              : [],
            shore:
              environment.light.lamps && id === 'kater'
                ? roadScene.paintLight.shore?.value.map((p) => p.toArray())
                : undefined,
            deviceDpr: devicePixelRatio,
            drawDpr: gl.getPixelRatio(),
            buffer: [gl.domElement.width, gl.domElement.height],
          }
        },
        {
          id,
          view:
            place === 'bridge' && name === 'aft'
              ? [-14.5, 4.35, -1.34, 1.46, 0, 32]
              : cameras[id][name],
          width,
          height,
        },
      )
      assert.equal(info.model, id)
      const climate = {
        day: [0, 0, 0],
        sunset: [0.5, 0, 0],
        night: [1, 0, 0],
        wet: [1, 1, 1],
        drying: [1, 0.5, 0],
        rain: [0, 1, 1],
      }
      assert.deepEqual(
        [info.phase, info.wet, info.rain],
        climate[weather],
        id + ' ' + file + ' погода',
      )
      assert.equal(info.deviceDpr, dpr)
      if (place === 'bridge' && info.shore)
        assert.ok(
          info.shore.every((l) => l[3] === 0),
          'Огни набережной под мостом',
        )
      if (id === 'kater' && place !== 'bridge' && weather === 'wet' && info.shore)
        assert.ok(
          info.shore.some((l) => l[3] > 0),
          'Пропал свет берега',
        )
      const png = Buffer.from(pic.split(',')[1], 'base64')
      writeFileSync(dir + '/' + file + '.png', png)
      records[file] = { ...info, place, weather, name, renderer }
    }
  }
  const light = id === 'kater' ? 234 : id === 'velo' ? (cycleLength * 1.5) / 24 : 86
  const shade = id === 'kater' ? 240 : id === 'velo' ? (cycleLength * 2) / 24 : 66
  const places =
    id === 'kater' || id === 'velo'
      ? [
          ['lamp', light],
          ['gap', shade],
        ]
      : [
          ['gap', shade],
          ['lamp', light],
        ]
  const lightViews = id === 'kater' ? ['port', 'starboard'] : allViews
  for (const [site, at] of places) {
    await travel(at)
    if (quick) {
      if (site === 'lamp') await shoot(site, 'day', lightViews.slice(0, 1))
      await change('night', true)
      await change('rain', true)
      await step(9)
      await shoot(site, 'wet')
      if (site === places[0][0]) {
        await change('rain', false)
        await change('night', false)
        await step(13)
      }
    } else {
      await shoot(site, 'day', lightViews)
      await change('night', true)
      await step(4)
      await shoot(site, 'sunset', lightViews)
      await step(4)
      await shoot(site, 'night')
      await change('rain', true)
      await step(7)
      await shoot(site, 'wet')
      await change('rain', false)
      await step(6)
      await shoot(site, 'drying', lightViews)
      await step(6)
      await change('night', false)
      await change('rain', true)
      await step(9)
      await shoot(site, 'rain', lightViews)
      if (site === places[0][0]) {
        await change('rain', false)
        await step(12)
      } else {
        await change('night', true)
        await step(9)
      }
    }
  }
  if (id === 'kater') {
    await travel(246)
    await shoot('next', 'wet', lightViews)
    if (process.env.BRIDGE === '1') {
      // Переключаемся на велосипед и обратно. Только в этом сценарии
      // игровой катер оказывается на прямой перед мостом.
      await choose('velo')
      await choose('kater')
      await travel(-51)
      await shoot('west', 'wet', ['bow'])
      await travel(-19)
      await shoot('bridge', 'wet', ['bow', 'aft'])
      await travel(23)
      await shoot('east', 'wet', ['bow'])
    }
    await travel(null, true)
    await shoot('dock', 'wet', ['port', 'bow', 'aft'])
  } else if (id !== 'velo') {
    await travel(93)
    await shoot('gloss', 'wet')
    if (id === 'moto') {
      await travel(null, true)
      await shoot('open', 'wet')
    }
  }
  await page.close()
  assert.deepEqual(errors, [])
  console.log(id, key, renderer, ((Date.now() - initialTime) / 1000).toFixed(2) + 's')
}
async function save(id, dir, frames) {
  const baseline = ref ? resolve('.cache/qa/fleet-frames/' + ref + '/' + id) : null
  const previous = ref ? JSON.parse(readFileSync(baseline + '/frames.json', 'utf8')).frames : null
  const items = Object.entries(frames)
  if (previous) assert.deepEqual(Object.keys(previous), Object.keys(frames), id + ' набор кадров')
  const thumbs = []
  for (const [i, [name, f]] of items.entries()) {
    const file = dir + '/' + name + '.png'
    if (previous) {
      const p = previous[name]
      assert.ok(p, 'Отсутствует исходный кадр ' + name)
      assert.equal(f.renderer, p.renderer)
      for (const k of [
        'model',
        'mode',
        'pose',
        'boat',
        'phase',
        'wet',
        'clouds',
        'rain',
        'deviceDpr',
        'drawDpr',
        'buffer',
      ])
        assert.deepEqual(f[k], p[k], id + ' ' + name + ' ' + k)
      const [a, b] = await Promise.all(
        [file, baseline + '/' + name + '.png'].map((p) => sharp(p).removeAlpha().raw().toBuffer()),
      )
      let max = 0,
        avg = 0,
        over = 0
      for (let j = 0; j < a.length; j++) {
        let v = Math.abs(a[j] - b[j])
        if (v > max) max = v
        avg += v
        if (v >= 8) over++
      }
      f.diff = {
        max,
        avg: +(avg / a.length).toFixed(5),
        channelsOver7: over,
        calls: f.calls - p.calls,
        tris: f.tris - p.tris,
        programs: f.programs - p.programs,
      }
    }
    thumbs.push({
      input: await sharp(file).resize(288, 180, { fit: 'contain' }).toBuffer(),
      top: Math.floor(i / 4) * 180,
      left: (i % 4) * 288,
    })
  }
  await sharp({
    create: {
      width: 1152,
      height: 180 * Math.ceil(items.length / 4),
      channels: 3,
      background: '#13171a',
    },
  })
    .composite(thumbs)
    .jpeg({ quality: 91 })
    .toFile(dir + '/sheet.jpg')
  writeFileSync(
    dir + '/frames.json',
    JSON.stringify(
      { id, label, ref, mode, bundle, hash, chrome: browser.version(), frames },
      null,
      2,
    ),
  )
  writeFileSync(
    dir + '/index.html',
    '<!doctype html><meta charset=utf-8><title>' +
      label +
      ' · ' +
      id +
      '</title><style>body{background:#121920;color:white;margin:auto;font:14px system-ui;max-width:1800px;padding:2vw}img{width:100%;max-height:70vh;object-fit:contain}header{font-weight:bold;font-size:23px;margin-bottom:12px}section{display:grid;grid-template-columns:repeat(' +
      (ref ? 2 : 1) +
      ',1fr);gap:10px;margin-bottom:30px}main{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(99%,630px),1fr));gap:18px}a{color:#acf68a}</style><header>' +
      id +
      ' · ' +
      (ref ? ref + ' → ' : '') +
      label +
      '</header><main>' +
      items
        .map(
          ([name, f]) =>
            '<article>' +
            name +
            ' · ' +
            f.calls +
            ' выз.' +
            (f.diff ? ' · Δ max ' + f.diff.max + ' / сред. ' + f.diff.avg : '') +
            '<section>' +
            (ref
              ? ['../../' + ref + '/' + id + '/' + name + '.png', name + '.png']
              : [name + '.png']
            )
              .map((p) => '<a href="' + p + '"><img loading=lazy src="' + p + '"></a>')
              .join('') +
            '</section></article>',
        )
        .join('') +
      '</main>',
  )
  console.log(id, items.length, 'frames', ref ? 'matched' : '', dir + '/sheet.jpg')
}
try {
  for (const id of ids) {
    const dir = root + '/' + id
    mkdirSync(dir, { recursive: true })
    const frames = {}
    for (const s of sizes) await collect(id, s, dir, frames)
    await save(id, dir, frames)
  }
} finally {
  await browser.close()
  server.close()
}
