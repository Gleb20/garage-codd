import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Group, MeshStandardMaterial, PerspectiveCamera, Scene } from 'three'
import { snow } from '../src/winter/snow.js'
import { precipitation } from '../src/rendering/rain.js'
import { tracks, tyreWater } from '../src/rendering/tyreWater.js'

function setup() {
  const scene = new Scene()
  const camera = new PerspectiveCamera()
  const field = tracks()
  const roofs = []
  const road = {
    pavement: [
      [new MeshStandardMaterial(), true],
      [new MeshStandardMaterial(), false],
    ],
    sections: [{ roofs, part: { visible: false } }],
    setSnow(coat) {
      this.coat = coat
    },
  }
  const drops = precipitation(scene, camera, road.sections)
  const spray = tyreWater(scene, field)
  const root = new Group()
  const pivots = ['FL', 'FR', 'RL', 'RR']
  for (const name of pivots) {
    const wheel = new Group()
    wheel.name = name
    wheel.position.set(name.endsWith('L') ? -0.82 : 0.82, 0.37, name.startsWith('R') ? 1.6 : -1.6)
    root.add(wheel)
  }
  const vehicles = {
    poer: {
      definition: { id: 'poer', route: 'road', chassis: { pivots } },
      group: root,
      root,
      width: 1.9,
      height: 2,
      length: 5.5,
    },
  }
  const sim = { current: 'poer', road: { mode: 'park', x: 46, s: 108, speed: 0, yaw: 0 } }
  const sample = { rain: 1, wet: 1, dusk: 0 }
  const ctrl = { reducedMotion: false }
  const start = () =>
    snow({ scene, road, vehicles, sim, ctrl, drops, spray, environment: { sample } })
  function frame(dt) {
    sim.road.s += sim.road.speed * dt
    drops.frame(dt, sim, vehicles, sample, ctrl.reducedMotion)
    spray.frame(dt, sim, vehicles, sample, ctrl.reducedMotion)
  }
  function panel() {
    const shader = { uniforms: {}, fragmentShader: '#include <normal_fragment_maps>' }
    road.coat(shader, 'poer')
    return shader.uniforms.snowCap
  }
  return { scene, sim, sample, ctrl, roofs, road, field, start, frame, panel }
}

test('Снег ложится на открытый кузов только при остановке и слетает за шесть метров', () => {
  const { scene, sim, sample, roofs, start, panel } = setup()
  const winter = start()
  const cap = panel()
  const flakes = scene.getObjectByName('Снег с крыши')
  roofs.push([46, 4, 0, 9, 10, new Group()])
  winter.frame(9)
  assert.equal(cap.value, 0)
  roofs.pop()
  winter.frame(4.5)
  assert.equal(cap.value, 0.5)
  sample.rain = 0
  winter.frame(5)
  assert.equal(cap.value, 0.5)
  sample.rain = 1
  winter.frame(9)
  assert.equal(cap.value, 1)
  assert.equal(flakes.visible, false)
  sim.road.mode = 'leave'
  sim.road.speed = 3
  winter.frame(1)
  assert.equal(cap.value, 0.5)
  assert.equal(flakes.visible, true)
  winter.frame(1)
  winter.frame(0.05)
  assert.equal(cap.value, 0)
  assert.equal(flakes.visible, false)
  winter.dispose()
  assert.equal(scene.getObjectByName('Снег с крыши'), undefined)
})

test('Укатанная колея сохраняется без осадков. При сокращении движения нет взвеси и сдувания', () => {
  const { scene, sim, sample, field, ctrl, start, frame, panel } = setup()
  const winter = start()
  const cap = panel()
  ctrl.reducedMotion = true
  winter.frame(0)
  assert.equal(cap.value, 1)
  sample.rain = sample.wet = 0
  sim.road.mode = 'drive'
  sim.road.speed = 21
  for (let i = 0; i < 24; i++) {
    frame(0.05)
    winter.frame(0.05)
  }
  assert.equal(cap.value, 0)
  assert.ok(field.tyreForm.value[0].z > 10)
  assert.equal(scene.getObjectByName('Снег с крыши').visible, false)
  assert.equal(scene.getObjectByName('Взвесь у колёс').visible, false)
  assert.equal(scene.getObjectByName('Снег').visible, false)
  ctrl.reducedMotion = false
  frame(0.05)
  assert.equal(scene.getObjectByName('Взвесь у колёс').visible, true)
  winter.dispose()
  frame(0.05)
  assert.equal(scene.getObjectByName('Взвесь у колёс').visible, false)
  assert.equal(field.tyreForm.value[0].z, 0)
})

test('После десяти смен сезона возвращаются штатная геометрия осадков и программы полотна', () => {
  const { scene, road, start, frame } = setup()
  const rain = scene.getObjectByName('Дождь')
  const shader = rain.material.vertexShader
  const programs = road.pavement.map(([m]) => m.customProgramCacheKey())
  for (let i = 0; i < 10; i++) {
    const winter = start()
    frame(0.05)
    assert.equal(rain.name, 'Снег')
    assert.match(rain.material.vertexShader, /sheltered\(p\)/)
    assert.equal(rain.geometry.instanceCount, 6200)
    assert.equal(rain.material.uniforms.count.value, 1)
    assert.ok(road.pavement.every(([m]) => m.customProgramCacheKey().includes('-winter-')))
    winter.dispose()
    assert.equal(scene.children.length, 2)
    assert.equal(rain.name, 'Дождь')
    assert.equal(rain.material.vertexShader, shader)
    assert.equal(rain.geometry.instanceCount, 9200)
    assert.equal(road.coat, undefined)
    assert.deepEqual(
      road.pavement.map(([m]) => m.customProgramCacheKey()),
      programs,
    )
  }
})
