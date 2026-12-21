import { MathUtils, Spherical, Vector3, type PerspectiveCamera } from 'three'
import { riverEye } from './boat.ts'
import { bridge } from '../world/river.ts'
import type { frameView } from './views.ts'
import { branch, type roadState } from '../simulation/journey.ts'
import { block, portalPostX } from '../world/ring.ts'

const { lerp, smoothstep } = MathUtils
type Road = ReturnType<typeof roadState>

// Мягко упираемся в границу прохода, без излома скорости объектива.
function limit(v: number, bound: number, width = 2) {
  const d = v - bound
  return d < -width ? v : d > width ? bound : bound - (width - d) ** 2 / (4 * width)
}

// Координаты камеры, как и координаты машины, заданы от центра кузова.
// На повороте точка съёмки проходит по реальной оси съезда. Замеряем
// хорду, а не продолжение касательной в сторону деревьев и опор.
export function roadEye(eye: Vector3, road: Road, length: number, height: number) {
  const radius = Math.hypot(eye.x, eye.z)
  if (radius < 4) return
  const side = road.mode === 'leave' ? -1 : 1
  const r = road.station === null ? Infinity : Math.abs(road.station - road.s)
  const ramp = smoothstep(r, 2, 15) * (1 - smoothstep(r, 82, 110))
  if (r < 82) {
    // Боксы в 14 м справа, деревья и фонари в 11 м слева.
    // Держимся перед знаками и клумбами на торцах двора (±15,8 м).
    const width = eye.x < 0 ? 8.4 : 10.4
    const scale = 1 / Math.max(1, (eye.x / width) ** 6 + (eye.z / 13.6) ** 6) ** (1 / 6)
    eye.z *= scale
    eye.x *= scale
    eye.y = lerp(eye.y, limit(eye.y, height + 3.2), smoothstep(1 - scale, 0, 0.32))
  } else {
    // Габарит без порталов и фонарей между разделителем и правой
    // обочиной. Общий верхний план над опорами сохраняем.
    const overhead = smoothstep(eye.y, 8.5, 14)
    const x = eye.x + road.x
    const cruise = length > 7 && road.mode === 'drive' && road.station === null
    const clearance = cruise ? Math.abs(road.s - Math.round(road.s / block) * block) : Infinity
    // У пролётов продолжаем орбиту над отбойником до опоры и ниже щитов.
    // Возвращаемся внутрь до консоли съезда (35 м) и фонарей (42 м).
    const coach = cruise && length > 12
    const reach = Math.hypot(eye.z, 0.5)
    const wide = coach ? 1 - smoothstep(clearance + reach, 22, 34) : 0
    const right = lerp(3.35, portalPostX - 0.6, wide)
    const safe = x > 0 ? limit(x, right) : -limit(-x, 15.6)
    eye.x = lerp(safe - road.x, eye.x, overhead)
    eye.y = lerp(Math.max(eye.y, 1.15), eye.y, overhead)
    if (cruise) {
      // Добираем дистанцию до длинного борта высотой. Под эстакадой
      // или порталом оставляем запас до нижней кромки пролёта.
      const gap = coach
        ? smoothstep(clearance - reach, 18, 46)
        : smoothstep(clearance - Math.hypot(eye.z, 3), 18, 53)
      const span = length * 1.1
      const d = span * span - eye.x * eye.x - eye.z * eye.z
      const rise2 = -limit(-d, 0, 0.19 * span * span)
      const max = lerp(5.05, height + span, gap)
      if (rise2 > 0) {
        const lift = Math.sqrt(Math.max(0, eye.y - height / 2) ** 2 + rise2)
        eye.y = Math.max(eye.y, limit(lift + Math.min(eye.y, height / 2), max, 1))
      }
    }
  }
  if (r > 82 && r < 142) {
    // Консоль над въездом начинается в 5,44 м над асфальтом.
    const blend = smoothstep(r, 82, 94) * (1 - smoothstep(r, 115, 142))
    eye.y = lerp(eye.y, Math.min(5.05, eye.y), blend)
  }
  if (!ramp) return
  const reach = Math.min(radius, 8.8 + length * 0.53)
  let low = 0,
    high = reach
  for (let i = 0; i < 14; i++) {
    const d = (low + high) / 2
    const x = branch(Math.abs(r + side * d)).x - road.x
    if (x * x + d * d < reach * reach) low = d
    else high = d
  }
  const d = (low + high) * 0.5
  eye.x = lerp(eye.x, branch(Math.abs(r + side * d)).x - road.x, ramp)
  eye.z = lerp(eye.z, d, ramp)
  eye.y = lerp(eye.y, Math.min(5.1, height + 1.6), ramp)
}

// В продольном плане объектив находится над проездом. Поперёк двора
// смотрим поверх крон, поперёк дороги — с внутренней стороны полос до
// разделителя. Для того же охвата пары меняем и угол обзора.
export function pairSight(view: ReturnType<typeof frameView>, name: string, landscape: boolean) {
  if (!landscape) return view
  if (name === 'exchange') view.elevation = 0.72
  if (name === 'overtake') {
    view.azimuth = -Math.PI / 2
    const radius = Math.min(view.radius, 11.3)
    const span = 1.13 * view.radius * Math.tan(MathUtils.degToRad(view.fov / 2))
    view.radius = radius
    view.fov = MathUtils.radToDeg(2 * Math.atan(span / radius))
  }
  return view
}

// OrbitControls и режиссура работают с исходной камерой. Перед отрисовкой
// смещаем объектив и компенсируем приближение углом обзора. Следующий
// шаг начинается с исходной позиции, поэтому поправка не накапливается.
export function roadSight(camera: PerspectiveCamera) {
  const nominal = new Vector3()
  const adjusted = new Vector3()
  const anchor = new Vector3()
  const orbit = new Spherical(),
    shown = new Spherical(),
    input = new Spherical()
  const offset = new Vector3()
  const hand = new Vector3()
  let fov = 0
  function release() {
    fov = 0
  }
  function restore() {
    if (!fov) return
    if (camera.position.equals(adjusted)) camera.position.copy(nominal)
    else {
      // Жест приходит в координатах показанного кадра. Применяем только
      // изменение углов и масштаба к исходной орбите до коррекции объектива.
      orbit.setFromVector3(offset.subVectors(nominal, anchor))
      shown.setFromVector3(offset.subVectors(adjusted, anchor))
      input.setFromVector3(offset.subVectors(camera.position, anchor))
      orbit.theta += input.theta - shown.theta
      orbit.phi += input.phi - shown.phi
      orbit.radius *= input.radius / shown.radius
      camera.position.setFromSpherical(orbit).add(anchor)
    }
    camera.fov = fov
    camera.updateProjectionMatrix()
    fov = 0
  }
  // На воде ограничение тоже действует на один кадр. При освобождении
  // прохода возвращается заданная жестом орбита вместе с её высотой.
  function applyRiver(target: Vector3, road: Road) {
    anchor.copy(target)
    nominal.copy(camera.position)
    riverEye(adjusted.copy(nominal), road.x, bridge.s - road.s, true)
    if (!adjusted.equals(nominal)) {
      fov = camera.fov
      camera.position.copy(adjusted)
    }
    camera.lookAt(target)
  }
  type Grip = { radius: number; angle: number }
  // Вручную сокращаем дистанцию вдоль луча взгляда. Оба угла остаются
  // под пальцем, даже когда свободного места справа меньше длины MAN.
  function manualEye(theta: number, phi: number, grip: Grip, road: Road) {
    const turn = MathUtils.smootherstep(1 - Math.cos(theta - grip.angle), 0, 0.24)
    const radius = lerp(grip.radius, Math.max(grip.radius, 18), turn)
    hand.setFromSphericalCoords(radius, phi, theta)
    const crossing = Math.abs(road.s - Math.round(road.s / block) * block)
    const wide = 1 - smoothstep(crossing + Math.hypot(hand.z, 0.5), 22, 34)
    const edge = hand.x > 0 ? lerp(3.35, portalPostX - 0.6, wide) : -15.6
    const scale = Math.abs((edge - road.x) / hand.x)
    hand.multiplyScalar(Math.min(1, scale)).add(anchor)
  }
  function apply(
    target: Vector3,
    road: Road,
    length: number,
    height: number,
    mix: number,
    passing = 0,
    grip?: Grip,
    join?: { t: number; start: { pose: Spherical; orbitFit?: Grip } },
  ) {
    anchor.copy(target)
    nominal.copy(camera.position)
    roadEye(adjusted.copy(nominal), road, length, height)
    if (grip) {
      orbit.setFromVector3(offset.subVectors(nominal, anchor))
      manualEye(orbit.theta, orbit.phi, grip, road)
      adjusted.copy(hand)
    } else if (join?.start.orbitFit) {
      // У обеих камер общий экранный азимут, на возврате меняются
      // только радиус и высота. Нет обратного рывка в сторону водителя.
      manualEye(Math.atan2(adjusted.x, adjusted.z), join.start.pose.phi, join.start.orbitFit, road)
      adjusted.lerp(hand, 1 - join.t)
    }
    adjusted.lerp(nominal, 1 - mix)
    if (passing) {
      // Пока меняется крупность пары, mix ещё не равен единице.
      // Ограничиваем боковой вынос на всей дуге, включая её середину.
      const x = nominal.x + road.x
      const safe = x > 0 ? limit(x, 3.35) : -limit(-x, 15.6)
      const weight = passing * (1 - smoothstep(adjusted.y, 12.5, 15))
      adjusted.x = lerp(adjusted.x, safe - road.x, weight)
    }
    if (adjusted.distanceToSquared(nominal) < 1e-8) return
    fov = camera.fov
    camera.fov = field(target, road, length, height, fov)
    camera.position.copy(adjusted)
    camera.lookAt(target)
    camera.updateProjectionMatrix()
  }
  function field(target: Vector3, road: Road, length: number, height: number, angleOfView: number) {
    const old = nominal.distanceTo(target),
      distance = adjusted.distanceTo(target)
    const depth = Math.min(distance * 0.47, length * 0.36)
    const zoom = (old - depth) / (distance - depth)
    // Для длинного кузова при повороте оставляем запас на ближний свес.
    const tangent = Math.tan(MathUtils.degToRad(angleOfView / 2))
    const angle = Math.atan2(adjusted.x, adjusted.z) - road.yaw
    const side = Math.abs(Math.sin(angle)),
      along = Math.abs(Math.cos(angle))
    const horizontal = (side * length + along * height * 0.8) / (camera.aspect * 1.56)
    const needed = horizontal / Math.max(3, distance - 0.46 * length * along)
    const cap = Math.max(tangent * 1.35, needed)
    return MathUtils.radToDeg(2 * Math.atan(Math.min(tangent * zoom, cap)))
  }
  // Отлёт от ступицы заканчивается в той же точке, откуда камера
  // продолжит сопровождение. Исправляем конечный ключ, а не само колесо.
  function intro(view: ReturnType<typeof frameView>, road: Road, length: number, height: number) {
    nominal
      .setFromSphericalCoords(view.radius, Math.PI / 2 - view.elevation, view.azimuth)
      .add(view.target)
    roadEye(adjusted.copy(nominal), road, length, height)
    view.fov = field(view.target, road, length, height, view.fov)
    orbit.setFromVector3(offset.subVectors(adjusted, view.target))
    view.radius = orbit.radius
    view.azimuth = orbit.theta
    view.elevation = Math.PI / 2 - orbit.phi
  }
  function radius(target: Vector3) {
    return (fov ? nominal : camera.position).distanceTo(target)
  }
  return { apply, applyRiver, restore, release, intro, radius }
}
