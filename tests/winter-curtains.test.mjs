import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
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
  assert.equal(bus.group.children.length, 2)
  assert.equal(truck.skin.customProgramCacheKey(), 'rain-winter-curtains-kamaz')
  let disposed = 0
  for (const item of [screen.geometry, screen.material, screen.material.map])
    item.addEventListener('dispose', () => disposed++)
  const stopped = curtainTime.value
  ctrl.reducedMotion = true
  delete vehicles.bus
  season.frame(0.2)
  assert.equal(curtainTime.value, stopped)
  assert.equal(screen.parent, null)
  assert.equal(disposed, 3)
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
