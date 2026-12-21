import { tracks } from '../rendering/tyreWater.js'
import { roadMirrors } from '../rendering/roadReflection.js'
import { daylight } from '../simulation/conditions.ts'
import { prismatrons } from './prismatron.js'
import { unpack, parkBounds } from './masks.ts'
import * as T from 'three'
import { estateMaterials, tileRadius } from './estates.js'
import { foliage, sign, parking } from './surfaces'
import { sectors, ownsTile, lane, relativeZ, serviceActive } from './ring.ts'
import { interchange } from './interchanges'
import { mainline, roadside } from './furniture'
import { parkingLot } from './parking'
import { verges } from './verges'
import { sideLight, underpass } from './shadow'
import { streetLights } from './night.js'
import { cyclePark } from './cyclePark.js'
import { movingLand, promenade } from './river.ts'
import { crossing } from './bridge.js'
import { createWake } from './wake.ts'
import { banks, waterfront } from './banks.js'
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

export async function route([diff, normal, arm], atlas, waterMaps = [], wakeBeam, checkpoint) {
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
    tracks: tracks(),
    pavement: [],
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
  // Разносим генерацию карт и геометрию по кадрам. На границах цикла
  // даём время заставке, не засчитывая готовность дороги раньше монтажа.
  if (checkpoint) await checkpoint(0, sectors.length)
  m.estates = estateMaterials(m.solid, owned)
  m.rail = m.solid.clone()
  const bed = roadbed(m, diff, normal, arm, owned)
  const mirrors = roadMirrors(bed, owned)
  const light = bed.lights.uniforms
  const { lampsPower } = light
  const projectors = { value: 0 }
  const dusk = { value: 0 }
  const cloudCover = { value: 0 }
  const sun = underpass(
    { ...light, dusk, cloudCover, nearest: m.lights.nearest, inspection: m.lights.inspection },
    m.lights.irradiance,
  )
  const billboard = prismatrons(projectors, owned)
  let water, wake
  const sections = []
  for (const sector of sectors) {
    if (checkpoint) await checkpoint(sections.length, sectors.length)
    const k = sector.index
    const part = new T.Group(),
      service = new T.Group(),
      straight = new T.Group(),
      lot = new T.Group()
    part.userData.sector = sector
    mainline(part, m, sector)
    if (sector.prismatron) billboard.add(part, sector.prismatron)
    verges(part, m, sector)
    const bank = sector.bridge && banks(part, diff, m, light, waterMaps)
    const paths = interchange(part, m, sector),
      mark = bed.add(part, paths, baked?.[k].bridge)
    if (sector.bridge) {
      bank.shade.value = mark.shade
      water = bank.uniforms
      if (waterMaps[2]) {
        wake = createWake(waterMaps[2], waterMaps[0], water.dusk, wakeBeam, water.gold)
        part.add(wake.mesh)
      }
      crossing(part, m, lampsPower)
    }
    roadside(straight, m, k, false)
    roadside(service, m, k, true)
    parkingLot(lot, m, k)
    lot.position.x = lane
    service.add(lot)
    world.add(part, service, straight)
    const sides = baked?.[k].sides ?? [sideLight(straight, m), sideLight(service, m)]
    owned.push(...sides)
    const park = sector.station
      ? cyclePark(service, m, [diff, normal, arm], light, baked?.[k].park, owned)
      : null
    const roofs = []
    if (sector.bridge) {
      const { minX, maxX, y, span } = sector.bridge
      roofs.push([(minX + maxX) / 2, y, 0, maxX - minX, span, part])
    }
    for (const group of [lot, park?.group]) {
      for (const [x, y, z, w, d] of group?.userData.roofs ?? [])
        roofs.push([x + group.position.x, y, z, w, d, service])
    }
    sections.push({
      roofs,
      template: bank?.template,
      shore: bank?.shore,
      quay: bank?.quay,
      spans: paths,
      sector,
      part,
      service,
      straight,
      lot,
      ...mark,
      light: sides,
      park,
      enabled: !!sector.station,
    })
  }
  if (checkpoint) await checkpoint(sections.length, sectors.length)
  m.lights.finish()
  const river = sections.find((v) => v.sector.bridge)
  const scroll = waterfront(river.part, river.template, m.lights)
  const land = movingLand()
  world.add(land.mesh)

  function update(s, x, speed = 0, station, time) {
    bed.travelBlur.value = speed / 135
    world.position.x = -x
    land.mesh.position.x = Math.max(0, x - promenade.start)
    scroll(x)
    sections.forEach((v) => {
      const z = relativeZ(s, v.sector.crossing)
      const dz = relativeZ(s, v.sector.stop)
      if (ownsTile(z)) sun.update(v.shade, x, z)
      v.part.position.z = z
      v.part.visible = Math.abs(z) < tileRadius
      if (v.sector.bridge) {
        land.update(z, v.part.visible)
        if (v.part.visible && time !== undefined) water.seconds.value = time
      }
      v.enabled = serviceActive(v.sector, station, dz, v.enabled)
      v.service.position.z = v.straight.position.z = dz
      v.service.visible = v.enabled && Math.abs(dz) < 355
      v.straight.visible = !v.enabled && Math.abs(dz) < 355
    })
    mirrors.travelOrigin.update(s, x, sections)
    if (x >= parkBounds.left) {
      const station = sections.find((v) => v.park)
      const z = station.service.position.z
      if (ownsTile(z)) sun.update(station.park.shade, x, z, true)
    }
    updateLightMaps()
  }
  function updateLightMaps() {
    sections.forEach((v, i) => v.mark(v, sections.at(i - 1)))
    if (lampsPower.value) {
      m.lights.update(sections, -world.position.x)
      if (wake) river.shore.update(-world.position.x, river.part.position.z)
    }
  }
  let current = daylight(0)
  const white = new T.Color()
  const signs = [...m.signs, ...m.km, m.nose, m.bend, m.reverse, m.park]
  const paintLight = {
    wet: light.wet,
    lampsPower,
    nearest: m.lights.nearest,
    shore: river.shore.lamps,
    shoreAtlas: water.atlas,
    shoreShift: { value: world.position },
    mirrors: { ...mirrors, roadWet: light.wet },
  }
  function moisture(sample) {
    light.wet.value = paintLight.snow ? 0 : (sample.wet ?? 0)
    water.rain.value = paintLight.snow ? 0 : (sample.rain ?? 0)
  }
  function illuminate(sample) {
    current = sample
    m.estates.illuminate(sample)
    const cover = sample.cover ?? 0
    cloudCover.value = cover
    moisture(sample)
    water.clouds.value = sample.clouds ?? 0
    light.shadowFade.value = sample.shadowFade
    light.headlights.value = sample.headlights
    lampsPower.value = sample.lamps
    projectors.value = sample.board
    dusk.value = water.dusk.value = sample.dusk
    water.lampsPower.value = sample.lamps
    water.phase.value = sample.phase
    water.gold.value = sample.gold
    water.solar.value.fromArray(sample.sun).normalize()
    m.lights.toggle(sample.lamps)
    const shade = sample.dusk + (1 - sample.dusk) * 0.32 * cover
    for (const section of sections) section.park?.illuminate(shade)
    for (const mat of m.trees)
      mat.color
        .set('#435471')
        .lerp(white, 1 - shade)
        .multiplyScalar(1 - 0.24 * sample.gold)
    for (const mat of signs) mat.color.set('#b3c2d5').lerp(white, 1 - shade)
    m.lines.color.set('#8e9ba8').lerp(white, 1 - shade)
    updateLightMaps()
  }
  return {
    world,
    vegetation: { trees: m.trees, land: land.mesh, quay: river.quay },
    sections,
    billboard,
    get wake() {
      return wake
    },
    attachWake(map, beam) {
      const trail = createWake(map, waterMaps[0], water.dusk, beam, water.gold)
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
    illuminate,
    get light() {
      return current
    },
    get night() {
      return current.phase === 1
    },
    paintLight,
    pavement: m.pavement,
    setSnow(coat) {
      paintLight.snow = coat
      moisture(current)
    },
    tracks: m.tracks,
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
