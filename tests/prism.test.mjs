import { test } from 'node:test'
import assert from 'node:assert/strict'
import { loop } from '../src/world/ring.ts'
import {
  mechanism,
  projects,
  turn,
  count,
  rotation,
  crossSection,
  pitch,
  lapCount,
  duration,
} from '../src/simulation/prism.ts'

test('Три стороны · ход меняет только ставшую скрытой сторону, повторы заблокированы', () => {
  const m = mechanism()
  assert.deepEqual(m.faces, [0, 1, 7])
  for (const d of [1, -1, 1, -1]) {
    for (let k = 0; k < 8; k++) {
      const before = m.faces.slice(),
        index = m.index
      assert.equal(m.start(d), true)
      assert.equal(m.start(-d), false)
      m.step(duration - 0.001)
      assert.deepEqual(m.faces, before)
      assert.equal(m.index, index)
      assert.equal(m.moving, true)
      m.step(0.002)
      assert.equal(m.moving, false)
      assert.equal(m.index, (index + d + 8) % 8)
      for (const i of [-1, 0, 1]) {
        const slot = (m.front + i + 3) % 3
        assert.equal(m.faces[slot], (m.index + i + 8) % 8)
        assert.equal(m.faces[slot] !== before[slot], i === d)
      }
    }
  }
  assert.equal(projects.length, 8)
})

test('Счёт кругов по s, не по локальной координате камеры', () => {
  assert.equal(lapCount(47, loop - 0.01), 0)
  assert.equal(lapCount(loop - 0.01, loop), 1)
  assert.equal(lapCount(loop, loop + 208), 0)
  assert.equal(lapCount(208, 3 * loop + 208), 3)
  const m = mechanism()
  m.start(-1)
  m.step(0, true)
  m.advanceLaps(3)
  m.step(duration)
  assert.equal(m.index, 2)
  assert.equal(m.moving, false)
  assert.deepEqual(m.faces, [3, 1, 2])
})

// Разделяющие оси всех рёбер двух соседних ламелей с реальными фасками.
function polygon(a, x) {
  return crossSection.map(([u, v]) => [
    x + u * Math.cos(a) + v * Math.sin(a),
    v * Math.cos(a) - u * Math.sin(a),
  ])
}
function separation(a, b) {
  let gap = -Infinity
  for (const p of [a, b])
    for (let i = 0; i < p.length; i++) {
      const [x, y] = p[i],
        [u, v] = p[(i + 1) % p.length]
      const len = Math.hypot(u - x, v - y)
      const dot = ([s, t]) => ((v - y) * s + (x - u) * t) / len
      const l = a.map(dot),
        r = b.map(dot)
      gap = Math.max(gap, Math.min(...r) - Math.max(...l), Math.min(...l) - Math.max(...r))
    }
  return gap
}

test('Волна 120° · зазор соседей и торцевых стоек на всём ходе в обе стороны', () => {
  assert.equal(turn, (Math.PI * 2) / 3)
  assert.equal(count * pitch, 6)
  for (const d of [1, -1]) {
    let min = Infinity
    const left = d === 1 ? 0 : count - 2
    for (let i = 0; i <= 3000; i++) {
      const t = (duration * i) / 3000
      const a = polygon(rotation(left, t, d), 0),
        b = polygon(rotation(left + 1, t, d), pitch)
      min = Math.min(min, separation(a, b))
      assert.ok(a.every(([x]) => Math.abs(x) < pitch / 2 + 0.014))
    }
    assert.ok(min > 0.0005, String(min))
    for (let i = 0; i < count; i++) {
      assert.equal(Math.abs(rotation(i, 0, d)), 0)
      assert.equal(rotation(i, duration, d), turn * d)
    }
  }
})

import { traffic } from '../src/simulation/traffic.ts'
import { Group } from 'three'
import { cruise } from '../src/simulation/journey.ts'

test('Дорожная симуляция · невидимые круги, обгон на границе и перелёт к велосипеду', () => {
  const cars = Object.fromEntries(
    ['poer', 'moskvich', 'velo'].map((id) => [
      id,
      { root: new Group(), roll() {}, length: 5, wheelbase: 1.1, height: 2 },
    ]),
  )
  const sim = traffic(
    cars,
    'poer',
    { focus() {}, vehicle() {}, exchange() {}, flyover() {}, reducedMotion: true },
    () => {},
  )
  const drive = (id, dt) => sim.frame(dt, { id, name: 'drive', park: false }, {})
  drive('poer', (3 * loop - 48) / cruise)
  assert.equal(sim.prism.index, 2)
  drive('moskvich', 0.1)
  assert.equal(sim.prism.index, 3)
  drive('velo', 0)
  drive('velo', 61)
  drive('poer', 0)
  assert.equal(sim.current, 'poer')
  assert.equal(sim.prism.index, 3)
  drive('poer', loop / cruise)
  assert.equal(sim.prism.index, 4)
})

test('Подача обочины и перенос к велостанции не прибавляют пробег круга', () => {
  const cars = Object.fromEntries(
    ['poer', 'velo'].map((id) => [
      id,
      { root: new Group(), roll() {}, length: 5, wheelbase: 1.1, height: 2 },
    ]),
  )
  const sim = traffic(
    cars,
    'poer',
    { focus() {}, vehicle() {}, exchange() {}, flyover() {}, reducedMotion: true },
    () => {},
  )
  const drive = (dt, park = false, id = 'poer') =>
    sim.frame(dt, { id, name: park ? 'home' : 'drive', park }, {})
  const first = sim.road.s
  drive(0, true)
  assert.ok(sim.road.staging > 0)
  drive(sim.road.remaining, true)
  assert.equal(sim.mode, 'park')
  drive(0)
  drive(sim.road.remaining)
  assert.equal(sim.mode, 'drive')
  const distance = first + sim.road.travel
  assert.ok(distance < sim.road.s)
  drive(0, false, 'velo')
  drive(90, false, 'velo')
  drive(0)
  assert.equal(sim.current, 'poer')
  assert.ok(sim.road.s > distance)
  drive((loop - distance - 0.1) / cruise)
  assert.ok(sim.road.s > loop)
  assert.equal(sim.prism.index, 0)
  drive(0.2 / cruise)
  assert.equal(sim.prism.index, 1)
  drive(loop / cruise)
  assert.equal(sim.prism.index, 2)
})
