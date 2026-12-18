import type { Indicator } from '../vehicles/types.ts'
import { approach, lane, laneLead, laneWidth, nextStop } from '../world/ring.ts'

export type RoadMode = 'drive' | 'enter' | 'leave' | 'park'
export const cruise = 80 / 3.6
const clamp = (x: number) => Math.min(1, Math.max(0, x))
const smooth = (x: number) => x * x * x * (10 + x * (6 * x - 15))

const reach = approach + laneLead
const shift = laneLead - 5

// По обе стороны стоянки r отсчитывается от неё. До геометрии съезда
// остаётся 5 м прямой по первой полосе. Наклон и кривизна на стыках нулевые.
export function branch(r: number) {
  const change = r > reach - shift
  const span = change ? shift : 28
  const width = change ? laneWidth : 4.2
  const u = clamp(((change ? reach : approach) - r) / span)
  const v = clamp((78 - r) / 54)
  const x = change ? -laneWidth * smooth(1 - u) : width * smooth(u) + (lane - 4.2) * smooth(v)
  const slope =
    (width / span) * 30 * u * u * (1 - u) ** 2 + ((lane - 4.2) / 54) * 30 * v * v * (1 - v) ** 2
  const curve =
    (width / (span * span)) * 60 * u * (1 - u) * (1 - 2 * u) +
    ((lane - 4.2) / (54 * 54)) * 60 * v * (1 - v) * (1 - 2 * v)
  const cos = 1 / Math.hypot(1, slope)
  return { x, cos, sin: cos * slope, angle: Math.atan(slope), curvature: curve * cos ** 3 }
}

// Arc length lookup keeps wheel travel and speed independent of the yaw.
// Brake earlier for the bends, then roll to a stop on the straight apron.
const resolution = 64,
  samples = reach * resolution
const lengths = [0],
  times = [0]
const velocity = (r: number) =>
  cruise *
  Math.min(1, Math.sqrt(Math.max(0, r / 22))) *
  (0.49 + 0.14 * smooth(clamp((r - 24) / 19)) + 0.37 * smooth(clamp((r - 61) / 32)))
for (let i = 1; i <= samples; i++) {
  const r = i / resolution
  const d = Math.hypot(1 / resolution, branch(r).x - branch(r - 1 / resolution).x)
  lengths.push(lengths[i - 1] + d)
  times.push(times[i - 1] + (2 * d) / (velocity(r) + velocity(r - 1 / resolution)))
}
const rampTime = times[approach * resolution]
const rampSeconds = 6.9
const changeSeconds = times[samples] - rampTime
function point(t: number) {
  if (t >= times[samples]) {
    const extra = (t - times[samples]) * cruise
    return { r: reach + extra, d: lengths[samples] + extra }
  }
  let l = 0,
    h = samples
  while (l + 1 < h) {
    const i = (l + h) >> 1
    if (times[i] > t) h = i
    else l = i
  }
  const f = (t - times[l]) / (times[h] - times[l])
  return { r: (l + f) / resolution, d: lengths[l] + (lengths[h] - lengths[l]) * f }
}

// A cinematic time ramp shortens the wait for the next physical exit.
// Its derivative is 1 at each end. The speedometer shows simulation speed.
function clock(elapsed: number, duration: number, total: number) {
  const u = clamp(elapsed / duration)
  return u * duration + (total - duration) * (u - Math.sin(2 * Math.PI * u) / (2 * Math.PI))
}

// На подходе выбираем выигрыш времени в основном на прямой. Скорость
// прокрутки плавно растёт и падает за 0,5 с, на пике не превышает 4,7×.
// integral — интеграл smoothstep, разность двух таких функций даёт
// добавку к времени с единичной скоростью по краям подхода.
function approachClock(elapsed: number, duration: number, total: number) {
  const rise = 0.5
  const extra = total - duration
  const span = Math.max(rise, extra / 3.7)
  const integral = (t: number) => {
    const u = clamp(t / rise)
    return rise * u ** 3 * (1 - 0.5 * u) + Math.max(0, t - rise)
  }
  return elapsed + (extra * (integral(elapsed) - integral(elapsed - span))) / span
}

export function journey(start = 47) {
  let anchor: number,
    elapsed: number,
    coast: number,
    lead: number,
    duration: number,
    previous: number
  const road = {
    approach: 0,
    indicator: null as Indicator | null,
    station: null as number | null,
    elapsed: 0,
    mode: 'drive' as RoadMode,
    s: start,
    x: -laneWidth,
    speed: cruise,
    yaw: 0,
    turn: 0,
    travel: 0,
    progress: 0,
    remaining: 0,
  }
  function begin() {
    const entering = road.mode === 'drive'
    if (entering) {
      anchor = nextStop(road.s)
      const straight = anchor - reach - road.s
      const nominal = (anchor - approach - road.s) / cruise
      lead = Math.min(nominal, 1.82 + nominal * 0.2)
      coast = changeSeconds + straight / cruise
      previous = lengths[samples] + straight
    } else {
      lead = previous = 0
    }
    duration = rampSeconds + (entering ? lead : changeSeconds)
    road.approach = lead
    road.elapsed = 0
    elapsed = road.progress = 0
    road.remaining = duration
    road.indicator = entering ? 'right' : 'left'
    road.mode = entering ? 'enter' : 'leave'
    return duration
  }
  function step(dt: number, wheelbase = 3.14) {
    let distance = 0
    if (road.mode === 'drive') {
      distance = dt * cruise
      road.s += distance
    } else if (road.mode === 'enter' || road.mode === 'leave') {
      const next = elapsed + dt
      road.elapsed = elapsed = Math.min(next, duration)
      const entering = road.mode === 'enter'
      const remaining = duration - elapsed
      let t
      if (entering && elapsed < lead) t = rampTime + coast - approachClock(elapsed, lead, coast)
      // После перестроения point продолжает прямую на остаток кадра.
      else if (!entering && elapsed >= rampSeconds) t = times[samples] + (next - duration)
      else t = clock(entering ? remaining : elapsed, rampSeconds, rampTime)
      const { r, d } = point(t)
      const { x, angle, curvature } = branch(r)
      if (entering && elapsed >= 0.9) road.station = anchor
      road.s = anchor + (entering ? -r : r)
      road.x = x
      road.yaw = (entering ? -1 : 1) * angle
      road.turn = -Math.atan(wheelbase * curvature)
      road.speed = velocity(r)
      road.progress = elapsed / duration
      road.remaining = remaining
      distance = Math.abs(d - previous)
      previous = d
      if (elapsed === duration) {
        if (!entering) road.station = null
        road.indicator = null
        road.mode = entering ? 'park' : 'drive'
      }
    }
    road.travel += distance
    return distance
  }
  return { road, begin, step }
}
