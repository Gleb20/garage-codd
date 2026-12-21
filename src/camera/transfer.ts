import { MathUtils, Vector3 } from 'three'
import { cycleView } from './cycle.ts'
import { cue, frameView, type Views } from './views.ts'
import { cycleStation } from '../world/cycle.ts'
import { block, relativeZ } from '../world/ring.ts'
import { cruise, type roadState } from '../simulation/journey.ts'

const { lerp, smoothstep } = MathUtils
type Road = ReturnType<typeof roadState>
type Size = { width: number; height: number }
const station = cycleStation.s

// Сохраняем размер цели на экране, не вынося объектив за край
// велодорожки в столбы и не заходя в остекление входа в портрете.
function closer(view: ReturnType<typeof frameView>, distance: number) {
  if (view.radius <= distance) return view
  const tan = Math.tan(MathUtils.degToRad(view.fov / 2))
  const fov = MathUtils.radToDeg(2 * Math.atan((tan * view.radius) / distance))
  return { ...view, fov, radius: distance }
}

export function ridingView(size: Size, cameras: Views, name: string) {
  return closer(frameView(name, cameras, size, 1, 0), name === 'drive' ? 3.35 : 3.92)
}

// Начинаем подъём после второй эстакады. Держим машину в центре
// на первой дуге съезда, пересекаем кровлю и встречаем велосипед спереди.
export function stationFlight(t: number, car: Road, bike: Road, length: number) {
  const across = MathUtils.smootherstep(t, 0.19, 0.72)
  const follow = MathUtils.smootherstep(t, 0.5, 0.86)
  const origin = {
    x: lerp(lerp(car.x, cycleStation.flight.x, across), bike.x, follow),
    s: lerp(lerp(car.s, station, across), bike.s, follow),
  }
  function frame(size: Size) {
    const start = liftView(size, length, false)
    const end = liftView(size, length, true)
    const rise = smoothstep(t, 0, 0.45)
    const descend = smoothstep(t, 0.57, 1)
    const arc = (a: number, top: number, b: number) => lerp(lerp(a, top, rise), b, descend)
    // За крышей встречаем велосипед вдоль касательной. До выхода на
    // прямую не повторяем поворот руля на дальней дуге велодорожки.
    const yaw = lerp(start.azimuth, -Math.PI + bike.yaw, MathUtils.smootherstep(t, 0.42, 0.92))
    const radius = arc(
      start.radius * Math.cos(start.elevation),
      17,
      end.radius * Math.cos(end.elevation),
    )
    // Держим высоту до дальней кромки кровли. Велосипед открывается за ней.
    const lift = lerp(
      lerp(start.radius * Math.sin(start.elevation), 24, rise),
      end.radius * Math.sin(end.elevation),
      smoothstep(t, 0.67, 1),
    )
    const aim = start.target.clone().lerp(end.target, follow)
    const eye = new Vector3(Math.sin(yaw) * radius, lift, Math.cos(yaw) * radius).add(aim)
    // До отрыва держим длинный кузов в кадре даже в первом повороте.
    // Дальше машина уходит из кадра вместе со съездом.
    const hold = 1 - MathUtils.smootherstep(t, 0.19, 0.45)
    return {
      eye,
      aim,
      hold,
      fov: arc(start.fov, 54, end.fov),
      shift: arc(start.offset, 0, end.offset),
    }
  }
  return { origin, frame }
}

// Выходим на ось велодорожки до подъёма выше консольных светильников.
const cycleAngle = Math.PI
export function liftView(size: Size, length: number, cycle: boolean, riverAngle?: number) {
  const moto = !cycle && length < 3
  const bus = length > 12
  const shot = cycle
    ? cue([0, 0.9, 0], cycleAngle, 0.31, 5.2, 2.5)
    : moto
      ? cue([0, 1, 0], -2.98, 0.17, 7.5, 2.85)
      : cue([0, 1.4, 0], bus ? -3.08 : -2.98, 0.17, Math.max(12, length + 4), 7.3)
  const view = frameView('lift', { lift: shot }, size, 1, 0)
  if (riverAngle !== undefined) {
    // Вертикально над велосипедом оставляем запас до консолей фонарей.
    const fov = MathUtils.clamp(
      MathUtils.radToDeg(2 * Math.atan((0.64 * size.height) / size.width)),
      45,
      54,
    )
    return { ...view, fov, radius: 4.25, azimuth: riverAngle, elevation: 1.37 }
  }
  if (cycle) return closer(view, 3.55)
  // У длинного кузова при взгляде вдоль дороги ближние зеркала
  // заметно шире проекции на плоскости цели.
  if (bus) view.radius = Math.max(20.5, view.radius)
  if (moto) {
    view.radius = Math.max(shot.radius, view.radius)
    return closer(view, shot.radius)
  }
  return view
}

export function flightPlan(source: Road, toCycle: boolean) {
  const parked = source.mode === 'park'
  let lead = 1.28
  if (toCycle && !parked) {
    // Просвет для отрыва камеры от дороги между двумя пролётами.
    const z = (source.s + lead * cruise) % block
    if (z < 22 || z > 130) lead += ((22 - z + block) % block) / cruise
  }
  const from = source.s + (parked ? 0 : (lead + 1.5) * cruise)
  const offset = toCycle ? relativeZ(from, station) : 0
  // На дальних участках поднимаемся выше и идём кратчайшей дугой.
  // Координаты плит меняют круг за пределами видимости, как при езде.
  const span = (parked ? 4.6 : 6) + Math.abs(offset) / 198
  return {
    lead,
    span,
    stop: toCycle ? from - offset : station,
    height: Math.abs(offset) * 0.094,
    // Выбор ветви поворота камеры делаем один раз, даже когда руль
    // проходит через ±π между соседними кадрами.
    turns: Math.round((cycleAngle + (toCycle ? 0 : source.yaw) + 1.4) / (Math.PI * 2)),
  }
}

export function flyover(
  t: number,
  plan: ReturnType<typeof flightPlan>,
  highway: Road,
  cycle: Road,
  length: number,
  heading: number,
) {
  const parked = highway.mode === 'park'
  const center = smoothstep(t, 1.48, 3.55)
  const takeoff = smoothstep(t, 0, 1.62)
  const landing = smoothstep(t, 4.2, 5.1)
  const path = cycleView(t, 1)
  const apron = parked ? 1 - smoothstep(t, 3.1, 3.72) : 0
  const side = lerp(path.road.x, highway.x, apron)
  const origin = {
    x: lerp(lerp(highway.x, side, takeoff), cycle.x, landing),
    s: lerp(highway.s, plan.stop, center) + (cycle.s - station) * landing,
  }
  function frame(size: Size) {
    const { eye, aim, fov } = cycleView(t, size.width / size.height)
    // На стоянке начинаем сразу со двора, не возвращаясь на МКАД.
    eye.x = lerp(eye.x, -5, apron)
    aim.x = lerp(aim.x, 6, apron)
    eye.y += plan.height * Math.sin(Math.PI * center)
    const acrossPark = Math.hypot(cycle.s - station, cycle.x - cycleStation.cycle.x)
    const lift = smoothstep(t, 4, 6)
    const above = Math.min(38, acrossPark * 0.52) * Math.sin(Math.PI * lift)
    const bike = t > 4
    const blend = bike ? smoothstep(t, 4.22, 5.52) : 1 - takeoff
    const shot = liftView(size, length, bike)
    const v = eye.sub(aim)
    // На повороте ракурс следует за касательной велодорожки. Переходим
    // по дуге, иначе при встречных направлениях глаз пересечёт цель.
    const az = Math.atan2(v.x, v.z)
    const yaw = bike
      ? lerp(
          lerp(az, -1.4, smoothstep(t, 4, 4.35)),
          shot.azimuth + heading - plan.turns * Math.PI * 2,
          smoothstep(t, 4.05, 5.85),
        )
      : lerp(az, shot.azimuth, blend)
    const r = lerp(Math.hypot(v.x, v.z), shot.radius * Math.cos(shot.elevation), blend)
    const h = lerp(v.y, shot.radius * Math.sin(shot.elevation), bike ? lift : blend) + above
    aim.lerp(shot.target, blend)
    eye.set(Math.sin(yaw) * r, h, Math.cos(yaw) * r).add(aim)
    // Проходим по центру двора, над проездом между светильниками.
    if (parked && !bike) eye.x = Math.max(-7, eye.x)
    return { eye, aim, fov: lerp(fov, shot.fov, blend), shift: shot.offset * blend }
  }
  return { origin, frame }
}
