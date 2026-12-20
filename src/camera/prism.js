import { MathUtils, Vector3 } from 'three'
import { approachingBoard, projectIndex } from '../simulation/prism.ts'
import { boardSites, relativeZ } from '../world/ring.ts'
import { vehicleById } from '../vehicles/registry.ts'
import { cameraAnchors } from './anchors.ts'

const { lerp, smoothstep, smootherstep } = MathUtils
const flightTime = 1.36

// При ручном вращении и обменах объектив может оказаться за экраном.
export function clearBoard(eye, origin) {
  const x = eye.x + origin.x
  for (const site of boardSites) {
    const dz = Math.abs(relativeZ(origin.s, site.s) - eye.z)
    const left = site.x - 3.42
    if (dz > 9 || eye.y > 12 || x < left || x > site.x + 3.42) continue
    const clear = Math.max(smoothstep(dz, 1.35, 9), smoothstep(eye.y, 11.3, 12))
    eye.x = lerp(left, x, clear) - origin.x
    return
  }
}

// Не меняем цель, часы режиссуры и состояние OrbitControls во время паузы.
export function projectView(camera, orbit, sim, ctrl, scene, getSize, invalidate, ui) {
  const { prism } = sim
  let flight, shortcut
  function available() {
    if (sim.mode !== 'drive' || vehicleById[sim.current]?.route !== 'road' || prism.moving) return
    return approachingBoard(sim.road.s)
  }
  const corner = new Vector3()
  function project() {
    const layer = ui.current
    if (!layer || flight) return
    const { road } = sim
    const site = (shortcut = available())
    if (!site) return layer.place(false)
    const ahead = relativeZ(site.s, road.s)
    camera.updateMatrixWorld()
    const { width, height } = getSize()
    let x = Infinity,
      y = Infinity,
      r = -Infinity,
      b = -Infinity
    for (const i of [-1, 1])
      for (const j of [-1, 1]) {
        corner.set(site.x - road.x + i * 3.15, site.y + j * 1.72, -ahead).project(camera)
        if (Math.abs(corner.z) > 1) return layer.place(true)
        const u = ((1 + corner.x) * width) / 2,
          v = ((1 - corner.y) * height) / 2
        x = Math.min(x, u)
        y = Math.min(y, v)
        r = Math.max(r, u)
        b = Math.max(b, v)
      }
    const w = Math.max(52, r - x + 10),
      h = Math.max(48, b - y + 10)
    if (r < 0 || b < 0 || x > width || y > height || camera.position.z <= -ahead)
      return layer.place(true)
    layer.place(true, { x: (x + r - w) / 2, y: (y + b - h) / 2, w, h })
  }

  function publish() {
    if (!flight) return ui.current?.show(null)
    const { time, back } = flight
    ui.current?.show({
      index: projectIndex(flight.site, prism.index),
      ready: !back && time === flightTime && !prism.moving,
      back,
    })
    invalidate()
  }
  function command(action) {
    if (action === 'resize') {
      if (flight) {
        frame(0)
        invalidate()
      }
      return
    }
    if (action === 'open') {
      if (!shortcut || flight || !ui.current || shortcut !== available()) return
      flight = {
        start: camera.position.clone(),
        gaze: camera.quaternion.clone(),
        fov: camera.fov,
        horizontal: camera.view.offsetX / camera.view.fullWidth,
        offset: camera.view.offsetY / camera.view.fullHeight,
        site: shortcut,
        center: cameraAnchors(sim.road).prismatrons[boardSites.indexOf(shortcut)],
        time: 0,
        back: false,
        enabled: orbit.enabled,
      }
      orbit.enabled = false
    } else if (!flight || flight.back) return
    else if (action === 'back') flight.back = true
    else if (flight.time !== flightTime || !prism.start(action)) return
    publish()
  }

  function frame(dt) {
    if (!flight) return false
    const { start, gaze, center, fov, offset, back } = flight
    const wasMoving = prism.moving
    prism.step(dt, ctrl.reducedMotion)
    const elapsed = flight.time
    const step = ctrl.reducedMotion ? flightTime : dt
    const time = (flight.time = MathUtils.clamp(elapsed + (back ? -step : step), 0, flightTime))
    const u = smootherstep(time, 0, flightTime)
    const { width, height } = getSize()
    const { top, bottom } = ui.current.reserve()
    const aspect = width / height
    const span = Math.max(7.25 / aspect, (4.85 * height) / Math.max(110, height - top - bottom))
    const z = Math.max(7.5, span * 0.76)
    const finalFov = MathUtils.radToDeg(2 * Math.atan(span / (2 * z)))
    // Вдоль проезжей части набираем высоту, лишь затем пересекаем шумозащитный экран.
    const approach = start.z - center.z
    const cross = Math.max(0.32, 1 - 26 / Math.max(1, approach - z))
    camera.position.set(
      lerp(start.x, center.x - 0.24, smoothstep(u, cross, 1)),
      lerp(start.y, center.y - 0.38, u) + 2.4 * Math.sin(Math.PI * u),
      lerp(start.z, center.z + z, u),
    )
    camera.lookAt(center)
    camera.quaternion.slerp(gaze, 1 - smoothstep(u, 0, 0.62))
    camera.fov = lerp(fov, finalFov, u)
    const shift = lerp(offset, (bottom - top) / (2 * height), u)
    camera.setViewOffset(
      width,
      height,
      width * flight.horizontal * (1 - u),
      height * shift,
      width,
      height,
    )
    scene.billboard.update(camera, prism)
    if (back && !time) {
      orbit.enabled = flight.enabled
      flight = undefined
      publish()
    } else if ((elapsed !== time && time === flightTime) || wasMoving !== prism.moving) publish()
    if (back || prism.moving || time < flightTime) invalidate()
    return true
  }
  return {
    project,
    command,
    frame,
    get paused() {
      return !!flight
    },
  }
}
