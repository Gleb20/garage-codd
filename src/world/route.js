import { daylight } from '../simulation/conditions.ts'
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
  const light = bed.lights.uniforms
  const { lampsPower } = light
  const projectors = { value: 0 }
  const dusk = { value: 0 }
  const sun = underpass({ ...light, dusk }, m.lights.irradiance)
  let water, wake, billboard
  const sections = sectors.map((sector) => {
    const k = sector.index
    const part = new T.Group(),
      service = new T.Group(),
      straight = new T.Group(),
      lot = new T.Group()
    part.userData.sector = sector
    mainline(part, m, sector)
    if (sector.prismatron) billboard = prismatron(part, projectors, owned)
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
    return {
      roofs,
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
    }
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
    if (lampsPower.value) m.lights.update(sections, -world.position.x, light.wet.value)
  }
  // Дневной фасад остаётся на месте. По ячейке атласа определяем,
  // когда загорится конкретное окно, в том числе при обратном ходе.
  const windows = { value: 0 }
  const facades = new Map()
  world.traverse(({ material }) => {
    const day = material?.map
    if (!day || facades.has(material)) return
    const index = m.walls.findIndex((mat) => mat.map === day)
    if (index < 0) return
    const lit = { value: null }
    facades.set(material, () => {
      lit.value = facade(index, true)
      owned.push(lit.value)
    })
    const before = material.onBeforeCompile
    material.onBeforeCompile = (shader, gl) => {
      before(shader, gl)
      Object.assign(shader.uniforms, { lit, windows, dusk })
      shader.fragmentShader =
        'uniform sampler2D lit; uniform float windows,dusk;\n' +
        shader.fragmentShader.replace(
          '#include <map_fragment>',
          `
        vec3 wall=texture2D(map,vMapUv).rgb;
        if(dusk>0.) {
          vec3 evening=texture2D(lit,vMapUv).rgb;
          float order=fract(dot(floor(vMapUv*8.),vec2(.377,.719)));
          float lamp=smoothstep(.04,.31,max(evening.r,evening.g));
          float blend=mix(dusk,smoothstep(.78*order,.78*order+.22,windows),lamp);
          wall=mix(wall,evening,blend);
        }
        diffuseColor.rgb*=wall;
      `,
        )
    }
  })
  let current = daylight(0),
    prepared = false
  const white = new T.Color()
  const signs = [...m.signs, ...m.km, m.nose, m.bend, m.reverse, m.park]
  function illuminate(sample) {
    current = sample
    if (!prepared && sample.dusk > 0) {
      for (const prepare of facades.values()) prepare()
      prepared = true
    }
    const cover = sample.cover ?? 0
    light.wet.value = sample.wet ?? 0
    water.clouds.value = sample.clouds ?? 0
    water.rain.value = sample.rain ?? 0
    light.shadowFade.value = sample.shadowFade
    light.headlights.value = sample.headlights
    lampsPower.value = sample.lamps
    projectors.value = sample.board
    windows.value = sample.windows
    dusk.value = water.dusk.value = sample.dusk
    water.lampsPower.value = sample.lamps
    water.phase.value = sample.phase
    water.gold.value = sample.gold
    water.solar.value.fromArray(sample.sun).normalize()
    m.lights.toggle(sample.lamps)
    const shade = sample.dusk + (1 - sample.dusk) * 0.32 * cover
    for (const mat of facades.keys())
      mat.color.copy(white).multiplyScalar(1 - cover * 0.23 * (1 - sample.dusk))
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
    sections,
    billboard,
    cutaway,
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
