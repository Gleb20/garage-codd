import { unpack } from './masks.ts'
import * as T from 'three'
import { facade, foliage, sign, parking } from './surfaces'
import { block, lane } from '../simulation/journey.ts'
import { interchange } from './interchanges'
import { mainline, roadside } from './furniture'
import { parkingLot } from './parking'
import { verges } from './verges'
import { sideLight, underpass } from './shadow'
import { roadbed } from './roadbed'

const count = 6,
  loop = block * count
const wrap = (z, period) => z - period * Math.floor(z / period + 0.5)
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

export function route([diff, normal, arm], atlas) {
  const baked = atlas && unpack(atlas, count)
  const world = new T.Group(),
    owned = []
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
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <clipping_planes_fragment>',
        `
        #include <clipping_planes_fragment>
        float depthToSubject=length(cameraPosition-vec3(0.,1.,0.));
        if (depthToSubject>4. && cameraPosition.y<11. && 1./gl_FragCoord.w<depthToSubject-3.68) discard;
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
  const sun = underpass()
  const bed = roadbed(m, diff, normal, arm, owned)
  const sections = Array.from({ length: count }, (_, k) => {
    const part = new T.Group(),
      service = new T.Group(),
      straight = new T.Group(),
      lot = new T.Group()
    mainline(part, m, k)
    verges(part, m, k)
    const paths = interchange(part, m, k),
      mark = bed.add(part, paths, baked?.[k].bridge)
    roadside(straight, m, k, false)
    roadside(service, m, k, true)
    parkingLot(lot, m, k)
    lot.position.x = lane
    service.add(lot)
    world.add(part, service, straight)
    const light = baked?.[k].sides ?? [sideLight(straight, m), sideLight(service, m)]
    owned.push(...light)
    return { part, service, straight, ...mark, light, enabled: k === 2 }
  })
  const land = new T.Mesh(
    new T.PlaneGeometry(960, 960),
    new T.MeshStandardMaterial({ color: '#636e4a' }),
  )
  land.position.y = -0.12
  land.rotation.x = -Math.PI / 2
  world.add(land)

  // A single scheduled depot on the loop. On demand, stream the service
  // junction into the next blind approach while the camera faces backwards.
  // Keep the entire section latched until both connectors are out of range.
  function update(s, x, speed = 0, station) {
    bed.travelBlur.value = speed / 135
    world.position.x = -x
    sections.forEach((v, i) => {
      const crossing = i * block,
        centre = crossing + block / 2
      const z = wrap(s - crossing, loop),
        dz = wrap(s - centre, loop)
      if (Math.abs(z) <= 108) sun.update(v.shade, x, z)
      v.part.position.z = z
      v.part.visible = Math.abs(z) < 366
      if (station != null && wrap(station - centre, loop) === 0) v.enabled = true
      else if (Math.abs(dz) > 386) v.enabled = i === 2
      v.service.position.z = v.straight.position.z = dz
      v.service.visible = v.enabled && Math.abs(dz) < 355
      v.straight.visible = !v.enabled && Math.abs(dz) < 355
    })
    sections.forEach((v, i) => v.mark(v, sections[(i + count - 1) % count]))
  }
  return {
    world,
    masks: sections.flatMap((v) => [v.shade, ...v.light]),
    update,
    apply: sun.apply,
    get bindings() {
      return sun.bindings
    },
    dispose() {
      sun.dispose()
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
