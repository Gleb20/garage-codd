import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { geometry } from './vehicle.mjs'
import { vehicleById } from '../src/vehicles/registry.ts'
import { tinsel } from '../src/winter/tinsel.js'
import { curtains } from '../src/winter/curtains.js'

function vehicle(bus) {
  const group = new T.Group()
  const skin = new T.MeshStandardMaterial({ name: bus ? 'MAN • #51BC33' : 'Enamel' })
  skin.onBeforeCompile = (shader) => {
    shader.uniforms.rain = { value: 1 }
  }
  skin.customProgramCacheKey = () => 'rain'
  const body = new T.Mesh(new T.BoxGeometry(), skin)
  body.name = bus ? 'Body' : 'BoxBody'
  group.add(body)
  return { group, skin }
}

test('Занавесы MAN и КамАЗа следуют за моделями, сохраняют материал и освобождают экран', (t) => {
  const original = globalThis.document
  globalThis.document = {
    createElement: () => ({ getContext: () => ({ fillRect() {}, fillText() {} }) }),
  }
  t.after(() => {
    if (original) globalThis.document = original
    else delete globalThis.document
  })
  const vehicles = { poer: vehicle(false) }
  const ctrl = { reducedMotion: false }
  const environment = { sample: { dusk: 0 } }
  const season = curtains({ vehicles, environment, ctrl })
  season.frame(0.2)
  assert.equal(vehicles.poer.group.children.length, 1)
  const bus = (vehicles.bus = vehicle(true))
  const { onBeforeCompile, customProgramCacheKey } = bus.skin
  season.frame(0.2)
  const screen = bus.group.getObjectByName('WinterScreen')
  assert.equal(screen.geometry.index.count, 6)
  assert.equal(bus.skin.customProgramCacheKey(), 'rain-winter-curtains-bus')
  const shader = { ...T.ShaderLib.standard, uniforms: {} }
  bus.skin.onBeforeCompile(shader)
  assert.equal(shader.uniforms.rain.value, 1)
  assert.match(shader.fragmentShader, /outgoingLight\+=shine/)
  const { curtainPower, curtainTime } = shader.uniforms
  const day = curtainPower.value
  const start = curtainTime.value
  environment.sample.dusk = 1
  const truck = (vehicles.kamaz = vehicle(false))
  season.frame(0.1)
  assert.ok(curtainPower.value > day)
  assert.ok(curtainTime.value > start)
  assert.equal(bus.group.children.length, 3)
  const trim = bus.group.getObjectByName('WinterTinsel')
  assert.equal(trim.material.uniforms.curtainPower, curtainPower)
  assert.equal(trim.material.uniforms.curtainTime, curtainTime)
  assert.ok(trim.userData.trim && trim.material.forceSinglePass)
  assert.ok(vehicles.kamaz.group.getObjectByName('WinterTinsel'))
  assert.equal(truck.skin.customProgramCacheKey(), 'rain-winter-curtains-kamaz')
  let disposed = 0
  for (const item of [
    screen.geometry,
    screen.material,
    screen.material.map,
    trim.geometry,
    trim.material,
  ])
    item.addEventListener('dispose', () => disposed++)
  const stopped = curtainTime.value
  ctrl.reducedMotion = true
  delete vehicles.bus
  season.frame(0.2)
  assert.equal(curtainTime.value, stopped)
  assert.equal(screen.parent, null)
  assert.equal(trim.parent, null)
  assert.equal(disposed, 5)
  assert.equal(bus.skin.onBeforeCompile, onBeforeCompile)
  assert.equal(bus.skin.customProgramCacheKey, customProgramCacheKey)
  vehicles.kamaz = vehicle(false)
  const restored = () => {}
  truck.skin.onBeforeCompile = restored
  truck.skin.customProgramCacheKey = () => 'original'
  season.frame(0.2)
  assert.equal(truck.skin.onBeforeCompile, restored)
  assert.equal(truck.skin.customProgramCacheKey(), 'original')
  season.dispose()
  assert.equal(truck.group.children.length, 1)
  assert.equal(vehicles.kamaz.skin.customProgramCacheKey(), 'rain')
})

for (const id of ['kamaz', 'bus']) {
  test(id + ' · шнур обходит рабочие узлы и охватывает обе стороны, крышу и торцы', async () => {
    const bus = id === 'bus'
    const [, car] = await geometry(vehicleById[id])
    const trim = tinsel(bus, {})
    const {
      attributes: { position, uv, strandAxis },
      index,
    } = trim.geometry
    assert.ok(index.count / 3 < 650)
    const points = []
    const a = new T.Vector3(),
      b = new T.Vector3()
    // Центр каждой пары вершин задаёт ось ленты. Проверяем вдоль
    // каждого сегмента, включая середину длинных бортовых участков.
    for (let i = 0; i < index.count; i += 6) {
      const start = index.getX(i),
        end = index.getX(i + 2)
      a.fromBufferAttribute(position, start)
      b.fromBufferAttribute(position, end)
      const length = b.distanceTo(a)
      assert.ok(Math.abs((uv.getX(end) - uv.getX(start)) * 0.164 - length) < 1e-5)
      assert.ok(
        Math.abs(new T.Vector3().fromBufferAttribute(strandAxis, start).length() - 1) < 1e-6,
      )
      const samples = Math.ceil(length / 0.03)
      for (let j = 0; j <= samples; j++) points.push(a.clone().lerp(b, j / samples))
    }
    for (const sign of [-1, 1]) {
      assert.ok(points.some((p) => sign * p.x > 1 && p.y > 2.25 && p.z < (bus ? -5 : -2.3)))
      assert.ok(points.some((p) => sign * p.x > 0.8 && p.y > (bus ? 3.7 : 3.47)))
    }
    assert.ok(points.some((p) => p.z < (bus ? -7.16 : -3.67) && p.y < 1.2))
    assert.ok(points.some((p) => p.z > (bus ? 7.2 : 3.7) && p.y > 2.3))
    const names = bus
      ? ['Entry', 'Middle', 'Mast', 'Beam', 'Thermal']
      : [
          'Entry',
          'DoorL',
          'DoorR',
          'Air',
          'Power',
          'Rescue',
          'LockerL',
          'LockerR',
          'ServiceA',
          'ServiceB',
          'Fuel',
          'Beam',
          'Mast',
        ]
    const active = {
      entry: true,
      middle: true,
      mast: true,
      cargo: true,
      air: true,
      power: true,
      rescue: true,
      locker: true,
      service: true,
    }
    const bounds = new T.Box3()
    for (let frame = 0; frame <= 24; frame++) {
      if (frame) car.step(0.1, active)
      car.group.updateWorldMatrix(true, true)
      for (const name of names) {
        bounds.setFromObject(car.group.getObjectByName(name), true)
        assert.ok(
          points.every((p) => bounds.distanceToPoint(p) > 0.04),
          name + ' в кадре ' + frame,
        )
      }
    }
    trim.geometry.dispose()
    trim.material.dispose()
  })
}
