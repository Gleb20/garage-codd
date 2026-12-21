import { roadEquipment } from './roadEquipment.ts'
import { daylight } from '../simulation/conditions.ts'
import { bindHotspots } from './hotspots.ts'
import { createCrew } from '../crew/crew.ts'
import { turnSignals, runningLights } from './turnSignals.ts'
import * as T from 'three'
export function shadeFloor(twoWheels = false, bicycle = false) {
  const c = document.createElement('canvas')
  c.width = 512
  c.height = 1024
  const ctx = c.getContext('2d')
  function oval(x, y, w, h, opacity) {
    ctx.save()
    ctx.translate((x / 4) * 512 + 256, (y / 8) * 1024 + 512)
    ctx.scale(w * 128, h * 128)
    const gr = ctx.createRadialGradient(0, 0, 0, 0, 0, 1)
    gr.addColorStop(0, 'rgba(0,0,0,' + opacity + ')')
    gr.addColorStop(0.52, 'rgba(0,0,0,' + opacity * 0.69 + ')')
    gr.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = gr
    ctx.fillRect(-1, -1, 2, 2)
    ctx.restore()
  }
  if (bicycle) {
    oval(0, 0.1, 0.64, 3.65, 0.38)
    for (const z of [-1.65, 1.65]) {
      oval(0, z, 0.36, 0.69, 0.45)
      oval(0, z, 0.122, 0.29, 1)
    }
    return new T.CanvasTexture(c)
  }
  if (twoWheels) {
    oval(0, 0.16, 1.18, 3.72, 0.74)
    for (const z of [-1.746, 1.746]) {
      oval(0, z, 0.65, 0.93, 0.57)
      oval(0, z, 0.204, 0.366, 1)
    }
    return new T.CanvasTexture(c)
  }
  oval(0, 0.15, 1.67, 3.85, 0.78)
  for (const z of [-1.57, 1.57]) {
    oval(0, z, 1.27, 1.54, 0.46)
    for (const x of [-0.8, 0.8]) {
      oval(x, z, 0.45, 0.68, 0.72)
      oval(x, z, 0.232, 0.235, 1)
    }
  }
  return new T.CanvasTexture(c)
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
export function prepare(group, length, height, width, shadow) {
  const root = new T.Group()
  const occlusion = new T.Mesh(
    new T.PlaneGeometry((4 * width) / 2.05, (8 * length) / 5.31),
    new T.MeshBasicMaterial({
      transparent: true,
      map: shadow,
      depthWrite: false,
      toneMapped: false,
    }),
  )
  occlusion.rotation.x = -Math.PI / 2
  occlusion.position.y = -0.001
  root.add(group, occlusion)
  return {
    root,
    group,
    length,
    height,
    width,
    dispose() {
      occlusion.geometry.dispose()
      occlusion.material.dispose()
      occlusion.removeFromParent()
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

// GLB resources belong to the fleet session. Decorations and the shared floor
// texture have shorter and longer lifetimes respectively.
export function mountVehicle(car, parent, road, mirror, shadow, lighting) {
  const { group, length, height, width, definition } = car
  const bicycle = definition.route === 'cycle'
  const contact = car.riderFrame && shadow.isCanvasTexture ? shadeFloor(true, bicycle) : shadow
  const floor = prepare(group, length, height, width, contact)
  const afloat = definition.route === 'water'
  if (afloat) floor.dispose()
  const undo = afloat ? [] : [floor.dispose]
  if (contact !== shadow) undo.push(() => contact.dispose())
  let selection
  function dispose() {
    selection?.dispose()
    selection = undefined
    floor.root.removeFromParent()
    for (const restore of undo.reverse()) restore()
    undo.length = 0
    group.removeFromParent()
  }
  try {
    if (car.mount) undo.push(car.mount(floor.root))
    const movingFrame = car.riderFrame ?? floor.root
    const lamps = definition.indicators && turnSignals(movingFrame, definition.indicators)
    if (lamps) undo.push(lamps.dispose)
    const headlamps = group.getObjectByName('HeadlightsOn')
    const running =
      definition.runningLights && runningLights(movingFrame, definition.runningLights, !!headlamps)
    if (running) undo.push(running.dispose)
    const equipment = roadEquipment(movingFrame, group, definition.id)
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
      equipment?.setNight(headlights)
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
    floor.root.visible = false
    parent.add(floor.root)
    return {
      ...car,
      root: floor.root,
      project: bindHotspots(group, definition.points),
      wipe: equipment?.wipe,
      indicate: lamps?.indicate,
      signalLamps: lamps?.lenses,
      illuminate,
      showCrew:
        driver &&
        ((value) => {
          driver.show(value)
          if (!bicycle) car.support?.(value)
        }),
      steer(angle, speed, dt) {
        if (afloat) driver?.balance(floor.root.rotation.z, floor.root.rotation.x)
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
