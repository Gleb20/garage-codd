import { MathUtils } from 'three'
import { berth, bridge } from '../world/river.ts'

// Местные X,Z плиты 5. Нос исходника вдоль +Z, ноль курса — восток.
// Ось вращения на ватерлинии. Масштаб оценочный, сечение проверено на поставке.
export const patrol = { scale: 5, waterline: 0.55, stern: 5.03, beam: 2.28 }
const cruise = 5.5,
  slow = 3.2
export { cruise as riverSpeed }
const split = 3,
  merge = 81
const east = 2.6,
  west = -2.6
const tau = 2 * Math.PI

type Point = { x: number; z: number; heading: number; curvature: number }
type Leg = { length: number; at: (s: number) => Point }

// Поперечный переход пятой степени. В стыках нулевые уклон и кривизна.
// Обратная таблица длины нужна только для непараллельных участков.
function lane(x: number, z: number, end: number, to = z, course = 0): Leg {
  const dx = end - x,
    dz = to - z
  const steps = dz ? 256 : 1
  const arc = new Float64Array(steps + 1)
  const blend = (u: number) => u ** 3 * (10 + u * (6 * u - 15))
  for (let i = 1; i <= steps; i++)
    arc[i] = arc[i - 1] + Math.hypot(dx / steps, dz * (blend(i / steps) - blend((i - 1) / steps)))
  return {
    length: arc[steps],
    at(s) {
      let a = 0,
        b = steps
      while (b - a > 1) {
        const m = (a + b) >> 1
        if (arc[m] <= s) a = m
        else b = m
      }
      const u = (a + (s - arc[a]) / (arc[b] - arc[a])) / steps
      const slope = 30 * dz * (u * (1 - u)) ** 2
      return {
        x: x + dx * u,
        z: z + dz * blend(u),
        heading: course + Math.atan(slope / dx),
        curvature: (dx * 60 * dz * u * (1 - u) * (1 - 2 * u)) / Math.hypot(dx, slope) ** 3,
      }
    },
  }
}

// Полуоборот с линейным набором и снятием кривизны. Длину выбираем
// по ширине плёса, интегрируем единичную касательную с шагом около 4 см.
function bend(x: number, z: number, to: number): Leg {
  const steps = 1024,
    ramp = 0.12,
    dir = Math.sign(z - to)
  const initial = dir === 1 ? 0 : -Math.PI
  function angle(t: number) {
    const u = Math.min(t, 1 - t)
    const f = (u < ramp ? (u * u) / (2 * ramp) : u - ramp / 2) / (1 - ramp)
    return initial - Math.PI * (t < 0.5 ? f : 1 - f)
  }
  const xs = new Float64Array(steps + 1),
    zs = new Float64Array(steps + 1)
  for (let i = 1; i <= steps; i++) {
    const h = angle((i - 0.5) / steps)
    xs[i] = xs[i - 1] + Math.cos(h)
    zs[i] = zs[i - 1] + Math.sin(h)
  }
  const scale = (to - z) / zs[steps],
    length = scale * steps
  return {
    length,
    at(s) {
      const t = MathUtils.clamp(s / length, 0, 1)
      const i = Math.min(steps - 1, Math.floor(t * steps))
      const pos = (a: Float64Array) => scale * MathUtils.lerp(a[i], a[i + 1], t * steps - i)
      return {
        x: x + pos(xs),
        z: z + pos(zs),
        heading: angle(t),
        curvature: (-Math.PI * Math.min(1, t / ramp, (1 - t) / ramp)) / ((1 - ramp) * length),
      }
    },
  }
}

function line(...legs: Leg[]): Leg {
  const length = legs.reduce((s, l) => s + l.length, 0)
  return {
    length,
    at(s) {
      for (const leg of legs) {
        if (s <= leg.length) return leg.at(s)
        s -= leg.length
      }
      const end = legs.at(-1)!
      return end.at(end.length)
    },
  }
}

// Интеграл плавной смены скорости. Сохраняет время при переходе
// границы участка внутри кадра, включая полный останов.
function run(leg: Leg, from = cruise, to = from) {
  const duration = (2 * leg.length) / (from + to)
  return {
    duration,
    length: leg.length,
    at(time: number) {
      const t = MathUtils.clamp(time / duration, 0, 1)
      const distance = duration * (from * t + (to - from) * t ** 3 * (1 - 0.5 * t))
      const speed = from + (to - from) * t * t * (3 - 2 * t)
      return { ...leg.at(distance), speed, distance }
    },
  }
}
function series(...runs: ReturnType<typeof run>[]) {
  const duration = runs.reduce((a, b) => a + b.duration, 0)
  const length = runs.reduce((a, b) => a + b.length, 0)
  return {
    duration,
    length,
    at(t: number) {
      let offset = 0
      for (const part of runs) {
        if (t <= part.duration) {
          const p = part.at(t)
          p.distance += offset
          return p
        }
        t -= part.duration
        offset += part.length
      }
      return { ...runs.at(-1)!.at(Infinity), distance: length }
    },
  }
}

const mooring = line(lane(split, east, 34, berth.z), lane(34, berth.z, berth.x))
function paths() {
  const approach = run(mooring, cruise, 0)
  const leave = run(line(lane(berth.x, berth.z, 63), lane(63, berth.z, merge, 7.4)), 0, cruise)
  const bypass = run(line(lane(split, east, 50), lane(50, east, merge, 7.4)))
  const channel = series(
    run(lane(merge, 7.4, 99), cruise, slow),
    run(bend(99, 7.4, -12), slow),
    run(lane(99, -12, 74, -9, -Math.PI), slow, cruise),
    run(line(lane(74, -9, 34, west, -Math.PI), lane(34, west, -48, west, -Math.PI))),
    run(lane(-48, west, -87, -9.6, -Math.PI), cruise, slow),
    run(bend(-87, -9.6, 11.6), slow),
    run(lane(-87, 11.6, -47, east, -tau), slow, cruise),
    run(lane(-47, east, split, east, -tau)),
  )
  return { channel, bypass, approach, leave }
}
let routes: ReturnType<typeof paths> | undefined
export function patrolPaths() {
  return (routes ??= paths())
}

type Sample = ReturnType<ReturnType<typeof run>['at']>
export function afloat(p: Sample, time: number, period = 0) {
  const { x, z, heading: h, curvature: k, speed } = p
  const gain =
    (0.15 + 0.85 * MathUtils.smoothstep(speed, 0, cruise)) *
    (1 - 0.62 * MathUtils.smoothstep(z, 7.8, 8.48))
  const wave = (rate: number) =>
    Math.sin(time * (period ? (Math.round((rate * period) / tau) * tau) / period : rate))
  const roll = 0.026 * gain * wave(2.4) + 0.038 * speed * speed * k
  const pitch = 0.013 * gain * wave(1.7)
  const y = bridge.waterY + 0.055 * gain * wave(2.1)
  const stern = {
    x: x - patrol.stern * Math.cos(h),
    z: z - patrol.stern * Math.sin(h),
    heading: h,
    speed: speed * Math.hypot(1, patrol.stern * k),
  }
  return { ...p, y, s: bridge.s - z, roll, pitch, stern }
}

type Phase = 'channel' | 'bypass' | 'approach' | 'park' | 'leave'
// Команда задаёт цель. После входа в карман завершаем причаливание
// даже при отмене. Новая остановка на отходе относится к следующему кругу.
export function patrolJourney(parked = false) {
  const tracks = patrolPaths()
  let phase: Phase = parked ? 'park' : 'channel'
  let elapsed = 0,
    clock = 0,
    distance = 0,
    lap = 0
  let target = parked
  function read() {
    const p = phase === 'park' ? tracks.leave.at(0) : tracks[phase].at(elapsed)
    p.heading -= tau * lap
    p.distance += distance
    return { ...afloat(p, clock), phase, target, clock }
  }
  function request(stop: boolean) {
    target = stop
    if (!stop && phase === 'park') phase = 'leave'
  }
  function step(dt: number) {
    clock += dt
    while (phase !== 'park') {
      const part = tracks[phase]
      if (elapsed + dt < part.duration - 1e-10) {
        elapsed += dt
        break
      }
      dt = Math.max(0, dt - (part.duration - elapsed))
      elapsed = 0
      distance += part.length
      if (phase === 'channel') {
        lap++
        phase = target ? 'approach' : 'bypass'
      } else if (phase === 'approach') {
        phase = target ? 'park' : 'leave'
      } else phase = 'channel'
    }
    return read()
  }
  function untilDock() {
    if (!target) return Infinity
    if (phase === 'park') return 0
    if (phase === 'approach') return tracks.approach.duration - elapsed
    const toChannel = phase === 'channel' ? 0 : tracks[phase].duration
    return toChannel + tracks.channel.duration + tracks.approach.duration - elapsed
  }
  // Вызывать только в закрытом кадре. Последние секунды передаём
  // с шагом 0,1 с для восстановления истории, без доступа к рендереру.
  function skipToApproach(
    remaining: number,
    history: number,
    sample: (p: ReturnType<typeof read>) => void,
  ) {
    const skip = untilDock() - remaining
    if (
      !Number.isFinite(skip) ||
      skip <= 0 ||
      remaining < 0 ||
      !Number.isFinite(history) ||
      history < 0
    )
      return read()
    const warm = Math.min(skip, history)
    if (skip > warm) sample(step(skip - warm))
    const count = Math.ceil(warm * 10)
    for (let i = 1; i <= count; i++) sample(step(i === count ? warm - (i - 1) / 10 : 0.1))
    return read()
  }
  return { request, read, step, untilDock, skipToApproach }
}

// Прямая игрового маршрута. Диагностический облёт пирса выше сохраняет
// свои два разворота и шкалу перемотки. Кранцы идут вдоль резины уже без рыскания.
const approach = series(
  run(lane(17, east, 35, berth.z), cruise, 3.8),
  run(lane(35, berth.z, berth.x), 3.8, 0),
)
const departure = series(
  run(lane(berth.x, berth.z, 63), 0, cruise),
  run(lane(63, berth.z, 94, east)),
)

export function straightPatrol(parked: boolean, startX: number) {
  let phase: Exclude<Phase, 'bypass'> = parked ? 'park' : 'channel'
  let elapsed = 0,
    clock = 0,
    distance = 0,
    origin = startX,
    offset = 0
  let target = parked
  function read() {
    const p =
      phase === 'channel'
        ? {
            x: origin + elapsed * cruise,
            z: east,
            heading: 0,
            curvature: 0,
            distance: elapsed * cruise,
            speed: cruise,
          }
        : phase === 'approach'
          ? approach.at(elapsed)
          : departure.at(elapsed)
    p.distance += distance
    return { ...afloat(p, clock), phase, target, clock, offset }
  }
  function request(stop: boolean) {
    target = stop
    if (!stop && phase === 'park') phase = 'leave'
  }
  function step(dt: number) {
    clock += dt
    while (phase === 'approach' || phase === 'leave') {
      const part = phase === 'approach' ? approach : departure
      if (elapsed + dt < part.duration) break
      dt -= part.duration - elapsed
      elapsed = 0
      distance += part.length
      if (phase === 'approach') phase = target ? 'park' : 'leave'
      else {
        phase = 'channel'
        origin = part.at(part.duration).x
      }
    }
    if (phase !== 'park') elapsed += dt
    return read()
  }
  // Меняем только местный ноль плиты. По оси x + offset вся лента
  // продолжает движение вместе с кормой, история точек не пересобирается.
  function stage(dock: boolean) {
    const p = read()
    // После показа носа до входа под настил остаётся 3,85 с.
    origin = dock ? approach.at(0).x : bridge.minX - 3.85 * cruise
    offset += p.x - origin
    distance = p.distance
    elapsed = 0
    phase = dock ? 'approach' : 'channel'
    return read()
  }
  function untilDock() {
    if (!target) return Infinity
    if (phase === 'park') return 0
    return approach.duration - (phase === 'approach' ? elapsed : 0)
  }
  return { request, read, step, stage, untilDock }
}
