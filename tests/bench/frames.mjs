import { mkdirSync, writeFileSync } from 'node:fs'
import { instrumentation } from './memory.mjs'

// Счётчики материалов и readback оставляем только в покадровом проходе.
function atlas() {
  const { scene, gl, camera, advance, environment, sim } = inspectPoer
  const info = gl.info.render
  let materials,
    reflecting = false
  const { mirror } = inspectPoer
  const reflect = mirror.update
  mirror.update = function (...args) {
    reflecting = true
    try {
      return reflect.apply(this, args)
    } finally {
      reflecting = false
    }
  }
  const cargo = { id: 'poer', park: true, name: 'cargo' }
  window.cargoRequest = cargo
  const draw = gl.renderBufferDirect
  gl.renderBufferDirect = function (view, world, geo, mat, obj, group) {
    const c = info.calls,
      t = info.triangles
    const ret = draw.apply(this, arguments)
    if (materials && info.calls > c) {
      const target = gl.getRenderTarget()
      const pass = !world
        ? 'shadow'
        : !target
          ? 'screen'
          : world === scene
            ? reflecting
              ? 'mirror'
              : target.isWebGLCubeRenderTarget
                ? 'probe'
                : 'extra'
            : 'filter'
      const key = pass + '/' + mat.id
      const m = (materials[key] ??= {
        pass,
        id: mat.id,
        type: mat.type,
        name: mat.name,
        object: obj.name,
        program: gl.properties.get(mat).currentProgram?.id,
        calls: 0,
        tris: 0,
      })
      m.calls += info.calls - c
      m.tris += info.triangles - t
    }
    return ret
  }
  window.snap = ({ name, dt = 0, park = false, measure = false, target }) => {
    const action = park ? cargo : { id: target || sim.current, park: false, name: 'drive' }
    gl.info.reset()
    materials = measure ? {} : null
    advance(dt, action, park ? { cargo: true } : {})
    const cubeCalls = info.calls,
      cubeTris = info.triangles
    gl.render(scene, camera)
    const result = {
      name,
      pose: {
        id: sim.current,
        mode: sim.mode,
        x: sim.road.x,
        s: sim.road.s,
        phase: environment.light.phase,
        ...environment.weather,
        eye: camera.position.toArray(),
        quaternion: camera.quaternion.toArray(),
        projection: camera.projectionMatrix.toArray(),
        exposure: gl.toneMappingExposure,
      },
      cubeCalls,
      cubeTris,
      calls: info.calls - cubeCalls,
      tris: info.triangles - cubeTris,
      programs: gl.info.programs.length,
      ...gl.info.memory,
      ...bench.memory(),
      materials: materials ? Object.values(materials) : null,
      allocations: measure ? bench.allocations() : null,
      image: gl.domElement.toDataURL('image/jpeg', 0.965),
    }
    materials = null
    return result
  }
  const c = gl.getContext()
  const debug = c.getExtension('WEBGL_debug_renderer_info')
  return {
    deviceDpr: devicePixelRatio,
    gpu: debug && c.getParameter(debug.UNMASKED_RENDERER_WEBGL),
    renderDpr: gl.getPixelRatio(),
    buffer: [gl.domElement.width, gl.domElement.height],
  }
}

export async function frames(page, url, dir, mobile) {
  mkdirSync(dir, { recursive: true })
  await page.addInitScript(instrumentation, true)
  await page.goto(url + '?qa&movie&start=poer')
  await page.waitForSelector('main.ready')
  const meta = await page.evaluate(atlas)
  const poses = []
  const hit = async (selector) =>
    mobile ? page.locator(selector).tap() : page.locator(selector).click()
  async function shot(name, options = {}) {
    const { image, ...result } = await page.evaluate((opts) => snap(opts), { name, ...options })
    writeFileSync(dir + '/' + name + '.jpg', Buffer.from(image.split(',')[1], 'base64'))
    poses.push(result)
  }
  async function change(night, rain, seconds = 12) {
    const was = await page.evaluate(() => inspectPoer.environment.target)
    if (was.night !== night) await hit('[data-id=night]')
    if (was.rain !== rain) {
      await hit('[data-id=options]')
      await hit('[data-id=rain]')
      await page.keyboard.press('Escape')
    }
    await page.waitForFunction(
      ([n, r]) =>
        inspectPoer.environment.target.night === n && inspectPoer.environment.target.rain === r,
      [night, rain],
    )
    await page.evaluate((t) => inspectPoer.environment.advance(t), seconds)
  }
  for (const s of [47, 135, 315, 403, 422, 475, 803, 927, 1080, 1343]) {
    await page.evaluate((s) => {
      const { advance, sim, focus } = inspectPoer
      advance((s - sim.road.s) / sim.road.speed, { id: 'poer', name: 'drive', park: false }, {})
      focus('drive')
    }, s)
    await shot('road-' + s, { measure: [47, 315, 422, 1080].includes(s) })
    if (s === 47 || s === 422) {
      await change(true, false, 4)
      await shot('sunset-' + s)
      await change(true, false)
      await shot('night-' + s, { measure: true })
      await change(true, true)
      await shot('night-rain-' + s, { measure: true })
      await change(false, true)
      await shot('rain-' + s, { measure: true })
      await change(false, false)
    }
  }
  await page.evaluate(() => {
    const req = cargoRequest
    for (let i = 0; i < 60; i++) inspectPoer.advance(0.1, req, { cargo: true })
  })
  await shot('entry', { park: true })
  await page.evaluate(() => {
    // В исходной серии после остановки оставалось 4,5 с на раскрытие и подлёт.
    const steps = Math.ceil(inspectPoer.sim.road.remaining * 10) + 45
    for (let i = 0; i < steps; i++) inspectPoer.advance(0.1, cargoRequest, { cargo: true })
    const tray = inspectPoer.vehicles.poer.clips.Tray
    if (tray.t !== tray.d) throw Error('Лоток не выдвинут')
  })
  await shot('cargo', { park: true, measure: true })
  await page.evaluate(() => {
    for (let i = 0; i < 180; i++)
      inspectPoer.advance(0.1, { id: 'poer', name: 'drive', park: false }, {})
    if (inspectPoer.sim.mode !== 'drive') throw Error('Не завершён возврат на МКАД')
  })
  for (const id of ['kamaz', 'poer', 'velo', 'kater']) {
    await hit('[data-id=catalog]')
    await hit('dialog button[data-car=' + id + ']')
    await page.waitForFunction((id) => !!inspectPoer.vehicles[id], id)
    const move = async (n) =>
      page.evaluate(
        ({ n, id }) => {
          const req = { id, park: false, name: 'drive' }
          for (let i = 0; i < n; i++) inspectPoer.advance(0.1, req, {})
        },
        { n, id },
      )
    await move(13)
    // Во время обмена нельзя подставлять текущий id в намерение.
    await shot('switch-' + id, { target: id, dt: 0.1, measure: true })
    await move(110)
    await page.waitForSelector('main[data-car=' + id + '][data-mode=drive]')
    await shot(id, { measure: true })
    if (id === 'velo' || id === 'kater') {
      await change(true, true)
      await shot(id + '-rain', { measure: true })
      await change(false, false)
      await move(85)
      await shot(id + '-far', { measure: true })
    }
  }
  if (poses.find((f) => f.name === 'cargo').pose.mode !== 'park') throw Error('Нет стоянки')
  return { ...meta, poses }
}
