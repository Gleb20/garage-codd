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

// Единственный запуск после монтажа. Пока основной кадр за заставкой
// готовится, её часы продолжают идти независимо от времени сцены.
export function wheelIntro(splash, car, velocity) {
  const { wheel } = splash
  const spin = car.group.getObjectByName('WheelSpin_FR')
  let elapsed = 0,
    duration = 0,
    phase = 0,
    scale = 0,
    running = false,
    resumed = false
  let pose,
    revealed = false
  function resume() {
    resumed = true
  }
  document.addEventListener('visibilitychange', resume)
  return {
    get elapsed() {
      return elapsed
    },
    get duration() {
      return duration
    },
    start() {
      running = true
      resumed = true
    },
    dispose() {
      document.removeEventListener('visibilitychange', resume)
    },
    step(dt) {
      if (!duration) {
        const locked = running && !document.hidden && splash.complete && wheel.lock()
        pose = locked || wheel.sample()
        car.roll(MathUtils.euclideanModulo(pose.phase - phase, 2 * Math.PI) * pose.radius)
        phase = pose.phase
        if (!locked) return 0
        duration = pose.shortFlight ? 0.8 : 1.6
        scale = (pose.omega * pose.radius) / velocity
        dt = 0
      }
      if (resumed || document.hidden) dt = 0
      resumed = false
      const previous = sceneTime(elapsed, duration, scale)
      elapsed += dt
      const delta = sceneTime(elapsed, duration, scale) - previous
      phase += (delta * velocity) / pose.radius
      return delta
    },
    paint(ctrl) {
      const t = duration ? Math.min(1, elapsed / duration) : 0
      const layout = wheel.sample()
      if (duration && !revealed) {
        wheel.roll(phase)
        revealed = t >= 0.2 || ctrl.reducedMotion
        splash.reveal(layout, revealed ? 1 : t / 0.2)
      }
      if (t === 1) return true
      ctrl.intro(spin, layout, Math.max(0, (t - 0.2) / 0.8))
      return false
    },
  }
}
