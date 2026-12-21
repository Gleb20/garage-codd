import { MathUtils, Vector3 } from 'three'
import { boatView, riverEye } from './boat.ts'
import { trackingView } from './mooring.ts'
import { liftView } from './transfer.ts'
import type { roadState } from '../simulation/journey.ts'
import type { Vehicle } from '../vehicles/types.ts'
import { bridge } from '../world/river.ts'

type Road = ReturnType<typeof roadState>
type Size = { width: number; height: number }
const { lerp, smootherstep: ease } = MathUtils
const tau = 2 * Math.PI
const nearest = (a: number, ref: number) => a + tau * Math.round((ref - a) / tau)

// Обмен на пролёте. Сперва поднимаемся у носа, ведём катер с высоты
// до кромки настила. Дальше за движением по воде подхватываем машину.
export const spanTime = 5.85
export const carEntry = 3.56
export function deckArrival(t: number, road: Road, water: Road, length: number) {
  const follow = ease(t, 0.416, 0.834)
  const origin = {
    x: lerp(water.x, road.x, follow),
    s: lerp(water.s, road.s, follow),
  }

  function frame(size: Size) {
    const bow = trackingView(size)
    const land = liftView(size, length, false)
    const rise = ease(t, 0, 0.44)
    const near = ease(t, 0.64, 1)
    const arc = (a: number, b: number, c: number) => lerp(lerp(a, b, rise), c, near)
    const aim = bow.target.clone().lerp(land.target, follow)
    const yaw = lerp(
      lerp(bow.azimuth, Math.PI * 1.47, ease(t, 0.08, 0.528)),
      tau + land.azimuth,
      ease(t, 0.595, 0.986),
    )
    const height = arc(
      bow.radius * Math.sin(bow.elevation),
      33,
      land.radius * Math.sin(land.elevation),
    )
    const radius = arc(
      bow.radius * Math.cos(bow.elevation),
      20,
      land.radius * Math.cos(land.elevation),
    )
    const eye = new Vector3(Math.sin(yaw) * radius, height, Math.cos(yaw) * radius).add(aim)
    if (eye.y < 0.4) riverEye(eye, origin.x, bridge.s - origin.s)
    return {
      eye,
      aim,
      fov: arc(bow.fov, 65, land.fov),
      shift: arc(bow.offset, 0, land.offset),
    }
  }
  return { origin, frame }
}

// Участок между мостом и станцией. Одна ось над зелёной полосой
// параллельно МКАД, вторая вдоль реки. При обратном полёте из парка
// сначала поднимаемся вместе с велосипедистом, даже на дальней петле.
export const parkTime = 8.15
export function parkFlight(toWater: boolean, boat: Vehicle, length: number, startAngle?: number) {
  let heading: number | undefined
  return function step(t: number, bike: Road, water: Road) {
    const u = toWater ? t : 1 - t
    const rise = ease(u, 0, toWater ? 0.265 : 0.235)
    const along = ease(u, 0.23, 0.699)
    const across = ease(u, 0.699, 0.85)
    const lower = ease(u, toWater ? 0.82 : 0.84, 1)
    const line = 12
    const origin = {
      x: lerp(
        lerp(bike.x, line, toWater ? ease(u, 0.117, 0.266) : ease(u, 0.075, 0.23)),
        water.x,
        across,
      ),
      s: lerp(bike.s, water.s, along),
    }
    // Можно лететь по дороге и спиной вперёд. Фиксируем ближайшее
    // направление при старте, иначе у станции камера разворачивается
    // почти на пол-оборота во время подъёма.
    const parallel =
      startAngle === undefined ? Math.PI - 0.3 : Math.round(startAngle / Math.PI) * Math.PI
    // Закрепляем ближайшую дугу, пока видна касательная велодорожки.
    heading = nearest(bike.yaw + Math.PI, heading ?? parallel)
    if (rise === 1) heading = undefined
    const cycleAngle = startAngle ?? heading ?? parallel
    function frame(size: Size) {
      const a = liftView(size, length, true, startAngle)
      const b = toWater
        ? boatView('drive', boat.views, size, water.yaw, undefined, water.x)
        : trackingView(size)
      const arc = (a: number, b: number, c: number) => lerp(lerp(a, b, rise), c, lower)
      const aim = a.target
        .clone()
        .multiplyScalar(1 - rise)
        .lerp(b.target, lower)
      const yaw = lerp(
        lerp(cycleAngle, parallel, toWater ? ease(u, 0, 0.32) : ease(u, 0.055, 0.235)),
        nearest(b.azimuth, parallel),
        toWater ? ease(u, 0.64, 0.98) : ease(u, 0.59, 0.96),
      )
      let radius, lift
      if (toWater) {
        // Угол меняется с отдельным плавным разгоном. В начале
        // поднимаемся над фонарями велодорожки и лишь затем отлетаем.
        const pitch = arc(a.elevation, 1.36, b.elevation)
        const distance = lerp(lerp(a.radius, 84, ease(u, 0, 0.275)), b.radius, lower)
        radius = distance * Math.cos(pitch)
        lift = distance * Math.sin(pitch)
      } else {
        radius = arc(a.radius * Math.cos(a.elevation), 34, b.radius * Math.cos(b.elevation))
        lift = arc(a.radius * Math.sin(a.elevation), 62, b.radius * Math.sin(b.elevation))
      }
      const eye = new Vector3(radius * Math.sin(yaw), lift, radius * Math.cos(yaw)).add(aim)
      if (eye.y < 0.4) riverEye(eye, origin.x, bridge.s - origin.s)
      return {
        eye,
        aim,
        fov: toWater ? lerp(a.fov, b.fov, lower) : arc(a.fov, 56, b.fov),
        shift: arc(a.offset, 0, b.offset),
      }
    }
    return { origin, frame }
  }
}
