import { CatmullRomCurve3, MathUtils, Vector3 } from 'three'
import { cyclePoint, cycleStation } from '../world/cycle.ts'
import { cycleTrip, tripTime } from '../simulation/cycle.ts'

// В верхнем крупном плане шлем и кисти остаются в кадре. Ограничиваем
// горизонтальный угол даже на широком экране, чтобы за велосипедом
// было видно только полотно велодорожки.
export function cycleArrival(aspect: number) {
  return {
    target: new Vector3(0, 1.32, 0),
    azimuth: Math.PI,
    elevation: 1.24,
    radius: 2.26,
    fov: MathUtils.radToDeg(2 * Math.atan(Math.min(0.43, 0.36 / aspect))),
    offset: 0.11 * MathUtils.smoothstep(aspect, 0.9, 1.52),
  }
}

const { cycle, flight, x: lot } = cycleStation
const flightTime = 6,
  inspectTime = 4
export const rideStart = flightTime + inspectTime
export const rideEnd = rideStart + tripTime
export const cycleDuration = rideEnd + rideStart
const ease = (t: number) => MathUtils.smoothstep(t, 0, 1)
const curve = (points: number[][]) =>
  new CatmullRomCurve3(points.map(([x, y, z]) => new Vector3(x, y, z)))

// В системе постоянной станции. Над зелёной полосой берём высоту
// заранее, затем спускаемся к седловине над кровлей и за фасад.
const crane = curve([
  [-8, 3.8, 12],
  [-3, 14, 9],
  [9, 24, 5],
  [25, 25, 2],
  [lot, 19, 0],
  [flight.x, flight.y, 0],
  [cycle.x - 4, 10.8, 2],
  [cycle.x + 3.75, 6, 4.65],
  [cycle.x + 6.7, 2.5, 2.25],
])
const subject = curve([
  [2, 1, -2],
  [18, 4, 0],
  [33, 4, 0],
  [lot, 1.3, -1],
  [lot + 10, 3, -2],
  [cycle.x + 7, 1, -3],
  [cycle.x, 0.8, -2],
  [cycle.x, 0.95, -0.5],
  [cycle.x, 1.65, 0],
])

export function cycleView(time: number, aspect: number) {
  const t = MathUtils.clamp(time, 0, cycleDuration)
  const leg = Math.min(t, cycleDuration - t)
  const road = cycleTrip(t - rideStart)
  const portrait = ease((1.4 - aspect) / 1.05)
  let fov = 48 + portrait * 22
  let eye, aim
  if (leg < flightTime) {
    const u = ease(leg / flightTime)
    const k = crane.getUtoTmapping(u, 0)
    eye = crane.getPoint(k)
    aim = subject.getPoint(k)
    // Для отсечения декораций камера остаётся рядом с началом сцены.
    road.x = MathUtils.lerp(eye.x, cycle.x, ease((k - 0.74) / 0.26))
    eye.x -= road.x
    aim.x -= road.x
    fov += 9 * (1 - ease((k - 0.7) / 0.3))
  } else {
    const look = cyclePoint(road.distance + 3)
    const behind = cyclePoint(road.distance - 4.25)
    const blend = ease((leg - flightTime - 0.8) / (inspectTime - 0.8))
    eye = new Vector3(behind.x - road.x, 1.96, road.s - behind.s)
    aim = new Vector3(look.x - road.x, 0.91, road.s - look.s)
    if (blend < 1) {
      // После круга ненадолго показываем обратный ракурс от фасада.
      const reverse = t > rideEnd ? Math.sin(Math.PI * blend) : 0
      const angle = Math.atan2(6.7, 2.25) * (1 - blend) - 1.36 * reverse
      const r = MathUtils.lerp(Math.hypot(6.7, 2.25), 4.25, blend)
      eye.set(r * Math.sin(angle), 2.5 - 0.54 * blend, r * Math.cos(angle))
      aim.set(0, 1.65 - 0.74 * blend, -3 * blend * (1 - reverse))
    }
  }
  fov += (5 + 17 * portrait) * ease((leg - 4) / 2) * (1 - ease((leg - 6.8) / 3.2))
  // В портрете совмещаем ось взгляда с вывеской, иначе край
  // пиктограммы уходит за экран на косом ракурсе.
  aim.z += portrait * 0.98 * ease((leg - 4.9) / 1.1) * (1 - ease((leg - 6.8) / 1.6))
  return { road, eye, aim, fov }
}
