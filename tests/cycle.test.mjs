import { cycleDuration, cycleView, rideStart, rideEnd } from '../src/camera/cycle.ts'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { unpack } from '../src/world/masks.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cyclePoint, cycleLength, cycleStation } from '../src/world/cycle.ts'
import { surfaceGeometry } from '../src/world/cycleSurface.js'
import { cycleTrip, tripTime } from '../src/simulation/cycle.ts'

test('Велопетля — свободный подход, непрерывные курс и масштаб пути в метрах', () => {
  const { x, s } = cycleStation.cycle
  for (const lap of [-1, 0, 1, 2]) {
    const p = cyclePoint(lap * cycleLength)
    assert.deepEqual([p.x, p.s, p.dx, p.dz], [x, s, 0, -1])
  }
  let prior = cyclePoint(-0.1)
  for (let d = 0; d < cycleLength; d += 0.1) {
    const p = cyclePoint(d)
    assert.ok(Math.abs(Math.hypot(p.dx, p.dz) - 1) < 1e-10)
    assert.ok(Math.abs(Math.hypot(p.x - prior.x, p.s - prior.s) - 0.1) < 0.0001)
    assert.ok(Math.hypot(p.dx - prior.dx, p.dz - prior.dz) < 0.01, 'радиус меньше 10 м на ' + d)
    assert.ok(p.x >= x - 1e-8 && Math.abs(p.s - s) < 90)
    prior = p
  }
})
test('Велопетля — у полотна и газона нет нулевых нормалей у бордюра', () => {
  const geo = surfaceGeometry()
  const { position, normal } = geo.attributes
  assert.equal(normal.count, position.count)
  for (let i = 0; i < position.count; i++) {
    assert.equal(position.getY(i), position.getY(0))
    assert.deepEqual([normal.getX(i), normal.getY(i), normal.getZ(i)], [0, 1, 0], 'Вершина ' + i)
  }
  geo.dispose()
})

test('Отъезд и торможение сходятся на площадке, счётчик колёс не обнуляется', () => {
  for (const hz of [24, 60, 97]) {
    let prev = cycleTrip(0)
    assert.equal(prev.mode, 'park')
    for (let i = 1; i <= Math.ceil(hz * tripTime); i++) {
      const p = cycleTrip(i / hz)
      const dt = Math.min(1 / hz, tripTime - (i - 1) / hz)
      assert.ok(Math.abs(p.distance - prev.distance - dt * (p.speed + prev.speed) * 0.5) < 0.00003)
      assert.ok(p.speed >= 0 && p.distance >= prev.distance)
      prev = p
    }
    assert.deepEqual(prev, cycleTrip(0, 1))
    assert.equal(prev.distance, cycleLength)
  }
})

test('Камера замыкает путь и не делает скачка на стыках при разных экранах', () => {
  for (const aspect of [390 / 844, 1366 / 820]) {
    assert.deepEqual(cycleView(0, aspect).eye, cycleView(cycleDuration, aspect).eye)
    let last = cycleView(0, aspect)
    for (let frame = 1; frame < cycleDuration * 60; frame++) {
      const now = cycleView(frame / 60, aspect)
      assert.ok(now.eye.y > 1.8)
      assert.ok(now.aim.distanceTo(now.eye) > 3)
      const delta = now.eye.clone().sub(last.eye)
      delta.x += now.road.x - last.road.x
      delta.z -= now.road.s - last.road.s
      assert.ok(delta.length() < 0.65, 'скачок на ' + frame / 60)
      const direction = (p) => p.aim.clone().sub(p.eye)
      assert.ok(direction(now).angleTo(direction(last)) < 0.055, 'поворот на ' + frame / 60)
      last = now
    }
    for (const time of [rideStart, rideEnd]) {
      const { road } = cycleView(time, aspect)
      assert.equal(road.mode, 'park')
      assert.equal(road.x, cycleStation.cycle.x)
    }
  }
})

test('Одна запечённая карта парка только на постоянной станции', () => {
  const masks = unpack(gunzipSync(readFileSync('assets/environment/road-shadows.bin')))
  assert.equal(masks.filter((m) => m.park).length, 1)
  const { data, width, height } = masks[2].park.image
  assert.deepEqual([width, height], [576, 864])
  for (const { bridge, sides } of masks) {
    assert.deepEqual([bridge.image.width, bridge.image.height], [540, 540])
    for (const side of sides) assert.deepEqual([side.image.width, side.image.height], [324, 648])
  }
  assert.ok(data.some((v) => v < 128) && data.some((v) => v === 255))
  for (const m of masks) for (const tex of [m.bridge, ...m.sides, m.park]) tex?.dispose()
})
