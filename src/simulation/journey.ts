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
  return pose(x, slope, curve)
}

function pose(x: number, slope: number, curve: number) {
  const cos = 1 / Math.hypot(1, slope)
  return { x, cos, sin: cos * slope, angle: Math.atan(slope), curvature: curve * cos ** 3 }
}

// Первые 28 м входа машина проходит по кривой Эрмита пятой степени.
// При u = 0 смещение и обе производные нулевые. При u = 1 берём их с
// основной дуги, переводя наклон и кривизну в производные x по u.
const entrySpan = 28
const join = branch(approach - entrySpan)
const dx = (entrySpan * join.sin) / join.cos
const ddx = (entrySpan ** 2 * join.curvature) / join.cos ** 3
const a = 10 * join.x - 4 * dx + ddx / 2
const b = -15 * join.x + 7 * dx - ddx
const c = 6 * join.x - 3 * dx + ddx / 2

export function entry(r: number) {
  if (r >= approach || r <= approach - entrySpan) return branch(r)
  const u = (approach - r) / entrySpan
  return pose(
    u ** 3 * (a + u * (b + u * c)),
    (u ** 2 * (3 * a + u * (4 * b + u * 5 * c))) / entrySpan,
    (u * (6 * a + u * (12 * b + u * 20 * c))) / entrySpan ** 2,
  )
}

const resolution = 64,
  samples = reach * resolution
const velocity = (r: number) =>
  cruise *
  Math.min(1, Math.sqrt(Math.max(0, r / 22))) *
  (0.49 + 0.14 * smooth(clamp((r - 24) / 19)) + 0.37 * smooth(clamp((r - 61) / 32)))
// У заезда и выезда своя длина дуги. По одной таблице для направления
// находим и позицию по времени, и пройденный колёсами путь.
function track(path: typeof branch) {
  const lengths = new Float64Array(samples + 1)
  const times = new Float64Array(samples + 1)
  let previous = path(0).x
  for (let i = 1; i <= samples; i++) {
    const r = i / resolution
    const x = path(r).x
    const d = Math.hypot(1 / resolution, x - previous)
    previous = x
    lengths[i] = lengths[i - 1] + d
    times[i] = times[i - 1] + (2 * d) / (velocity(r) + velocity(r - 1 / resolution))
  }
  const rampTime = times[approach * resolution]
  return { path, lengths, times, rampTime, changeSeconds: times[samples] - rampTime }
}

// Для длинного кузова усредняем положение по двум сечениям
// относительно центра машины. Плавно сводим поправку к нулю
// до начала перестроения. Производные заданы по направлению −r.
export function coachPath(r: number) {
  if (r >= approach) return branch(r)
  const span = 31
  const u = clamp((approach - r) / span)
  const k = smooth(u)
  const dk = (30 * u * u * (1 - u) ** 2) / span
  const ddk = (60 * u * (1 - u) * (1 - 2 * u)) / span ** 2
  const sections = [entry(r), entry(r - 4.3), entry(Math.min(approach, r + 4.3))]
  const [a, b, c] = sections.map(({ x, sin, cos, curvature }) => ({
    x,
    d: sin / cos,
    dd: curvature / cos ** 3,
  }))
  const x = (b.x + c.x) / 2 - a.x
  const d = (b.d + c.d) / 2 - a.d
  const dd = (b.dd + c.dd) / 2 - a.dd
  return pose(a.x + k * x, a.d + k * d + dk * x, a.dd + k * dd + 2 * dk * d + ddk * x)
}

const inbound = track(entry)
const outbound = track(branch)
const coach = track(coachPath)
const rampSeconds = 6.9

function point(t: number, { times, lengths }: ReturnType<typeof track>) {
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

export function roadState(start: number, parked: boolean) {
  return {
    approach: 0,
    indicator: null as Indicator | null,
    station: parked ? start : null,
    elapsed: 0,
    mode: (parked ? 'park' : 'drive') as RoadMode,
    s: start,
    x: parked ? lane : -laneWidth,
    speed: parked ? 0 : cruise,
    yaw: 0,
    turn: 0,
    travel: 0,
    progress: 0,
    remaining: 0,
  }
}

export function journey(start = 47, parked = false) {
  let anchor = start,
    elapsed: number,
    coast: number,
    lead: number,
    duration: number,
    previous: number
  const road = roadState(start, parked)
  let route = inbound
  function begin(longBody = false) {
    const entering = road.mode === 'drive'
    route = longBody ? coach : entering ? inbound : outbound
    if (entering) {
      anchor = nextStop(road.s)
      const straight = anchor - reach - road.s
      const nominal = (anchor - approach - road.s) / cruise
      lead = Math.min(nominal, 1.82 + nominal * 0.2)
      coast = route.changeSeconds + straight / cruise
      previous = route.lengths[samples] + straight
    } else {
      lead = previous = 0
    }
    duration = rampSeconds + (entering ? lead : route.changeSeconds)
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
      const { rampTime, times } = route
      let t
      if (entering && elapsed < lead) t = rampTime + coast - approachClock(elapsed, lead, coast)
      // После перестроения point продолжает прямую на остаток кадра.
      else if (!entering && elapsed >= rampSeconds) t = times[samples] + (next - duration)
      else t = clock(entering ? remaining : elapsed, rampSeconds, rampTime)
      const { r, d } = point(t, route)
      const { x, angle, curvature } = route.path(r)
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
