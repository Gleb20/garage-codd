// Проверяем настоящие модели после загрузки в Chrome. Для сопоставимых
// ракурсов спереди и сзади используем копию камеры, ориентированную по кузову.
export async function checkManeuvers(page) {
  const results = []
  for (const [id, stops] of [
    ['poer', [1188, 108]],
    ['moskvich', [324, 540]],
    ['kamaz', [756, 972]],
    ['bus', [1188, 108]],
    ['moto', [1188, 108]],
  ]) {
    if (id !== 'poer') {
      await page.locator('[data-id=catalog]').click()
      await page.locator('button[data-car="' + id + '"]').click()
      await page.waitForFunction((id) => !!inspectPoer.vehicles[id], id)
    }
    results.push(await page.evaluate(drive, { id, stops }))
    await page.locator('main[data-mode=drive][data-car=' + id + ']').waitFor()
  }
  return results
}

async function drive({ id, stops }) {
  const { advance, scene, gl, sim, camera, roadScene, vehicles } = inspectPoer
  const { road } = sim
  const car = vehicles[id]
  const drive = { id, park: false, name: 'drive' }
  const frame = car.riderFrame ?? car.root
  const lamps = frame.children.filter((o) => o.name.startsWith('Indicator_'))
  const check = (ok, message) => {
    if (!ok) throw Error(id + ' s=' + road.s + ': ' + message)
  }
  check(lamps.length === 4, 'число указателей')
  if (id !== sim.current) for (let i = 0; i < 10; i++) advance(0.5, drive, {})
  check(id === sim.current && sim.mode === 'drive', 'смена модели')
  function step(dt, req, side) {
    advance(dt, req, {})
    check(road.indicator === side, 'сторона манёвра')
    const lit = side && Math.floor(road.elapsed / 0.36) % 2 === 0
    for (const lamp of lamps)
      check(lamp.visible === Boolean(lit && lamp.name.endsWith(side)), 'фаза ' + lamp.name)
    check(
      +document.getElementById('speed').textContent === Math.round(road.speed * 3.6),
      'спидометр',
    )
    check(roadScene.world.position.x === -road.x && car.root.rotation.y === road.yaw, 'поза')
  }
  const pixels = []
  const running = []
  const headlights = car.group.getObjectByName('HeadlightsOn')
  const lenses = frame.children.filter((o) => o.name.startsWith('Running_'))
  if (headlights) check(headlights.visible === roadScene.night, 'фары Poer')
  const showTail = !headlights || !roadScene.night
  check(
    lenses.length === 4 && lenses.every((l) => l.visible === (l.position.z < 0 || showTail)),
    'дневные габариты и ночной свет',
  )

  async function capture(side) {
    const view = camera.clone()
    view.clearViewOffset()
    view.fov = 32
    view.updateProjectionMatrix()
    const gpu = gl.getContext()
    const { drawingBufferWidth: w, drawingBufferHeight: h } = gpu
    for (const lamp of lamps.filter((o) => o.visible)) {
      const z = lamp.position.z
      const distance =
        Math.max(car.height * 0.6, (car.width * 0.63) / view.aspect) /
        Math.tan((Math.PI * 16) / 180)
      view.position
        .set(0, car.height * 0.52, z + Math.sign(z) * distance)
        .applyQuaternion(car.root.quaternion)
      view.lookAt(0, car.height * 0.49, 0)
      gl.render(scene, view)
      function sample(target) {
        const p = target.getWorldPosition(target.position.clone()).project(view)
        const rgba = new Uint8Array(4)
        gpu.readPixels(
          Math.floor(((p.x + 1) * w) / 2),
          Math.floor(((p.y + 1) * h) / 2),
          1,
          1,
          gpu.RGBA,
          gpu.UNSIGNED_BYTE,
          rgba,
        )
        return rgba
      }
      const rgba = sample(lamp)
      const [r, g, b] = rgba
      check(r > 230 && g > 125 && g < 215 && b < 85, lamp.name + ' RGB ' + rgba)
      pixels.push({ name: lamp.name, r, g, b })
      if (z < 0 || showTail) {
        for (const target of lenses.filter((o) => o.name.endsWith(side) && o.position.z * z > 0)) {
          const rgb = sample(target)
          const [red, green, blue] = rgb
          check(
            z < 0 ? red > 215 && green > 215 && blue > 215 : red > 230 && green < 100 && blue < 90,
            target.name + ' RGB ' + rgb,
          )
          running.push({ name: target.name, rgb: Array.from(rgb) })
        }
      }
      await window.save(id + '-' + lamp.name, gl.domElement.toDataURL('image/jpeg', 0.95))
    }
    const sign = side === 'right' ? 1 : -1
    // Остаёмся под пролётом даже при узком портретном кадре.
    view.position.set(sign * 0.65, 5.85, id === 'bus' ? 13 : 7.9)
    view.fov = view.aspect < 1 ? 75 : 48
    view.updateProjectionMatrix()
    view.lookAt(0, 0, -1)
    gl.render(scene, view)
    await window.save(id + '-lane-' + side, gl.domElement.toDataURL('image/jpeg', 0.95))
  }
  for (const stop of stops) {
    const target = stop + Math.ceil((road.s + 149.1 - stop) / 1296) * 1296
    step((target - 149.1 - road.s) / road.speed, drive, null)
    check(road.x === -3.75 && road.speed === 80 / 3.6, 'вторая полоса')
    for (const park of [true, false]) {
      const req = park ? { id, park, name: 'home' } : drive
      const side = park ? 'right' : 'left'
      if (!park) {
        step(0.24, req, null)
        check(road.mode === 'park' && road.speed === 0, 'возврат водителя до старта')
        step(0.24, req, side)
      } else step(0, req, side)
      step(0.45, req, side)
      if (!park) {
        step(road.ramp - road.elapsed, req, side)
        check(road.x === 0, 'начало возврата')
      }
      step((park ? 0.97 : road.ramp + 1.36) - road.elapsed, req, side)
      check(road.x < -0.5 && road.x > -3.25 && road.speed === 80 / 3.6, 'перестроение')
      if (stop === stops[0]) await capture(side)
      if (park) {
        step(road.approach - road.elapsed, req, side)
        check(Math.abs(road.x) < 1e-8 && road.station === target, 'съезд')
        step(3, req, side)
        check(road.speed > 0 && road.speed < 80 / 3.6, 'торможение')
      }
      step(road.remaining, req, null)
      check(
        road.s === (park ? target : target + 149) && road.x === (park ? 46 : -3.75),
        'конец манёвра',
      )
    }
  }
  check(pixels.length === 4, 'видимость четырёх рассеивателей')
  check(running.length === (showTail ? 4 : 2), 'видимость фар и габаритов')
  return { id, stops, pixels, running }
}
