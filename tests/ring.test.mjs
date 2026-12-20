import { cameraAnchors } from '../src/camera/anchors.ts'
import { streetLights } from '../src/world/night.js'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  Group,
  BoxGeometry,
  CylinderGeometry,
  MeshStandardMaterial,
  Box3,
  Vector3,
  Triangle,
} from 'three'
import { interchange } from '../src/world/interchanges.js'
import { edge } from '../src/world/roadbed.js'
import { journey } from '../src/simulation/journey.ts'
import {
  sectors,
  block,
  loop,
  approach,
  ground,
  ownsTile,
  relativeZ,
  serviceActive,
} from '../src/world/ring.ts'

test('За круг шесть разных плит, три развязки и два постоянных щита', () => {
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
  for (const key of ['station', 'bridge']) {
    assert.equal(sectors.filter((s) => s[key]).length, 1)
  }
  const { station } = sectors[2]
  assert.deepEqual([station.s, station.x, station.cycle.x, station.cycle.s], [540, 46, 76, 540])
  assert.deepEqual(
    sectors
      .filter((v) => v.prismatron)
      .map(({ index, prismatron: p }) => [
        index,
        p.s,
        p.x,
        p.y,
        p.width,
        p.height,
        p.projectOffset,
      ]),
    [
      [1, 208, 10.5, 9, 6, 3, 0],
      [3, 640, 10.5, 9, 6, 3, 4],
    ],
  )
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
        assert.ok(duration >= 12.7 && duration < 15.8)
        assert.equal(road.staging % 36, 0)
        assert.ok(stop - start - road.staging >= 149 && stop - start - road.staging <= 217)
        step(0.89)
        assert.equal(road.station, null)
        step(road.staging ? 0.24 : 0.02)
        assert.equal(road.station, stop)
        step(duration)
        assert.deepEqual([road.mode, road.s, road.x], ['park', stop, 46])
        const leave = begin()
        step(road.ramp)
        assert.deepEqual([road.mode, road.s, road.x, road.station], ['leave', stop + 96, 0, stop])
        step(leave - road.ramp)
        assert.deepEqual(
          [road.mode, road.s, road.x, road.station],
          ['drive', stop + 149, -3.75, null],
        )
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

test('Пролёты и подходы остаются в пределах плит и не пересекают две правые полосы', () => {
  const materials = {
    solid: new MeshStandardMaterial(),
    steel: new MeshStandardMaterial(),
    box: new BoxGeometry(),
    pole: new CylinderGeometry(0.7, 1, 1, 8),
  }
  for (const sector of sectors) {
    const group = new Group()
    const lights = streetLights()
    const paths = interchange(group, { ...materials, lights }, sector)
    lights.finish()
    lights.toggle(true)
    assert.equal(!!group.getObjectByName('Street_glow')?.visible, !!sector.interchange)
    lights.toggle(false)
    assert.ok(!group.getObjectByName('Street_glow')?.visible)
    lights.dispose()
    assert.equal(paths.length, [3, 0, 4, 0, 2, 0][sector.index])
    const box = new Box3().setFromObject(group)
    assert.equal(box.isEmpty(), !sector.interchange)
    assert.ok(box.min.z > -block / 2 && box.max.z < block / 2)
    if (!sector.interchange) continue
    // Пролёты и оголовки опор собраны в общую сетку отдельно от инстансов.
    const corridor = new Box3(new Vector3(-5.625, 0, -108), new Vector3(1.98, 3.65, 108))
    const { index, attributes } = group.getObjectByName('Путепровод').geometry
    const face = new Triangle()
    for (let i = 0; i < index.count; i += 3) {
      face.a.fromBufferAttribute(attributes.position, index.getX(i))
      face.b.fromBufferAttribute(attributes.position, index.getX(i + 1))
      face.c.fromBufferAttribute(attributes.position, index.getX(i + 2))
      assert.ok(!corridor.intersectsTriangle(face))
    }
  }
})

test('Оба края каждого съезда проходят вне резерва моста и обоих щитов', () => {
  const { bridge } = sectors[5]
  const signs = sectors.map((v) => v.prismatron).filter(Boolean)
  assert.equal(bridge.y, ground.roadY)
  assert.ok(bridge.waterY < ground.y && ground.y < bridge.y)
  assert.ok(bridge.channelWidth < bridge.span)
  assert.ok(bridge.minX <= -37 && bridge.maxX >= 4)
  // Замеряем смещение по нормали к кривой, в том числе у краёв асфальта.
  let gap = Infinity
  for (let i = 0; i <= approach * 40; i++) {
    for (const width of [-3.18, 3.18]) {
      const [x, z] = edge(i / 40, width)
      for (const sector of sectors) {
        for (const s of [sector.stop - z, sector.stop + z]) {
          gap = Math.min(gap, Math.abs(relativeZ(s, bridge.s)) - bridge.span / 2)
          for (const prismatron of signs)
            assert.ok(
              Math.abs(relativeZ(s, prismatron.s)) > 1 ||
                Math.abs(x - prismatron.x) > prismatron.width / 2,
            )
        }
      }
    }
  }
  assert.equal(gap, 2)
})

test('Опоры камеры на постоянной станции, у щита и на оси русла повторяются через круг', () => {
  for (const lap of [-loop, 0, loop]) {
    const depot = cameraAnchors({ s: lap + 540, x: 46 })
    assert.deepEqual(depot.station.toArray(), [0, 0, 0])
    assert.deepEqual(depot.flight.toArray(), [15, 14, 0])
    assert.deepEqual(depot.cycle.toArray(), [30, 0, 0])
    const road = cameraAnchors({ s: lap + 1080, x: -3.75 })
    assert.deepEqual(road.deck.toArray(), [0, ground.roadY, 0])
    assert.deepEqual(road.water.toArray(), [0, -7, 0])
    assert.deepEqual(
      road.prismatrons.map((p) => p.toArray()),
      [
        [14.25, 9, -424],
        [14.25, 9, 440],
      ],
    )
    assert.equal(cameraAnchors({ s: lap + 1188, x: 46 }).flight.z, -648)
  }
})
