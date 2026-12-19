import { prismatron } from './prismatron.js'
import { unpack, parkBounds } from './masks.ts'
import * as T from 'three'
import { facade, foliage, sign, parking } from './surfaces'
import { sectors, ownsTile, lane, relativeZ, serviceActive } from './ring.ts'
import { interchange } from './interchanges'
import { mainline, roadside } from './furniture'
import { parkingLot } from './parking'
import { verges } from './verges'
import { sideLight, underpass } from './shadow'
import { streetLights } from './night.js'
import { cyclePark } from './cyclePark.js'
import { movingLand } from './river.ts'
import { crossing } from './bridge.js'
import { createWake } from './wake.ts'
import { banks } from './banks.js'
import { roadbed } from './roadbed'

export const haze = '#c8d5de'

function marker(type) {
  const c = document.createElement('canvas'),
    g = c.getContext('2d')
  c.width = 384
  c.height = type === 'split' ? 672 : 264
  g.fillStyle = 'white'
  g.fillRect(0, 0, c.width, c.height)
  g.fillStyle = typeof type === 'number' ? '#215aa0' : '#b82e22'
  g.fillRect(9, 9, 366, c.height - 18)
  g.fillStyle = 'white'
  if (typeof type === 'number') {
    g.font = 'bold 214px Arial'
    g.textAlign = 'center'
    g.fillText(String(type), 192, 206)
  } else if (type === 'split') {
    for (let i = 0; i < 3; i++) {
      g.beginPath()
      for (const [x, y] of [
        [9, 120],
        [192, 0],
        [375, 120],
        [375, 213],
        [192, 94],
        [9, 213],
      ])
        g.lineTo(x, 10 + y + i * 211)
      g.fill()
    }
  } else
    for (const x of [19, 202]) {
      g.beginPath()
      for (const [dx, y] of [
        [78, 9],
        [0, 132],
        [78, 255],
        [169, 255],
        [91, 132],
        [169, 9],
      ])
        g.lineTo(type === 'reverse' ? 384 - x - dx : x + dx, y)
      g.fill()
    }
  const map = new T.CanvasTexture(c)
  map.colorSpace = T.SRGBColorSpace
  return map
}

export function route([diff, normal, arm], atlas, waterMaps = [], wakeBeam) {
  const baked = atlas && unpack(atlas)
  const world = new T.Group(),
    owned = [...waterMaps]
  for (const t of [diff, normal, arm]) {
    t.anisotropy = 8
    t.wrapS = t.wrapT = T.RepeatWrapping
    t.repeat.set(27, 14)
    t.needsUpdate = true
  }
  diff.colorSpace = T.SRGBColorSpace
  const printed = (map, opts = {}) => {
    owned.push(map)
    return new T.MeshBasicMaterial({ map, ...opts })
  }
  const m = {
    lights: streetLights(),
    box: new T.BoxGeometry(),
    pole: new T.CylinderGeometry(0.7, 1, 1, 8),
    plane: new T.PlaneGeometry(),
    solid: new T.MeshStandardMaterial({ roughness: 0.72 }),
    steel: new T.MeshStandardMaterial({ roughness: 0.4, metalness: 0.45 }),
    trees: [6, 14, 24].map((seed) => {
      const t = foliage(seed)
      t.wrapS = t.wrapT = T.ClampToEdgeWrapping
      return printed(t, { side: T.DoubleSide, alphaTest: 0.47 })
    }),
    walls: [0, 1, 2, 3].map((i) => {
      const t = facade(i)
      t.repeat.set(1, i === 3 ? 3 : 2)
      return printed(t)
    }),
    signs: [
      sign('МКАД', 'ВНЕШНЯЯ', '#14664a'),
      sign('МОСКВА', 'ЦЕНТР'),
      sign('ПАРКОВКА', 'ПУНКТ ЦОДД', '#0c5ead', true),
      sign('М-9  БАЛТИЯ', 'КРАСНОГОРСК', '#135d47'),
    ].map((t) => printed(t)),
    km: [63, 64, 65].map((n) => printed(marker(n))),
    park: printed(parking()),
    nose: printed(marker('split')),
    bend: printed(marker('bend')),
    reverse: printed(marker('reverse')),
  }
  const cutaway = { value: 1 }
  m.rail = m.solid.clone()
  for (const mat of [
    m.solid,
    m.steel,
    ...m.trees,
    ...m.signs,
    m.park,
    ...m.walls,
    ...m.km,
    m.nose,
    m.bend,
    m.reverse,
  ]) {
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.cutaway = cutaway
      shader.fragmentShader =
        'uniform float cutaway;\n' +
        shader.fragmentShader.replace(
          '#include <clipping_planes_fragment>',
          `
        #include <clipping_planes_fragment>
        float depthToSubject=length(cameraPosition-vec3(0.,1.,0.));
        if (depthToSubject>4. && cameraPosition.y<11. && 1./gl_FragCoord.w<(depthToSubject-3.68)*cutaway) discard;
      `,
        )
    }
  }
  m.rail.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <clipping_planes_fragment>',
      `
      #include <clipping_planes_fragment>
      if(cameraPosition.y<1.38 && 1./gl_FragCoord.w<length(cameraPosition)-3.4) discard;
    `,
    )
  }
  const bed = roadbed(m, diff, normal, arm, owned)
  const { night } = bed.lights.uniforms
  const sun = underpass(night, m.lights.irradiance)
  let water, wake, billboard
  const sections = sectors.map((sector) => {
    const k = sector.index
    const part = new T.Group(),
      service = new T.Group(),
      straight = new T.Group(),
      lot = new T.Group()
    part.userData.sector = sector
    mainline(part, m, sector)
    if (sector.prismatron) billboard = prismatron(part, night, owned)
    verges(part, m, sector)
    const bank = sector.bridge && banks(part, diff, m, night, waterMaps)
    const paths = interchange(part, m, sector),
      mark = bed.add(part, paths, baked?.[k].bridge)
    if (sector.bridge) {
      bank.shade.value = mark.shade
      water = bank.uniforms
      if (waterMaps[2]) {
        wake = createWake(waterMaps[2], waterMaps[0], water.dusk, wakeBeam)
        part.add(wake.mesh)
      }
      crossing(part, m, night)
    }
    roadside(straight, m, k, false)
    roadside(service, m, k, true)
    parkingLot(lot, m, k)
    lot.position.x = lane
    service.add(lot)
    world.add(part, service, straight)
    const light = baked?.[k].sides ?? [sideLight(straight, m), sideLight(service, m)]
    owned.push(...light)
    const park = sector.station
      ? cyclePark(service, m, [diff, normal, arm], night, baked?.[k].park, owned)
      : null
    return { sector, part, service, straight, lot, ...mark, light, park, enabled: !!sector.station }
  })
  m.lights.finish()
  const land = movingLand()
  world.add(land.mesh)

  function update(s, x, speed = 0, station, time) {
    bed.travelBlur.value = speed / 135
    world.position.x = -x
    sections.forEach((v) => {
      const z = relativeZ(s, v.sector.crossing)
      const dz = relativeZ(s, v.sector.stop)
      if (ownsTile(z)) sun.update(v.shade, x, z)
      v.part.position.z = z
      v.part.visible = Math.abs(z) < 366
      if (v.sector.bridge) {
        land.update(z, v.part.visible)
        if (v.part.visible && time !== undefined) water.seconds.value = time
      }
      v.enabled = serviceActive(v.sector, station, dz, v.enabled)
      v.service.position.z = v.straight.position.z = dz
      v.service.visible = v.enabled && Math.abs(dz) < 355
      v.straight.visible = !v.enabled && Math.abs(dz) < 355
    })
    if (x >= parkBounds.left) {
      const station = sections.find((v) => v.park)
      const z = station.service.position.z
      if (ownsTile(z)) sun.update(station.park.shade, x, z, true)
    }
    updateLightMaps()
  }
  function updateLightMaps() {
    sections.forEach((v, i) => v.mark(v, sections.at(i - 1)))
    if (night.value) m.lights.update(sections, -world.position.x)
  }
  const walls = new Map()
  world.traverse((obj) => {
    const day = obj.material?.map
    if (day && m.walls.some((mat) => mat.map === day)) walls.set(obj.material, day)
  })
  const windows = new Map()
  function setNight(on) {
    night.value = on
    water.dusk.value = Number(on)
    m.lights.toggle(on)
    for (const section of sections) section.park?.setNight(on)
    for (const mat of m.trees) mat.color.set(on ? '#435471' : '#ffffff')
    for (const mat of [...m.signs, ...m.km, m.nose, m.bend, m.reverse, m.park])
      mat.color.set(on ? '#b3c2d5' : '#ffffff')
    m.lines.color.set(on ? '#8e9ba8' : '#ffffff')
    for (const [mat, day] of walls) {
      if (on && !windows.has(day)) {
        const index = m.walls.findIndex((m) => m.map === day)
        const map = facade(index, true)
        map.repeat.copy(day.repeat)
        windows.set(day, map)
        owned.push(map)
      }
      mat.map = on ? windows.get(day) : day
    }
    updateLightMaps()
  }
  return {
    world,
    billboard,
    cutaway,
    get wake() {
      return wake
    },
    attachWake(map, beam) {
      const trail = createWake(map, waterMaps[0], water.dusk, beam)
      sections.find((v) => v.sector.bridge).part.add(trail.mesh)
      wake = trail
      return {
        wake,
        dispose() {
          trail.reset()
          trail.mesh.removeFromParent()
          trail.mesh.material.dispose()
          trail.mesh.geometry.dispose()
          if (wake === trail) wake = undefined
        },
      }
    },
    setNight,
    get night() {
      return night.value
    },
    lightCars: bed.lights.update,
    masks: sections.flatMap((v) => [v.shade, ...v.light, ...(v.park ? [v.park.shade] : [])]),
    update,
    apply: sun.apply,
    get bindings() {
      return sun.bindings
    },
    dispose() {
      sun.dispose()
      m.lights.dispose()
      const resources = new Set(owned)
      world.traverse((o) => {
        if (o.isMesh) {
          resources.add(o.geometry)
          resources.add(o.material)
          if (o.isInstancedMesh) o.dispose()
        }
      })
      for (const res of resources) res.dispose()
    },
  }
}
