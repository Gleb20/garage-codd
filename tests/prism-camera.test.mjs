import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PerspectiveCamera, Vector3 } from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { fleet } from '../src/vehicles/registry.ts'
import { cameraRig } from '../src/camera/controller.js'
import { clearBoard, projectView } from '../src/camera/prism.js'
import { boardSites, loop } from '../src/world/ring.ts'
import { mechanism, turn, pitch, apothem } from '../src/simulation/prism.ts'
import { blade } from '../src/world/prismatron.js'
import { journey, cruise } from '../src/simulation/journey.ts'

test('Поочерёдно все три лицевые стороны попадают в физические координаты полосы', () => {
  const { slot, position, uv, normal } = blade().attributes
  assert.equal(slot.count, 60)
  for (let i = 0; i < slot.count; i++) {
    const face = slot.getX(i)
    if (face < 0) continue
    const front = (a) =>
      new Vector3().fromBufferAttribute(a, i).applyAxisAngle(new Vector3(0, 1, 0), face * turn)
    const p = front(position)
    assert.ok(front(normal).z > 0.99999)
    assert.ok(Math.abs(p.z - apothem) < 1e-6)
    assert.ok(Math.abs(p.x - (uv.getX(i) - 0.5) * pitch) < 1e-6)
    assert.ok(Math.abs(p.y - (uv.getY(i) - 0.5) * 3) < 1e-6)
  }
})

test('Пять машин · кнопка на скорости, ручной ракурс щита и просвет при подлёте', (t) => {
  const before = globalThis.matchMedia
  globalThis.matchMedia = () => ({ matches: false })
  t.after(() => {
    globalThis.matchMedia = before
  })
  for (const site of boardSites)
    for (const [width, height] of [
      [1366, 820],
      [390, 844],
      [320, 568],
      [844, 390],
    ]) {
      const size = { width, height }
      for (const model of fleet.filter((m) => m.route === 'road')) {
        const camera = new PerspectiveCamera(35.8, width / height, 0.045, 420)
        camera.position.set(-6, 3, -7)
        const orbit = new OrbitControls(camera, null)
        orbit.domElement = new EventTarget()
        const rig = cameraRig(orbit, camera, size, model.views)
        rig.vehicle(model.dimensions.length, model.dimensions.height, model.views)
        rig.focus('drive', true)
        const shift = site.s - 208
        const drive = journey(47 + shift)
        const { road } = drive
        let shortcut,
          rect,
          visible = 0
        const ui = {
          current: {
            reserve: () => ({ top: 64, bottom: 112 }),
            place: (on, r) => {
              shortcut = on
              rect = r
            },
            show() {},
          },
        }
        const scene = { cutaway: { value: 1 }, billboard: { update() {} } }
        const look = projectView(
          camera,
          orbit,
          { current: model.id, mode: 'drive', road, prism: mechanism() },
          rig,
          scene,
          () => size,
          () => {},
          ui,
        )
        const context = () =>
          model.id + ' ' + width + ' s=' + road.s + ' ' + camera.position.toArray()
        function clearance() {
          const x = camera.position.x + road.x,
            y = camera.position.y,
            s = road.s - camera.position.z
          assert.ok(Math.abs(s - site.s) > 1.1 || Math.abs(x - site.x) > 3.3 || y > 11.2, context())
          assert.ok(
            s < 187.8 + shift || s > 244.2 + shift || Math.abs(x - 8.35) > 0.39 || y > 4.3,
            context(),
          )
          assert.ok(
            Math.abs(s - shift - 213) > 1.2 || x > 8.2 || x < -38 || y < 5.7 || y > 8.8,
            context(),
          )
          assert.ok(
            Math.abs(s - shift - 213) > 1.2 || Math.abs(x - 7.6) > 0.45 || y > 8.8,
            context(),
          )
          for (const z of [86, 130, 174])
            assert.ok(
              Math.abs(z + shift - s) > 0.43 || Math.abs(x - 4.72) > 0.36 || y > 11.45,
              context(),
            )
        }
        for (let s = 48; s <= 260; s++) {
          drive.step(1 / cruise)
          rig.frame(1 / cruise, road)
          look.project()
          clearance()
          assert.equal(shortcut, site.s - road.s >= 6 && site.s - road.s <= 92, context())
          // Видимую поверхность можно нажать и без автоповорота.
          if (s === 110) {
            rig.focus('drive')
            orbit.dispatchEvent({ type: 'start' })
            camera.position.set(-4.3, orbit.target.y + 0.66, 18)
            orbit.update()
            orbit.dispatchEvent({ type: 'end' })
          }
          if (
            rect &&
            rect.x >= 0 &&
            rect.y >= 65 &&
            rect.x + rect.w <= width &&
            rect.y + rect.h < height - 90
          )
            visible++
          if (s < 117 || s > 201) continue
          const position = camera.position.clone()
          look.command('open')
          assert.ok(look.paused)
          for (let i = 0; i < 167; i++) {
            look.frame(1 / 120)
            clearance()
          }
          look.command('back')
          look.frame(1.4)
          assert.ok(camera.position.distanceTo(position) < 1e-6)
        }
        assert.ok(visible / cruise >= 1.8, context() + ' visible ' + visible)
      }
    }
})

test('Защита объектива у рамы и опоры при ручном обходе и переносе начала координат', () => {
  for (const site of boardSites)
    for (const s of [site.s - loop, site.s, site.s + loop])
      for (const x of [-3.75, 0, 46]) {
        for (let i = -32; i <= 32; i++)
          for (let j = -10; j <= 10; j++) {
            const eye = new Vector3(site.x - x + i / 10, 9, j / 10)
            clearBoard(eye, { s, x })
            assert.ok(eye.x + x < 7.4)
          }
      }
})

test('Кино не перехватывается, выбор на МКАД зафиксирован до возврата', () => {
  const camera = new PerspectiveCamera(35, 1, 0.045, 420)
  camera.position.set(0, 3, 10)
  camera.setViewOffset(640, 640, 0, 0, 640, 640)
  const orbit = { enabled: true }
  const sim = { mode: 'drive', current: 'poer', road: { x: -3.75, s: 597 }, prism: mechanism() }
  let offered, view
  const ui = {
    current: {
      reserve: () => ({ top: 60, bottom: 120 }),
      place: (on) => {
        offered = on
      },
      show: (state) => {
        view = state
      },
    },
  }
  const look = projectView(
    camera,
    orbit,
    sim,
    {},
    { billboard: { update() {} } },
    () => ({ width: 640, height: 640 }),
    () => {},
    ui,
  )
  for (const [current, mode] of [
    ['velo', 'drive'],
    ['kater', 'drive'],
    ['poer', 'swap'],
    ['poer', 'enter'],
    ['poer', 'leave'],
    ['poer', 'park'],
  ]) {
    Object.assign(sim, { current, mode })
    look.project()
    assert.equal(offered, false)
    look.command('open')
    assert.equal(look.paused, false)
  }
  sim.mode = 'drive'
  const start = camera.position.clone()
  look.project()
  assert.equal(offered, true)
  assert.equal(look.paused, false)
  assert.ok(camera.position.equals(start))
  look.command('open')
  assert.equal(view.index, 4)
  assert.equal(view.ready, false)
  // Даже если внешний код переставил маршрут к первому щиту, сохраняем второй.
  sim.road.s = 150
  look.project()
  look.command('resize')
  look.frame(1.4)
  assert.equal(view.index, 4)
  assert.equal(view.ready, true)
  assert.ok(Math.abs(camera.position.z - (-43 + 7.5)) < 1e-6)
  look.command(-1)
  look.frame(1.4)
  assert.equal(view.index, 3)
  look.command('back')
  look.frame(0.7)
  assert.equal(view.index, 3)
  assert.equal(view.ready, false)
  look.frame(0.7)
  assert.equal(view, null)
  assert.ok(orbit.enabled && camera.position.equals(start))
  look.project()
  look.command('open')
  assert.equal(view.index, 7)
})
