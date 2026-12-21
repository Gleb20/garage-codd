import { MathUtils, Vector3, type PerspectiveCamera } from 'three'
import { fleet, primary, type VehicleId } from '../vehicles/registry.ts'
import { roadEye } from './roadSight.ts'
import type { roadState } from '../simulation/journey.ts'
import type { Views } from './views.ts'
import { bridge, bankWidth } from '../world/river.ts'
import { patrol } from '../simulation/patrol.ts'

const { lerp, degToRad, smootherstep, euclideanModulo } = MathUtils
export const period = 48
export const idleSeconds = 12
export const joinSeconds = 2.5

// Время прибытия, поворот от drive (градусы), дистанция и подъём
// объектива над целью (метры). Стороны меняем без обратного хода.
type Road = ReturnType<typeof roadState>
type Key = [number, number, number, number]
const profiles: Record<VehicleId, Key[]> = {
  poer: [
    [0, 0, 9.12, 0.57],
    [10, 70, 7.9, 0.48],
    [22, 166, 10.6, 2.4],
    [34, 261, 8.4, 1.3],
    [43, 328, 9.8, 0.42],
    [48, 360, 9.12, 0.57],
  ],
  moskvich: [
    [0, 0, 7.66, 0.48],
    [9, 60, 6.6, 0.43],
    [20, 145, 8.3, 1.55],
    [30, 223, 6.95, 0.64],
    [41, 314, 8.2, 2.3],
    [48, 360, 7.66, 0.48],
  ],
  kamaz: [
    [0, 0, 14.2, 0.9],
    [11, 77, 11.9, 0.56],
    [23, 166, 14.5, 3.3],
    [36, 272, 13.3, 1.65],
    [48, 360, 14.2, 0.9],
  ],
  bus: [
    [0, 0, 25.64, 1.59],
    [10, 65, 21, 0.62],
    [19, 132, 17.6, 2.8],
    [29, 207, 23, 3.25],
    [40, 304, 18, 1.35],
    [48, 360, 25.64, 1.59],
  ],
  moto: [
    [0, 0, 5.51, 0.49],
    [12, 92, 4.7, 0.38],
    [23, 174, 5.7, 1.63],
    [33, 245, 4.9, 0.65],
    [43, 326, 5.1, 1.2],
    [48, 360, 5.51, 0.49],
  ],
  velo: [
    [0, 0, 3.35, 0.47],
    [11, 81, 3.16, 0.22],
    [25, 189, 3.35, 1.15],
    [37, 278, 3.04, 0.48],
    [48, 360, 3.35, 0.47],
  ],
  kater: [
    [0, 0, 14.8, 2.15],
    [10, 69, 13.2, 2.8],
    [23, 166, 14.8, 2.25],
    [36, 269, 13.6, 2.9],
    [48, 360, 14.8, 2.15],
  ],
}

// Интеграл smoothstep с участком постоянной скорости посередине.
// На стыках есть короткое удержание и нулевые скорость и ускорение.
function travel(t: number, duration: number) {
  const run = duration - 0.9
  const ramp = run * 0.27
  const u = MathUtils.clamp(t - 0.45, 0, run)
  const edge = Math.min(u, run - u)
  const x = Math.min(1, edge / ramp)
  const span = (ramp * x ** 3 * (1 - x * 0.5) + Math.max(0, edge - ramp)) / (run - ramp)
  return u < run / 2 ? span : 1 - span
}

function sample(keys: Key[], time: number) {
  const t = euclideanModulo(time, period)
  let i = 1
  while (keys[i][0] < t) i++
  const a = keys[i - 1],
    b = keys[i]
  const u = travel(t - a[0], b[0] - a[0])
  return {
    angle: degToRad(lerp(a[1], b[1], u)),
    distance: lerp(a[2], b[2], u),
    lift: lerp(a[3], b[3], u),
  }
}

// Контрольные сечения поставочного корпуса от киля. Прямоугольник
// полной ширины у носа сильно переоценивает свес на косом ракурсе.
const hull = [
  [-5.67, 2.08, 0.46],
  [-5.5, 2.16, 0.61],
  [-4.18, 1.92, 1.15],
  [-3.35, 2.57, 1.3],
  [-3.12, 0.75, 1.66],
  [0, 1.41, 1.48],
  [0, 2.72, 1.38],
  [0.54, 5.01, 0.1],
  [0.78, 1.17, 1.66],
  [2.95, 2.38, 1.31],
  [5.48, 1.03, 1.4],
  [5.67, 0.62, 0.04],
]

export function cinemaProfile(views: Views) {
  const { id, route, dimensions } = fleet.find((m) => m.views === views) ?? primary
  const keys = profiles[id]
  const water = route === 'water'
  const cycle = route === 'cycle'
  const points: Vector3[] = []
  const base = water ? bridge.waterY - patrol.waterline : 0
  for (const sign of [-1, 1]) {
    if (water) {
      for (const [z, y, x] of hull) points.push(new Vector3(sign * x, base + y, z))
    } else if (id === 'bus') {
      // Контур MAN в системе GLB. Ширина по зеркалам есть только у носа,
      // задняя кромка крыши на полметра ближе к центру, чем передний свес.
      for (const [z, x, low, high] of [
        [-7.71, 1.65, 0.17, 3.13],
        [-7, 1.33, 0, 3.9],
        [7, 1.33, 0, 3.9],
        [7.24, 1.14, 0.35, 3.68],
      ])
        for (const y of [low, high]) points.push(new Vector3(sign * x, y, z))
    } else {
      const overhang = id === 'poer' ? 0.19 : id === 'moto' ? 0.07 : 0
      for (const end of [-1, 1])
        for (const y of [0, dimensions.height])
          points.push(
            new Vector3((sign * dimensions.width) / 2, y, end * (dimensions.length / 2 + overhang)),
          )
    }
  }
  if (cycle || id === 'moto') points.push(new Vector3(0, 2.05, -0.15))

  // Угол монотонен. Восстанавливаем время прямо внутри проезда,
  // не привязываясь к ближайшему ключу или целому обороту.
  const eye = new Vector3()
  function visible(angle: number, radius: number, phi: number, road: Road) {
    if (route !== 'road') return angle
    eye.setFromSphericalCoords(radius, phi, angle)
    roadEye(eye, road, dimensions.length, dimensions.height)
    return (
      angle + euclideanModulo(Math.atan2(eye.x, eye.z) - angle + Math.PI, 2 * Math.PI) - Math.PI
    )
  }

  // У длинной машины ограничение обочины заметно меняет видимый
  // азимут. Выбираем фазу именно по нему, в том числе при сильном зуме.
  function phase(angle: number, base: number, aspect: number, road: Road) {
    const at = (time: number) => {
      const v = shot(time, base, aspect, road)
      return visible(v.azimuth, v.radius, Math.PI / 2 - v.elevation, road)
    }
    const first = at(0)
    const target = first + euclideanModulo(angle - first, 2 * Math.PI)
    let low = 0,
      high = period
    for (let i = 0; i < 32; i++) {
      const mid = (low + high) * 0.5
      if (at(mid) < target) low = mid
      else high = mid
    }
    return high
  }

  // При смене дистанции восстанавливаем угол исходной орбиты, который
  // после roadEye даст угол проезда. Решение нужно только на возврате.
  function orbitAngle(angle: number, radius: number, phi: number, road: Road) {
    if (route !== 'road' || Math.abs(visible(angle, radius, phi, road) - angle) < 1e-8) return angle
    let low = angle - Math.PI / 2,
      high = angle + Math.PI / 2
    for (let i = 0; i < 26; i++) {
      const mid = (low + high) * 0.5
      if (visible(mid, radius, phi, road) < angle) low = mid
      else high = mid
    }
    return (low + high) * 0.5
  }

  function shot(time: number, azimuth: number, aspect: number, road: Road) {
    const { angle, distance, lift } = sample(keys, time)
    const theta = azimuth + angle
    let radius = distance
    if (water) {
      // Вдоль берега укорачиваем горизонтальный вынос по лучу, сохраняя
      // азимут. На плёсе компенсируем сближение подъёмом камеры.
      const angle = theta + road.yaw
      const dx = Math.sin(angle),
        dz = Math.cos(angle)
      const z = bridge.s - road.s
      const side = Math.sign(dz)
      const range = Math.sqrt(radius * radius - lift * lift)
      let width = Infinity
      for (let i = 0; i <= 6; i++)
        width = Math.min(width, bankWidth(road.x + (dx * range * i) / 6, side))
      const space = Math.max(1.6, width - side * z - 1.7)
      const reach = range / (1 + ((range * dz) / space) ** 6) ** (1 / 6)
      const clear = Math.max(bridge.minX - road.x, road.x - bridge.maxX)
      const height = lift + (1 - reach / range) * lerp(0.35, 10, smootherstep(clear, 20, 42))
      return {
        azimuth: theta,
        radius: Math.hypot(reach, height),
        elevation: Math.atan2(height, reach),
      }
    }
    if (cycle) {
      // Стойки фонарей в 2,85 м от оси велодорожки.
      radius = distance / (1 + ((distance * Math.sin(theta)) / 2.16) ** 6) ** (1 / 6)
    } else {
      // Дольше держим фокусное расстояние при движении вдоль дороги.
      // У борта сужаем дугу заранее, до упора в границы roadSight.
      const side = Math.sin(theta)
      const reach = side > 0 ? 8.6 : 13.3
      const far = distance * lerp(1, 1.27, smootherstep(1 / aspect, 0.8, 1.9))
      radius = far / (1 + ((far * side) / reach) ** 6) ** (1 / 6)
    }
    return { azimuth: theta, radius, elevation: Math.asin(lift / radius) }
  }
  const point = new Vector3()
  function bounds(camera: PerspectiveCamera, heading: number) {
    // Крайние лучи считаем после обхода препятствий. Учитываем реальную
    // глубину ближнего угла и перспективу, включая поворот корпуса.
    const sin = Math.sin(heading),
      cos = Math.cos(heading)
    camera.updateMatrixWorld()
    let left = Infinity,
      right = -Infinity,
      vertical = 0
    for (const { x, y, z } of points) {
      point.set(x * cos + z * sin, y, z * cos - x * sin).applyMatrix4(camera.matrixWorldInverse)
      const depth = Math.max(0.1, -point.z)
      const h = point.x / depth
      left = Math.min(left, h)
      right = Math.max(right, h)
      vertical = Math.max(vertical, Math.abs(point.y / depth))
    }
    return { left, right, vertical }
  }
  function frame(camera: PerspectiveCamera, heading: number) {
    const { left, right, vertical } = bounds(camera, heading)
    // На оси длинного кузова смена ближнего угла не должна вызывать
    // резкое приближение. Сохраняем часть ширины общего плана.
    const half = (right - left) * 0.5
    const front = route === 'road' ? (dimensions.length * 0.22) / camera.position.length() : 0
    const horizontal = Math.hypot(half, front) / (camera.aspect * (water ? 0.85 : 0.84))
    const tan = (horizontal ** 8 + (vertical / 0.8) ** 8) ** (1 / 8)
    return { tan, shiftX: (left + right) / (4 * tan * camera.aspect) }
  }
  return { phase, shot, frame, bounds, orbitAngle }
}
