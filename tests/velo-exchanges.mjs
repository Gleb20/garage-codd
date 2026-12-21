import { settleLight } from './settle-light.mjs'
import assert from 'node:assert/strict'
import { cycleLength } from '../src/world/cycle.ts'

// Добавляя транспорт, обходим все пары с ним в обе стороны и возвращаемся к Poer.
export async function exchanges(page, models, records, shot) {
  const [first, ...others] = models
  const path = others.flatMap((id, i) => [
    id,
    ...others.slice(0, i).flatMap((before) => [before, id]),
    first,
  ])
  const button = (id) => page.locator('[data-id=' + id + ']')
  const mode = (id, phase) => page.locator(`main[data-car=${id}][data-mode=${phase}]`).waitFor()
  for (const phase of ['drive', 'park']) {
    const park = phase === 'park'
    if (park) await button('trip').click()
    await page.evaluate(
      ({ id, park }) => {
        const req = { id, park, name: park ? 'home' : 'drive' }
        const { sim, advance } = inspectPoer
        advance(0, req, {})
        const steps = park ? Math.ceil(sim.road.remaining / 0.5) : 1
        for (let i = 0; i < steps; i++) advance(0.5, req, {})
      },
      { id: first, park },
    )
    await mode(first, phase)
    const seen = new Set()
    let from = first
    for (const id of path) {
      await button('catalog').click()
      await page.locator('button[data-car=' + id + ']').click()
      await page.mouse.move(5, 5)
      await page.waitForFunction((id) => !!inspectPoer.vehicles[id], id)
      const cross = [id, from].some((v) => v === 'velo' || v === 'kater')
      const sample = cross && (from === first || id === first)
      await page.evaluate(start, { from, id, park })
      await mode(from, 'swap')
      if (sample) {
        const night = button('night')
        const before = await night.getAttribute('aria-pressed')
        await night.press('Space')
        await settleLight(page, before !== 'true')
        await page.evaluate(() => window.tickExchange(1.5))
        await shot(phase + '-' + from + '-' + id)
      }
      const result = await page.evaluate(() => window.finishExchange())
      await mode(id, phase)
      await page.evaluate(checkVehicleShadow)
      assert.equal(result.road, 1)
      assert.equal(result.mirror, Number(id === 'poer' || id === 'bus'))
      if (cross) assert.ok(result.height > 10, 'Камера не поднялась над станцией')
      assert.equal(await button('night').getAttribute('aria-pressed'), String(result.night))
      if (id === 'velo' && sample) {
        await shot(phase + '-velo')
        if (!park) result.laps = await page.evaluate(ride, cycleLength)
      }
      seen.add(from + '→' + id)
      records.push({ phase, from, id, ...result })
      from = id
    }
    assert.equal(from, first)
    assert.equal(seen.size, models.length * (models.length - 1))
    console.log(phase, seen.size, 'направленных обменов')
  }
}

// Передаём в page.evaluate после настоящего кадра, когда WebGL уже
// обновил карту и матрицы её камеры для видимых частей модели.
export function checkVehicleShadow() {
  const { rig, gl, scene, camera } = inspectPoer
  const { id, route } = rig.definition
  if (route === 'water') return
  if (
    rig.root.children.some(
      (o) => o.geometry?.type === 'PlaneGeometry' && o.material?.isMeshBasicMaterial,
    )
  )
    throw Error('Лишняя подложка под ' + id)
  const lights = []
  scene.traverseVisible((o) => {
    if (o.isLight && o.castShadow) lights.push(o)
  })
  const [sun] = lights
  if (!gl.shadowMap.enabled || lights.length !== 1 || !sun.isDirectionalLight || !sun.shadow.map)
    throw Error('Ожидалась одна динамическая карта тени для ' + id)
  const point = camera.position.clone()
  let vertices = 0
  rig.group.traverseVisible((mesh) => {
    if (!mesh.isMesh || !mesh.castShadow) return
    const positions = mesh.geometry.attributes.position
    vertices += positions.count
    for (let i = 0; i < positions.count; i++) {
      point
        .fromBufferAttribute(positions, i)
        .applyMatrix4(mesh.matrixWorld)
        .project(sun.shadow.camera)
      const extent = Math.max(Math.abs(point.x), Math.abs(point.y), Math.abs(point.z))
      if (!(extent <= 1)) throw Error('Вне карты тени ' + id + ' · ' + mesh.name)
    }
  })
  if (!vertices) throw Error('Модель не отбрасывает тень ' + id)
}

// Вызывается в Chrome. Проверяем dispose именно ресурсов исходной машины:
// счётчик gl.info.memory включает кэши рендера и освещения всей сцены.
function start({ from, id, park }) {
  const { vehicles, advance, sim, gl, camera, scene, mirror, roadScene } = inspectPoer
  const old = vehicles[from]
  const next = vehicles[id]
  if (
    sim.current !== from ||
    !old.root.visible ||
    next.root.visible ||
    Object.keys(vehicles).length !== 2
  )
    throw Error('Неверное состояние перед сменой ' + from + ' → ' + id)
  const pending = new Set()
  old.root.traverse((mesh) => {
    if (!mesh.isMesh) return
    pending.add(mesh.geometry)
    if (mesh.customDepthMaterial) pending.add(mesh.customDepthMaterial)
    for (const material of [mesh.material].flat()) {
      pending.add(material)
      for (const texture of Object.values(material)) if (texture?.isTexture) pending.add(texture)
    }
  })
  if (old.wake) {
    pending.add(old.wakeMap)
    pending.add(old.wake.mesh.material)
    pending.add(old.wake.mesh.geometry)
  }
  const count = pending.size
  for (const resource of pending)
    resource.addEventListener('dispose', () => pending.delete(resource))

  const req = { id, park, name: park ? 'home' : 'drive' }
  let height = 0,
    frames = 0,
    peakTextures = 0,
    peakGeometries = 0
  window.tickExchange = (seconds) => {
    for (let i = 0; i < Math.round(seconds * 10) && sim.current === from; i++) {
      advance(0.1, req, {})
      if (
        ![...camera.position.toArray(), ...camera.quaternion.toArray(), camera.fov].every(
          Number.isFinite,
        )
      )
        throw Error('Некорректная камера')
      height = Math.max(height, camera.position.y)
      if (++frames % 5 === 0 || sim.current === id) {
        gl.render(scene, camera)
        peakTextures = Math.max(peakTextures, gl.info.memory.textures)
        peakGeometries = Math.max(peakGeometries, gl.info.memory.geometries)
      }
    }
  }
  window.finishExchange = () => {
    window.tickExchange(20)
    delete window.tickExchange
    delete window.finishExchange
    if (
      sim.current !== id ||
      !next.root.visible ||
      Object.keys(vehicles).length !== 1 ||
      old.root.parent ||
      old.wake?.mesh.parent ||
      roadScene.wake !== next.wake ||
      !!sim.boat !== (id === 'kater') ||
      old.root.getObjectByName('Driver') ||
      next.root.parent.children.length !== 1
    )
      throw Error('Незавершённая смена ' + from + ' → ' + id)
    if (!count || pending.size)
      throw Error(
        'Ресурсы ' + from + ' после смены: ' + [...pending].map((r) => r.type + '/' + r.name),
      )
    const driver = next.root.getObjectByName('Driver')
    if (driver.visible === park || !next.closed()) throw Error('Экипаж или оснащение ' + id)
    if (id === 'velo') {
      const { speed, x, s } = sim.road
      if (park ? speed !== 0 || Math.hypot(x - 76, s - 540) > 0.01 : speed <= 0 || x < 70)
        throw Error('Положение велосипеда ' + JSON.stringify({ speed, x, s }))
      const stand = next.group.getObjectByName('Kickstand')
      if (park ? Math.abs(stand.rotation.x) > 0.001 : stand.rotation.x > -1)
        throw Error('Подножка не соответствует состоянию ' + sim.mode)
      const wheels = next.definition.chassis.pivots
      if (wheels.length !== 2 || !wheels.every((name) => next.group.getObjectByName(name)))
        throw Error('Колёса велосипеда')
      const stray = []
      next.root.traverse((o) => {
        if (o.isLight || /^(Running_|Indicator_)/.test(o.name)) stray.push(o.name)
      })
      if (stray.length) throw Error('Лишняя оптика ' + stray)
    }
    return {
      ...gl.info.memory,
      peakTextures,
      peakGeometries,
      programs: gl.info.programs.length,
      road: roadScene.bindings,
      mirror: mirror.bindings,
      night: roadScene.night,
      height,
      frames,
      disposed: count,
    }
  }
  window.tickExchange(1)
}

// Два круга с тем же намерением. Проверяем каждый шаг, в том числе проход станции.
function ride(length) {
  const { sim, advance, gl, scene, camera } = inspectPoer
  const req = { id: 'velo', park: false, name: 'drive' }
  const { x, s, travel } = sim.road
  const laps = []
  for (let lap = 1; lap <= 2; lap++) {
    for (let i = 0; i < 960; i++) {
      advance(length / (960 * 6), req, {})
      if (sim.mode !== 'drive' || sim.road.speed !== 6) throw Error('Остановка без запроса')
      if (i % 120 === 0) gl.render(scene, camera)
    }
    const moved = sim.road.travel - travel
    if (Math.hypot(sim.road.x - x, sim.road.s - s, moved - lap * length) > 0.001)
      throw Error('Разрыв веломаршрута')
    laps.push(moved)
  }
  return laps
}
