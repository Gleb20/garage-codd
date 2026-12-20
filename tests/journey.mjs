import { lane, block, approach, laneLead } from '../src/world/ring.ts'
import { journey, cruise, branch, entry, coachPath, revealAt } from '../src/simulation/journey.ts'
import assert from 'node:assert/strict'
import { Box3 } from 'three'
import { geometry } from './vehicle.mjs'
import { fleet } from '../src/vehicles/registry.ts'
import { edge } from '../src/world/roadbed.js'

// Проверяем физический пробег при подаче секции, включая границу круга.
let runs = 0,
  fastest = Infinity,
  slowest = 0
for (const dt of [1 / 120, 1 / 60, 1 / 24, 0.09]) {
  for (let offset = -block; offset < block; offset += 0.75) {
    const { road, begin, step } = journey(offset)
    let stop
    for (const mode of ['park', 'drive']) {
      let n = 0
      const time = begin()
      if (mode === 'park') {
        fastest = Math.min(fastest, time)
        slowest = Math.max(slowest, time)
      }
      while (road.mode !== mode) {
        assert(++n < 2000)
        const { yaw, s, x, remaining, travel, elapsed } = road
        const d = step(dt)
        if (mode === 'park' && x < 0) assert(road.x - x < dt * 4.5, 'Резкая смена полосы')
        if (mode === 'drive' && road.mode === 'drive') {
          const extra = cruise * Math.max(0, dt - remaining)
          assert(Math.abs(road.s - stop - approach - laneLead - extra) < 1e-8)
          assert(Math.abs(d - dt * cruise) < 1e-8)
          assert(Math.abs(road.travel - travel - dt * cruise) < 1e-8)
        }
        assert(d >= 0 && d <= dt * cruise + 1e-8)
        assert(road.speed >= 0 && road.speed <= cruise)
        assert(road.s >= s - 1e-8)
        assert(mode === 'park' ? road.x >= x - 1e-8 : road.x <= x + 1e-8)
        assert(Math.abs(yaw - road.yaw) < dt * 1.6)
        const offset = elapsed < revealAt && road.elapsed >= revealAt ? road.staging : 0
        assert(d + 1e-8 >= Math.hypot(road.s - s - offset, road.x - x) - 0.00002)
        if (road.x > 0) {
          stop = road.station
          const r = Math.abs(road.s - stop)
          assert(Math.abs(road.x - (mode === 'park' ? entry(r) : branch(r)).x) < 1e-7)
          assert(mode === 'park' ? road.s <= stop : road.s >= stop)
          assert(r <= approach)
          if (r <= 23) assert.equal(road.x, lane)
        }
      }
      assert.equal(road.speed, mode === 'park' ? 0 : cruise)
      assert.equal(road.x, mode === 'park' ? lane : -3.75)
      assert.equal(((stop - block / 2) % block) + 0, 0)
      if (mode === 'park') assert.equal(road.s, stop)
      else assert(Math.abs(road.s - stop - approach - laneLead - (n * dt - time) * cruise) < 1e-8)
      assert(Math.abs(road.yaw) < 1e-6)
    }
    runs++
  }
}

// Разметка и ограждения остаются на полотне при обоих направлениях движения.
// Поперечные смещения заданы по нормали к branch, независимо от пути машины.
const obstacles = []
for (const z of [60.75, 62.25, 63.75]) obstacles.push([4.44, z, 0.77])
for (const z of [80, 81, 82, 83, 84]) obstacles.push([6.5, z, 0.23])
for (const z of [72.69, 73.31]) obstacles.push([9.24, z, 0.15])
const markings = []
for (const side of [-1, 1]) {
  for (let i = 260; i <= (side < 0 ? 630 : 880); i++)
    obstacles.push([...edge(i / 10, side * 3.16), 0.08])
  for (let i = 230; i <= (side < 0 ? 730 : 830); i++)
    markings.push([...edge(i / 10, side * 2.19), 0.085])
}

function clearance(path, halfWidth, halfLength, tireEnvelope) {
  let gap = Infinity,
    paint = Infinity
  for (let i = 0; i <= approach * 40; i++) {
    const r = i / 40,
      { x, cos, sin } = path(r)
    function measure(points, minimum, w = halfWidth, l = halfLength) {
      for (const [a, z, margin] of points) {
        const u = Math.abs((a - x) * cos + (z - r) * sin) - w
        const v = Math.abs((a - x) * sin - (z - r) * cos) - l
        if (u > minimum + margin || v > minimum + margin) continue
        const distance = Math.hypot(Math.max(0, u), Math.max(0, v)) - margin
        assert(distance > 0, `Пересечение при x=${a}, z=${z}, r=${r}`)
        minimum = Math.min(minimum, distance)
      }
      return minimum
    }
    gap = measure(obstacles, gap)
    paint = measure(markings, paint, ...(tireEnvelope ?? []))
  }
  return { gap, paint }
}

// Сохраняем контрольный прямоугольник 7,7 × 2,8 м. Для реальных GLB учитываем
// больший из двух свесов и выступы с обеих сторон относительно центра вращения.
const envelopes = [['7.7 × 2.8', 1.4, 3.85]]
for (const model of fleet.filter((v) => v.route !== 'water')) {
  const [id, car] = await geometry(model)
  const envelope = new Box3().setFromObject(car.root, true)
  if (id === 'moto') {
    // Собираем габарит с наклоном, поворотом вилки и ходом подвески.
    // Курс применяет clearance, поэтому здесь расширяем прямоугольник в системе ТС.
    const { road, begin, step } = journey()
    car.steer(0, cruise, 0)
    for (const mode of ['park', 'drive']) {
      begin()
      while (road.mode !== mode) {
        car.roll(step(1 / 60, model.chassis.wheelbase))
        car.steer(road.turn, road.speed, 1 / 60)
        envelope.expandByObject(car.root, true)
      }
    }
    assert.ok(envelope.max.x > 0.8 && envelope.min.x < -0.8)
  }
  const { min, max } = envelope
  if (id === 'bus') {
    // Зеркала высоко над краской. До препятствий проверяем весь
    // прямоугольник с зеркалами, до полосы — все восемь шин с поворотом.
    const wheels = new Box3()
    for (let i = -45; i <= 45; i++) {
      car.steer(i / 100)
      for (const name of model.chassis.pivots)
        wheels.expandByObject(car.group.getObjectByName(name), true)
    }
    const tires = [Math.max(-wheels.min.x, wheels.max.x), Math.max(-wheels.min.z, wheels.max.z)]
    const gap = clearance(coachPath, Math.max(-min.x, max.x), Math.max(-min.z, max.z), tires)
    console.log(id, { tires, enter: gap, leave: gap })
  } else envelopes.push([id, Math.max(-min.x, max.x), Math.max(-min.z, max.z)])
}
const gaps = envelopes.map(([id, w, l]) => ({
  id,
  enter: clearance(entry, w, l),
  leave: clearance(branch, w, l),
}))
console.log({
  runs,
  fastest,
  slowest,
  minimum: Math.min(...gaps.flatMap(({ enter, leave }) => [enter.gap, leave.gap])),
})
for (const { id, enter, leave } of gaps) console.log(id, { enter, leave })
