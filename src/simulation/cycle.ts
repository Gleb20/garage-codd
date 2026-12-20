import { roadState } from './journey.ts'
import { cyclePoint, cycleLength } from '../world/cycle.ts'

const cruise = 6,
  ramp = 4
export const tripTime = cycleLength / cruise + ramp

// Между двумя остановками, без зависимости от частоты кадров. За
// каждую рампу разгона/торможения проходим половину пути на крейсере.
export function cycleTrip(seconds: number, lap = 0) {
  const t = Math.max(0, Math.min(seconds, tripTime))
  const edge = Math.min(t, tripTime - t)
  const u = Math.min(1, edge / ramp)
  const speed = cruise * u * u * (3 - 2 * u)
  const run = cruise * ramp * u ** 3 * (1 - u * 0.5)
  const distance =
    t < ramp ? run : t > tripTime - ramp ? cycleLength - run : cruise * (t - ramp / 2)
  const mode = edge === 0 ? 'park' : edge >= ramp ? 'ride' : t < ramp ? 'leave' : 'enter'
  return { ...cyclePoint(distance), distance: distance + lap * cycleLength, speed, mode }
}

// У станции после полной остановки сначала раскладывается опора,
// затем исчезает фигура. Отправление начинает traffic после посадки.
export const standTime = 0.48
export const cycleSpeed = cruise
const settle = 2 * standTime
const brakeDistance = (cruise * ramp) / 2

// План сверху успевает закрыть горизонт. Выбираем однотонный участок
// между знаками, дальше 8 м от зелёной площадки. В конце петли, когда
// площадка уже близко, остаёмся на исходной траектории.
const hold = 0.4
function cutTime(start: number) {
  const ready = 1.85
  const interval = cycleLength / 16
  const distance = start + ready * cruise
  const phase = distance - Math.round(distance / interval) * interval
  return ready + (phase > -2 && phase < 8.4 ? (8.4 - phase) / cruise : 0)
}

export function cycleJourney(start = 0, parked = false) {
  const road = { ...roadState(0, parked), station: null, distance: start, reframe: 0 }
  let lap = 0,
    duration = 0,
    cursor = start,
    skip = 0,
    departure = start

  function place(distance: number, speed: number, wheelbase: number) {
    const p = cyclePoint(distance)
    const a = cyclePoint(distance - wheelbase / 2)
    const b = cyclePoint(distance + wheelbase / 2)
    // Положение на петле и одометр совпадают до первой подачи станции.
    // После неё риг по-прежнему получает только реально пройденные метры.
    const delta = distance - cursor
    cursor = distance
    road.distance += delta
    road.travel += delta
    road.speed = speed
    road.s = p.s
    road.x = p.x
    road.yaw = Math.atan2(-p.dx, -p.dz)
    // Векторное произведение касательных сохраняет знак при переходе через ±π.
    road.turn = Math.atan(a.dz * b.dx - a.dx * b.dz)
    return delta
  }
  place(start, parked ? 0 : cruise, 1)

  function begin() {
    const entering = road.mode === 'drive'
    departure = cursor
    lap = entering
      ? Math.ceil((departure + brakeDistance) / cycleLength) - 1
      : Math.round(departure / cycleLength)
    const coast = entering ? ((lap + 1) * cycleLength - departure - brakeDistance) / cruise : 0
    road.reframe = coast > 4 ? cutTime(departure) : 0
    road.approach = road.reframe ? road.reframe + hold : coast
    skip = (coast - road.approach) * cruise
    duration = ramp + (entering ? road.approach + settle : 0)
    road.elapsed = road.progress = 0
    road.remaining = duration
    road.mode = entering ? 'enter' : 'leave'
    return duration
  }

  function step(dt: number, wheelbase: number) {
    if (road.mode === 'park') return 0
    if (road.mode === 'drive') return place(cursor + cruise * dt, cruise, wheelbase)
    const t = road.elapsed + dt
    road.elapsed = Math.min(t, duration)
    road.remaining = duration - road.elapsed
    road.progress = road.elapsed / duration
    if (road.mode === 'leave') {
      if (t >= duration) {
        road.mode = 'drive'
        return place(departure + brakeDistance + (t - duration) * cruise, cruise, wheelbase)
      }
      const p = cycleTrip(t, lap)
      return place(p.distance, p.speed, wheelbase)
    }
    if (skip && t >= road.reframe) {
      // Переставляем только окружение, не прибавляя этот отрезок к пробегу.
      cursor += skip
      departure += skip
      skip = 0
    }
    if (t < road.approach) {
      const delta = place(departure + t * cruise, cruise, wheelbase)
      if (skip) {
        // Выпрямляем руль и корпус перед выходом на прямую у станции.
        const u = Math.min(1, (road.reframe - t) / 0.68)
        road.turn *= u * u * (3 - 2 * u)
      }
      return delta
    }
    const p = cycleTrip(tripTime - Math.max(0, road.remaining - settle), lap)
    if (!road.remaining) road.mode = 'park'
    return place(p.distance, p.speed, wheelbase)
  }
  return { road, begin, step }
}
