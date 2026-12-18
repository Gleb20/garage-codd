import { test } from 'node:test'
import assert from 'node:assert/strict'
import { journey } from '../src/simulation/journey.ts'
import { sectors, block, loop, ownsTile, relativeZ, serviceActive } from '../src/world/ring.ts'

test('За круг шесть разных плит, три развязки и по одному месту для каждого объекта', () => {
  assert.equal(block, 216)
  assert.equal(loop, 1296)
  assert.deepEqual(
    [-648, 648, 1944].map((s) => relativeZ(s, 0)),
    [-648, -648, -648],
  )
  assert.deepEqual(
    sectors.map((s) => s.crossing),
    [0, 216, 432, 648, 864, 1080],
  )
  assert.deepEqual(
    sectors.filter((s) => s.interchange).map((s) => s.index),
    [0, 2, 4],
  )
  assert.deepEqual(
    sectors.map((s) => s.exit),
    [12, 228, 444, 660, 876, 1092],
  )
  assert.deepEqual(
    sectors.map((s) => s.stop),
    [108, 324, 540, 756, 972, 1188],
  )
  assert.deepEqual(
    sectors.map((s) => s.merge),
    [204, 420, 636, 852, 1068, 1284],
  )
  for (const key of ['station', 'bridge', 'prismatron']) {
    assert.equal(sectors.filter((s) => s[key]).length, 1)
  }
  const { station } = sectors[2]
  assert.deepEqual([station.s, station.x, station.cycle.x, station.cycle.s], [540, 46, 76, 540])
  const { prismatron } = sectors[1]
  assert.deepEqual([prismatron.s, prismatron.width, prismatron.height], [208, 6, 3])
  assert.equal(sectors[5].bridge.s, 1080)
  assert.equal(sectors[5].interchange, undefined)
})

test('У каждого стыка один владелец, смежные половины обочины сходятся и на шве 5 → 0', () => {
  for (const lap of [-2, -1, 0, 1, 2]) {
    for (const { index, crossing, stop } of sectors) {
      const next = sectors[(index + 1) % sectors.length]
      for (const offset of [-0.01, 0, 0.01]) {
        for (const seam of [crossing, stop]) {
          const s = lap * loop + seam + offset
          const tiles = sectors.filter((tile) => ownsTile(relativeZ(s, tile.crossing)))
          assert.deepEqual(
            tiles.map((t) => t.index),
            [seam === stop && offset >= 0 ? next.index : index],
          )
          assert.ok(Math.abs(relativeZ(s, seam) - offset) < 1e-10)
        }
        const s = lap * loop + stop + offset
        assert.ok(Math.abs(relativeZ(s, crossing) - 108 - relativeZ(s, stop)) < 1e-10)
        assert.ok(Math.abs(relativeZ(s, next.crossing) + 108 - relativeZ(s, stop)) < 1e-10)
      }
    }
  }
})

test('Для каждого запроса сохраняются ближайший съезд, запас 53 м и время до остановки', () => {
  for (const lap of [-1, 0, 1]) {
    for (let i = 0; i < 6; i++) {
      const limit = lap * 1296 + i * 216 + 12 - 53
      for (const delta of [-215.99, -0.01, 0, 0.01, 85, 173]) {
        const start = limit + delta
        const stop = lap * 1296 + i * 216 + 108 + (delta > 0 ? 216 : 0)
        const { road, begin, step } = journey(start)
        const duration = begin()
        const coast = (stop - 96 - start) / (80 / 3.6)
        assert.equal(duration, 6.9 + Math.min(coast, 1.82 + 0.2 * coast))
        step(0.89)
        assert.equal(road.station, null)
        step(0.02)
        assert.equal(road.station, stop)
        step(duration)
        assert.deepEqual([road.mode, road.s, road.x], ['park', stop, 46])
        step(begin())
        assert.deepEqual([road.mode, road.s, road.station], ['drive', stop + 96, null])
      }
    }
  }
})

test('Временная обочина удерживается до ухода из кадра и не остаётся на следующем круге', () => {
  for (const sector of sectors) {
    const home = sector.index === 2
    for (const lap of [-1, 0, 1]) {
      const target = sector.stop + lap * loop
      assert.equal(serviceActive(sector, undefined, -400, true), home)
      assert.equal(serviceActive(sector, target, -180, false), true)
      assert.equal(serviceActive(sector, null, 386, true), true)
      assert.equal(serviceActive(sector, null, 387, true), home)
      assert.equal(serviceActive(sector, target + 216, 0, home), home)
    }
  }
})
