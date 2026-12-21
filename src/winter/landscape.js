import * as T from 'three'
import { firs } from './firs.js'
import { cycleDrifts, depotDrifts, verge } from './drifts.js'
import { lightsGeometry, ribbon, welcome, windowDress } from './station.js'
import { fireworks } from './fireworks.js'

// Секции дороги переносятся и меняют видимость в route.update.
// Весь сезонный декор следует за теми же родителями, включая временный съезд.
export function landscape(ctx) {
  const { road, scene } = ctx
  const { trees, land, quay } = road.vegetation
  const park = road.sections.find((s) => s.park).park
  const { meadow } = park
  const map = ribbon()
  const seconds = { value: 0 }
  const arrival = welcome()
  const lights = windowDress(map, road.paintLight.lampsPower, seconds, arrival.centre)
  const snow = new T.MeshLambertMaterial({ vertexColors: true })
  const drifts = depotDrifts()
  const plain = verge(false),
    exit = verge(true)
  const station = [lightsGeometry(1), lightsGeometry(-1)]
  const cycle = cycleDrifts(park.group.userData.roofs)
  const cycleLights = lightsGeometry(1, true)
  const crossing = road.sections.find((s) => s.sector.bridge)
  const bridgeLights = lightsGeometry(1, false, crossing.sector.bridge)
  const items = []
  function add(parent, geo, mat, name) {
    const mesh = new T.Mesh(geo, mat)
    mesh.name = name
    parent.add(mesh)
    items.push(mesh)
    return mesh
  }
  const restore = firs(road.world, trees)
  const bursts = fireworks(ctx)
  const before = land.material.color.clone()
  const flowers = meadow.visible
  const fog = scene.fog
  const normal = fog.clone()
  const frost = new T.Color()
  land.material.color.set('#c7d7e8')
  meadow.visible = false
  quay.uniforms.winter.value = true
  for (const { straight, service, lot, sector } of road.sections) {
    add(straight, plain, snow, 'Снежная обочина')
    add(service, exit, snow, 'Снег за отбойником')
    const reverse = sector.index % 2
    add(lot, drifts, snow, 'Снег на станции').scale.z = reverse ? -1 : 1
    add(lot, station[reverse], lights, 'Огни и иней')
  }
  add(crossing.part, bridgeLights, lights, 'Огни пролёта')
  add(park.group, cycle, snow, 'Снег у велодорожки')
  add(park.group, cycleLights, lights, 'Огни велостанции')
  let previous
  function frame(dt) {
    const sample = road.light
    if (sample !== previous) {
      // После paint() сохранён свежий цвет обычного вида. Повторный
      // проход того же кадра не суммирует плотность дымки.
      normal.color.copy(fog.color)
      normal.density = fog.density
      frost.set('#c1daf5').multiplyScalar(1 - 0.91 * sample.dusk)
      fog.color.lerp(frost, 0.2)
      fog.density += 0.00135
      snow.color.setScalar(1 - 0.65 * sample.dusk)
      previous = sample
    }
    if (!ctx.ctrl.reducedMotion) seconds.value += dt
    arrival.frame(ctx.sim, sample.lamps, ctx.ctrl.reducedMotion)
    bursts.frame(dt, sample.dusk)
  }
  return {
    frame,
    dispose() {
      fog.color.copy(normal.color)
      fog.density = normal.density
      land.material.color.copy(before)
      meadow.visible = flowers
      quay.uniforms.winter.value = false
      restore()
      bursts.dispose()
      for (const mesh of items) mesh.removeFromParent()
      for (const resource of [
        plain,
        exit,
        drifts,
        ...station,
        cycle,
        cycleLights,
        bridgeLights,
        lights,
        map,
        snow,
      ])
        resource.dispose()
    },
  }
}
