import test from 'node:test'
import assert from 'node:assert/strict'
import { Texture } from 'three'
import { patrolJourney, patrol } from '../src/simulation/patrol.ts'
import { createWake } from '../src/world/wake.ts'

function check(mesh, t) {
  const {
    index,
    attributes: { position: p },
    drawRange,
  } = mesh.geometry
  for (let i = drawRange.start; i < drawRange.start + drawRange.count; i += 3) {
    const a = index.getX(i),
      b = index.getX(i + 1),
      c = index.getX(i + 2)
    const area =
      (p.getX(b) - p.getX(a)) * (p.getZ(c) - p.getZ(a)) -
      (p.getZ(b) - p.getZ(a)) * (p.getX(c) - p.getX(a))
    if (!(area > 0))
      assert.fail('Складка следа в ' + t + ' с, индекс ' + i + ', удвоенная площадь ' + area)
  }
}
test('Внутренняя кромка на малом радиусе и на пологих дугах в обе стороны', () => {
  for (const radius of [4, -4, 12, 20]) {
    const w = createWake(new Texture(), new Texture(), { value: 0 })
    for (let i = 0; i <= 600; i++) {
      const t = i / 60,
        h = (5 * Math.min(t, 5)) / radius
      w.update(radius * Math.sin(h), radius * (1 - Math.cos(h)), h, t > 5 ? 0 : 5, t)
      if (t === 3) assert.ok(w.mesh.visible)
      check(w.mesh, t)
    }
    assert.ok(!w.mesh.visible)
  }
})
test('Лента на траектории кормы при обходе пирса, причаливании, затухании и повторном отходе', () => {
  const j = patrolJourney()
  const w = createWake(new Texture(), new Texture(), { value: 0 }, patrol.beam)
  let still = 0,
    stops = 0
  for (let i = 1; i <= 360 * 60; i++) {
    const p = j.step(1 / 60)
    if (i === 6000) j.request(true)
    if (p.phase === 'park') {
      still++
      if (still === 1) stops++
      if (still > 300) assert.ok(!w.mesh.visible)
      if (still === 330) {
        j.request(false)
        j.request(true)
        still = 0
      }
    }
    const { x, z, heading, speed } = p.stern
    w.update(x, z, heading, speed, p.clock)
    if (speed > 3 && i > 1) assert.ok(w.mesh.visible)
    check(w.mesh, p.clock)
  }
  assert.ok(stops >= 2)
})
test('Вне кадра переходим к тем же положению и следу, что при полном проходе', () => {
  for (const t of [0, 30, 82, 85, 96, 98, 137, 192]) {
    const boat = patrolJourney(),
      full = patrolJourney()
    boat.step(t)
    const noop = () => assert.fail('Нет запроса')
    assert.deepEqual(boat.skipToApproach(6, 5, noop), boat.read())
    boat.request(true)
    full.step(t)
    full.request(true)
    const wait = boat.untilDock()
    const w = createWake(new Texture(), new Texture(), { value: 0 }, patrol.beam)
    let samples = 0
    const p = boat.skipToApproach(6, 5, ({ clock, stern: s }) => {
      w.update(s.x, s.z, s.heading, s.speed, clock)
      samples++
    })
    const check = full.step(wait - 6)
    for (const key of ['clock', 'x', 'z', 'heading', 'distance', 'speed', 'roll'])
      assert.ok(Math.abs(check[key] - p[key]) < 1e-8, key)
    assert.ok(samples === 51 && w.mesh.visible)
    const geo = w.mesh.geometry
    assert.ok(geo.drawRange.count >= 294)
    const last = geo.drawRange.count / 3
    const pos = geo.attributes.position
    const history = patrolJourney()
    history.step(t)
    history.request(true)
    const prev = history.step(wait - 11).stern
    assert.ok(Math.abs((pos.getX(last) + pos.getX(last + 1)) / 2 - prev.x) < 0.6)
    assert.equal(boat.step(6.01).phase, 'park')
  }
})
test('Сокращённое движение, сразу на стоянку, без повторного сдвига', () => {
  const j = patrolJourney()
  j.step(88)
  j.request(true)
  const end = j.skipToApproach(0, 5, () => {})
  assert.equal(end.phase, 'park')
  assert.equal(j.untilDock(), 0)
  assert.deepEqual(
    j.skipToApproach(0, 5, () => assert.fail()),
    end,
  )
})
test('Зацикленный показ проходит тот же путь, кромка не меняет сторону при seek', async () => {
  const { pierDemo } = await import('../src/camera/pier.ts')
  const { patrolPaths } = await import('../src/simulation/patrol.ts')
  const { channel, approach } = patrolPaths()
  const wake = createWake(new Texture(), new Texture(), { value: 0 }, patrol.beam)
  const demo = pierDemo(wake)
  const j = patrolJourney()
  const t0 = demo.arrive - approach.duration
  j.request(true)
  j.step(channel.duration - t0)
  const firstDistance = j.read().distance
  const before = demo.view(0, 1.66)
  const { uv, position } = wake.mesh.geometry.attributes
  const start = uv.getY(0),
    origin = position.array.slice(0, 300)
  let last = 0
  for (let i = 0; i <= demo.duration * 60; i++) {
    const t = i / 60
    demo.view(t, 0.46)
    const p = demo.boat
    const remaining = Math.max(0, t - demo.depart)
    if (remaining > 0 && j.read().phase === 'park') j.request(false)
    const r = j.step(i === 0 ? 0 : Math.min(1 / 60, remaining || 1 / 60))
    assert.ok(Math.abs(r.distance - firstDistance - p.distance) < 1e-6)
    assert.ok(Math.hypot(p.stern.x - r.stern.x, p.stern.z - r.stern.z) < 1e-6)
    assert.ok(p.distance >= last - 1e-8 && p.distance - last < 0.093)
    last = p.distance
    check(wake.mesh, t)
  }
  const after = demo.view(demo.duration, 1.66)
  assert.ok(after.eye.distanceTo(before.eye) < 1e-8 && after.aim.distanceTo(before.aim) < 1e-8)
  const periods = uv.getY(0) - start
  assert.ok(Math.abs(periods - Math.round(periods)) < 1e-5)
  assert.deepEqual(position.array.slice(0, 300), origin)
})
