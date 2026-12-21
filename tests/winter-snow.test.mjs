import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Group, MeshStandardMaterial, PerspectiveCamera, Scene } from 'three'
import { geometry } from './vehicle.mjs'
import { vehicleById } from '../src/vehicles/registry.ts'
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
  function uniforms(name) {
    const shader = {
      uniforms: {},
      vertexShader: '#include <begin_vertex>',
      fragmentShader: '#include <normal_fragment_maps>',
    }
    road.coat(shader, sim.current, name)
    return shader.uniforms
  }
  const panel = () => uniforms().snowCap
  return { scene, sim, sample, ctrl, roofs, road, field, start, frame, panel, vehicles, uniforms }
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

const surfaces = {
  poer: ['DisplayCover', 'Patrol • gloss vinyl', 'display'],
  moskvich: ['Lift', 'Zelenka.001', 'cargo'],
  kamaz: ['Power', 'Enamel', 'power'],
  bus: ['Body', 'Titanium'],
  moto: ['LeftLid', 'Brushed aluminium', 'left'],
  velo: ['CaseLid', 'Graphite', 'case'],
  kater: ['Body', 'Водный патруль'],
}

for (const [id, [node, paint, action]] of Object.entries(surfaces)) {
  test(
    id + ' · снег скапливается на стоянке, крышка меняет рабочую грань отдельно от кузова',
    async () => {
      const { scene, sim, sample, road, start, vehicles, uniforms } = setup()
      const [, car] = await geometry(vehicleById[id], { materials: true })
      delete vehicles.poer
      vehicles[id] = car
      sim.current = id
      if (id === 'kater') car.root.position.y = -7.55
      const winter = start()
      const part = car.group.getObjectByName(node)
      let mesh
      part.traverse((o) => {
        if (o.material?.name === paint) mesh = o
      })
      assert.ok(mesh)
      assert.ok(road.coat.receives(id, paint))
      assert.ok(!road.coat.receives(id, 'Instruments'))
      const { snowCap, snowBase, snowPivots } = uniforms(paint)
      const screen = id === 'poer' && uniforms('Inside tray | satin black').snowCap
      winter.frame(9)
      assert.equal(snowCap.value, 1)
      assert.equal(snowBase.value, car.root.position.y)
      if (action) {
        function depth() {
          mesh.updateWorldMatrix(true, false)
          const m = mesh.matrixWorld.elements
          const local = snowPivots.value.find(
            (p) => Math.hypot(m[12] - p.x, m[13] - p.y, m[14] - p.z) < 1e-4,
          )
          assert.ok(local, mesh.name)
          return local.w
        }
        assert.equal(depth(), 1)
        if (screen) assert.equal(screen.value, 0)
        car.step(4, { [action]: true })
        winter.frame(0)
        assert.equal(depth(), 0)
        winter.frame(4.5)
        assert.equal(depth(), 0.5)
        if (screen) assert.equal(screen.value, 0.5)
        assert.equal(snowCap.value, 1)
        if (id === 'moto') assert.equal(snowPivots.value.filter((p) => p.w === 1).length, 2)
        sample.rain = 0
        car.step(4, {})
        winter.frame(3)
        assert.equal(depth(), 0)
        if (screen) assert.equal(screen.value, 0)
        sample.rain = 1
        winter.frame(9)
        assert.equal(depth(), 1)
      }
      sim.road.mode = 'leave'
      sim.road.speed = 3
      winter.frame(1)
      assert.equal(snowCap.value, 0.5)
      assert.equal(scene.getObjectByName('Снег с крыши').visible, true)
      winter.frame(1)
      assert.equal(snowCap.value, 0)
      if (action) assert.ok(snowPivots.value.every((p) => p.w === 0))
      winter.dispose()
    },
  )
}

test('На реке снег доходит до крыши рубки, летние размеры укрытия восстанавливаются', async () => {
  const { start, frame, sim, vehicles, scene, road } = setup()
  const [, boat] = await geometry(vehicleById.kater, { materials: true })
  delete vehicles.poer
  vehicles.kater = boat
  sim.current = 'kater'
  boat.root.position.y = -7.55
  const winter = start()
  const snow = scene.getObjectByName('Снег')
  const { roof, seconds } = snow.material.uniforms
  assert.ok(road.coat.receives('kater', 'Настил'))
  assert.ok(!road.coat.receives('kater', 'Glass'))
  frame(1)
  assert.ok(snow.visible)
  assert.equal(seconds.value, 1)
  assert.equal(roof.value[0].y, boat.root.position.y + 2.93)
  winter.dispose()
  frame(1)
  assert.equal(roof.value[0].y, boat.root.position.y + 3.45)
})
