import test from 'node:test'
import assert from 'node:assert/strict'
import { shoreLights } from '../src/world/shore.js'
import { bridge, promenade } from '../src/world/river.ts'

test('Блики идут по обоим берегам без скачка между кварталами, под мостом гаснут', () => {
  const { fixed, repeat, lamps, update } = shoreLights()
  const { start, length } = promenade
  for (const sign of [-1, 1]) {
    for (let x = start - 54; x < start; x += 12) fixed.push({ x, y: 5, z: sign * 19 })
    for (let x = start + 6; x < start + length; x += 12) repeat.push({ x, y: 5, z: sign * 19 })
  }
  for (const seam of [start, start + length, start + length * 78]) {
    let last = new Map()
    for (let n = -180; n <= 180; n++) {
      const x = seam + n / 10
      update(x, -2.6)
      const now = new Map()
      for (const p of lamps.value)
        if (p.w > 0) {
          assert.ok(Math.abs(p.x) < 21)
          assert.ok(Math.abs(p.z + 2.6) === 19)
          const key = [Math.round(p.x + x), p.z].join()
          assert.ok(!now.has(key))
          now.set(key, p.w)
        }
      assert.ok(now.size >= 4)
      if (n > -180)
        for (const k of new Set([...now.keys(), ...last.keys()]))
          assert.ok(Math.abs((now.get(k) ?? 0) - (last.get(k) ?? 0)) < 0.04)
      last = now
    }
  }
  fixed.push({ x: bridge.minX - 2, y: 4, z: 15 })
  update(bridge.minX + 2, -2.6)
  assert.ok(lamps.value.every((p) => !p.w))
})
