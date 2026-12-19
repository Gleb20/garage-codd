import { lane, block, approach, laneLead } from '../src/world/ring.ts'
import { journey, cruise, branch, entry } from '../src/simulation/journey.ts'
import assert from 'node:assert/strict'

// Sample every approach, including either side of the wrap. A cinematic
// acceleration on the straight can advance several simulated frames at once.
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
        assert(++n < 1500)
        const { yaw, s, x, remaining, travel } = road
        const d = step(dt)
        if (mode === 'park' && x < 0) assert(road.x - x < dt * 4.5, 'Резкая смена полосы')
        if (mode === 'drive' && road.mode === 'drive') {
          const extra = cruise * Math.max(0, dt - remaining)
          assert(Math.abs(road.s - stop - approach - laneLead - extra) < 1e-8)
          assert(Math.abs(d - dt * cruise) < 1e-8)
          assert(Math.abs(road.travel - travel - dt * cruise) < 1e-8)
        }
        assert(d >= 0 && d <= dt * cruise * 4.8)
        assert(road.speed >= 0 && road.speed <= cruise)
        assert(road.s >= s - 1e-8)
        assert(mode === 'park' ? road.x >= x - 1e-8 : road.x <= x + 1e-8)
        assert(Math.abs(yaw - road.yaw) < dt * 1.6)
        assert(d + 1e-8 >= Math.hypot(road.s - s, road.x - x) - 0.00002)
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

// Test a conservative 7.7 x 2.8 m rectangle against roadside hard points,
// on both paths. Fixed obstacles follow the road even where the car deviates.
let minimum = Infinity
for (const path of [entry, branch])
  for (let i = 0; i < approach * 40; i++) {
    const r = i / 40,
      { x, cos, sin } = path(r)
    function clear(a, z, margin) {
      const u = Math.abs((a - x) * cos + (z - r) * sin) - 1.4
      const v = Math.abs((a - x) * sin - (z - r) * cos) - 3.85
      const distance = Math.hypot(Math.max(0, u), Math.max(0, v)) - margin
      minimum = Math.min(minimum, distance)
      assert(distance > 0, `intersection at x=${a}, z=${z}, station ${r}`)
    }
    for (const z of [60.75, 62.25, 63.75]) clear(4.44, z, 0.77)
    for (const z of [80, 81, 82, 83, 84]) clear(6.5, z, 0.23)
    for (const z of [72.69, 73.31]) clear(9.24, z, 0.15)
    for (let n = 26; n <= 88; n += 0.1) {
      const b = branch(n)
      for (const shift of [3.16, -3.16]) {
        if (shift < 0 && n > 63) continue
        clear(b.x + shift * b.cos, n + shift * b.sin, 0.08)
      }
    }
  }
console.log({ runs, fastest, slowest, minimum })
