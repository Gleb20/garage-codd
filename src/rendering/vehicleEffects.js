import { roadEquipment } from './roadEquipment.ts'
import { daylight } from '../simulation/conditions.ts'
import { bindHotspots } from './hotspots.ts'
import { createCrew } from '../crew/crew.ts'
import { turnSignals, runningLights, frontPair } from './turnSignals.ts'
import * as T from 'three'

// Одной ортографической картой охватываем обе машины при передаче камеры.
// Радиус ограничивает повёрнутый кузов вместе с выдвинутой мачтой.
// Запас по длине учитывает смещённый центр кузова и фильтрацию PCF.
function shadowRadius({ length, width, height, definition }) {
  const lift = definition.points.mast ? 4 : 0
  return Math.max(6, Math.ceil(Math.hypot(length / 2 + 0.4, width / 2, height + lift)))
}

export function fitVehicleShadow(key, vehicles) {
  let first, second
  for (const id in vehicles) {
    const car = vehicles[id]
    if (!car.root.visible || car.definition.route === 'water') continue
    if (!first) first = car
    else second = car
  }
  if (!first) return
  const a = first.root.position
  const b = second?.root.position ?? a
  const x = (a.x + b.x) / 2
  const z = (a.z + b.z) / 2
  const radius = Math.max(first.shadowRadius, second?.shadowRadius ?? 0) + a.distanceTo(b) / 2
  const target = key.target.position
  const camera = key.shadow.camera
  if (target.x === x && target.z === z && camera.top === radius) return
  // Переносим источник вместе с целью, сохраняя направление света.
  key.position.sub(target).setLength(radius + 2)
  target.set(x, 0, z)
  key.target.updateMatrixWorld()
  key.position.add(target)
  camera.left = camera.bottom = -radius
  camera.right = camera.top = radius
  // При перелёте между МКАД и велодорожкой модели расходятся на сотни метров.
  camera.far = Math.max(500, 2 * radius + 4)
  camera.updateProjectionMatrix()
  key.shadow.radius = Math.max(1, (3.5 * 6) / radius)
}

export function highlight(scene, id, definition) {
  const highlighted = []
  if (!id) return
  scene.traverse((o) => {
    if (!o.isMesh || o.userData.trim) return
    if (!(definition.highlight?.(o, id) ?? definition.actionFor(o) === id)) return
    const old = o.material,
      light = old.clone()
    light.onBeforeCompile = old.onBeforeCompile
    light.customProgramCacheKey = old.customProgramCacheKey.bind(old)
    if (light.emissive) light.emissive.addScalar(0.105)
    light.transparent = old.transparent
    o.material = light
    const rim = new T.Mesh(
      o.geometry,
      new T.ShaderMaterial({
        vertexShader: `void main(){ vec4 v=modelViewMatrix*vec4(position,1.); vec3 n=normalMatrix*normal;
      vec4 p=projectionMatrix*v; p.xy+=normalize(n.xy+vec2(.0001))*vec2(.003,.005)*p.w;gl_Position=p;}`,
        fragmentShader: 'void main(){gl_FragColor=vec4(1.,1.,1.,.88);}',
        side: T.BackSide,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: 2,
        polygonOffsetUnits: 2,
      }),
    )
    rim.raycast = () => {}
    rim.userData.trim = true
    highlighted.push([o, old, rim])
  })
  for (const [o, , rim] of highlighted) o.add(rim)
  return {
    sync() {
      for (const [mesh, source] of highlighted) {
        const mat = mesh.material
        if (!source.emissive) continue
        mat.emissive.copy(source.emissive).addScalar(0.105)
        mat.emissiveIntensity = source.emissiveIntensity
        mat.opacity = source.opacity
      }
    },
    dispose() {
      for (const [o, old, rim] of highlighted) {
        o.remove(rim)
        o.material.dispose()
        o.material = old
        rim.material.dispose()
      }
    },
  }
}

// Three's shared shadow material can keep the previous opaque map in its
// uniforms, then upload it again after its ImageBitmap has been closed.
// Isolate that cache per model. Keep Three's own variants for cutouts.
function localDepth(group) {
  const depth = new T.MeshDepthMaterial()
  const meshes = []
  group.traverse((mesh) => {
    if (!mesh.isMesh || !mesh.castShadow || mesh.customDepthMaterial) return
    const mat = mesh.material
    if (
      Array.isArray(mat) ||
      mat.alphaTest ||
      mat.alphaToCoverage ||
      mat.displacementMap ||
      mat.clipShadows
    )
      return
    mesh.customDepthMaterial = depth
    meshes.push(mesh)
  })
  return () => {
    for (const mesh of meshes) mesh.customDepthMaterial = undefined
    depth.dispose()
  }
}

// GLB принадлежит сессии, при демонтаже снимаем только добавленные узлы.
export function mountVehicle(car, parent, road, mirror, lighting) {
  const { group, definition } = car
  const bicycle = definition.route === 'cycle'
  const afloat = definition.route === 'water'
  const root = new T.Group().add(group)
  const undo = []
  let selection
  function dispose() {
    selection?.dispose()
    selection = undefined
    root.removeFromParent()
    for (const restore of undo.reverse()) restore()
    undo.length = 0
    group.removeFromParent()
  }
  try {
    if (car.mount) undo.push(car.mount(root))
    const movingFrame = car.riderFrame ?? root
    const lamps = definition.indicators && turnSignals(movingFrame, definition.indicators)
    if (lamps) undo.push(lamps.dispose)
    const headlamps = group.getObjectByName('HeadlightsOn')
    const running =
      definition.runningLights && runningLights(movingFrame, definition.runningLights, !!headlamps)
    if (running) undo.push(running.dispose)
    const dipped = definition.lowBeam && frontPair(movingFrame, definition.lowBeam, 'LowBeam')
    const fog = definition.fog && frontPair(movingFrame, definition.fog, 'Fog')
    const repeaters =
      definition.repeaters && frontPair(movingFrame, definition.repeaters, 'Repeater')
    for (const pair of [dipped, fog, repeaters]) if (pair) undo.push(pair.dispose)
    const equipment = roadEquipment(group, definition.id)
    if (equipment) undo.push(equipment.dispose)
    const seat = definition.seats.driver
    const wheel = group.getObjectByName('SteeringWheel')
    const driver = seat && createCrew(seat, wheel?.userData.gripTilt, movingFrame)
    let velocity = 0
    if (driver) {
      undo.push(driver.dispose)
      movingFrame.add(driver.root)
      driver.ride?.(velocity)
    }
    // Только штатные приборы. Кнопки маячков, табло и прожектора
    // остаются у механики, автоматический свет их не запускает.
    const panels = new Map()
    const lenses = new Map()
    const halos = new Map()
    headlamps?.traverse(({ material: m }) => {
      if (m?.isSpriteMaterial) halos.set(m, m.opacity)
      // Клип STEP сразу раскрывает геометрию целиком. Вместе с накалом
      // проявляем и саму накладку, иначе её белая основа видна с первого кадра.
      if (m?.isMeshStandardMaterial) {
        m.transparent = true
        m.depthWrite = false
        m.forceSinglePass = true
        lenses.set(m, m.emissiveIntensity)
      }
    })
    group.traverse(({ material: m }) => {
      if (!m?.isMeshStandardMaterial) return
      if (
        [
          'Instruments',
          'Displays',
          'Дисплеи',
          'Cabin light',
          'Work lights',
          'Canopy / work strips',
        ].includes(m.name)
      )
        panels.set(m, m.emissiveIntensity)
    })
    function illuminate({ headlights, instruments, dusk, cover = 0 }) {
      running?.setNight(headlights)
      dipped?.indicate(headlights > 0 ? 'both' : null, headlights)
      fog?.indicate(headlights < 1 ? 'both' : null, 1 - headlights)
      car.setNight?.(headlights, instruments)
      for (const [m, power] of panels) m.emissiveIntensity = power * (0.52 + 0.48 * instruments)
      for (const [m, opacity] of halos) m.opacity = opacity * headlights
      for (const [m, power] of lenses) {
        m.opacity = headlights
        m.emissiveIntensity = power * headlights
      }
      driver?.setNight(dusk + (1 - dusk) * 0.37 * cover)
      selection?.sync()
    }
    illuminate(road.light ?? daylight(0))
    undo.push(localDepth(group))
    if (definition.reflections)
      undo.push(mirror.apply(group, definition.reflections, road.paintLight))
    undo.push(road.apply(group, afloat))
    if (lighting) undo.push(lighting.decorate(group, definition.id))
    root.visible = false
    parent.add(root)
    return {
      ...car,
      root,
      shadowRadius: shadowRadius(car),
      project: bindHotspots(group, definition.points),
      wipe: equipment?.wipe,
      indicate:
        lamps &&
        ((side) => {
          lamps.indicate(side)
          repeaters?.indicate(side)
        }),
      signalLamps: lamps?.lenses,
      illuminate,
      showCrew:
        driver &&
        ((value) => {
          driver.show(value)
          if (!bicycle) car.support?.(value)
        }),
      steer(angle, speed, dt) {
        if (afloat) driver?.balance(root.rotation.z, root.rotation.x)
        car.steer?.(angle, speed, dt)
        if (bicycle) {
          velocity = speed ?? 0
          if (!velocity) driver?.ride?.(0)
        } else if (wheel) driver?.turn(wheel.quaternion)
      },
      resetSpin:
        car.resetSpin &&
        (() => {
          car.resetSpin()
          driver?.ride?.(velocity)
        }),
      roll(metres) {
        car.roll(metres)
        driver?.ride?.(velocity)
      },
      hover(id) {
        selection?.dispose()
        selection = id && definition.actionFor ? highlight(group, id, definition) : undefined
      },
      dispose,
    }
  } catch (error) {
    dispose()
    throw error
  }
}
