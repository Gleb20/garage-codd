import { MathUtils, Vector3 } from 'three'

const { lerp, smootherstep, radToDeg } = MathUtils

// Интеграл smoothstep. Пока меняется материал колеса, вся сцена идёт
// в темпе заставки. К концу дуги время поездки совпадает с реальным.
export function sceneTime(seconds, duration, scale) {
  const ramp = duration * 0.64
  const x = Math.max(0, seconds - duration * 0.27)
  const t = Math.min(1, x / ramp)
  const gain = ramp * t ** 3 * (1 - 0.5 * t) + Math.max(0, x - ramp)
  return scale * seconds + (1 - scale) * gain
}

// В начале ось объектива совпадает с осью ступицы. Поле по вертикали
// задаёт проекция шины в плоскости ближнего плеча. В конце точно drive.
export function wheelCamera(camera, spin, wheel, { width, height }, drive, progress) {
  const hub = spin.getWorldPosition(new Vector3())
  const axis = new Vector3(1, 0, 0).transformDirection(spin.matrixWorld)
  const start = wheel.distance + wheel.shoulder
  const t = smootherstep(progress, 0, 1)
  const turn = smootherstep(progress, 0.07, 0.96)
  const distance = start * (drive.radius / start) ** t
  const slope = (height * wheel.radius) / (wheel.distance * wheel.diameter)
  const span = slope * (Math.tan((drive.fov * Math.PI) / 360) / slope) ** t
  const azimuth = lerp(Math.atan2(axis.x, axis.z), drive.azimuth, turn)
  const elevation = lerp(Math.asin(axis.y), drive.elevation, t) + 0.085 * Math.sin(Math.PI * t)
  const target = hub.lerp(drive.target, t)
  camera.position.setFromSphericalCoords(distance, Math.PI / 2 - elevation, azimuth).add(target)
  camera.lookAt(target)
  camera.fov = radToDeg(2 * Math.atan(span))
  camera.setViewOffset(
    width,
    height,
    (width / 2 - wheel.x) * (1 - t),
    lerp(height / 2 - wheel.y, height * drive.offset, t),
    width,
    height,
  )
  camera.updateMatrixWorld()
}
