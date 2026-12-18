export type RoadMode = 'drive' | 'enter' | 'leave' | 'park'
// s increases in the driving direction (-Z). The bridges lie at 216n and
// the centres of the service areas midway between them. r is distance along
// the Z axis from a stop. The same curve is used for both road and steering.
export const block = 216,
  lane = 46,
  cruise = 80 / 3.6,
  approach = 96
const clamp = (x: number) => Math.min(1, Math.max(0, x))
const smooth = (x: number) => x * x * x * (10 + x * (6 * x - 15))

export function branch(r: number) {
  const u = clamp((approach - r) / 28),
    v = clamp((78 - r) / 54)
  const x = 4.2 * smooth(u) + (lane - 4.2) * smooth(v)
  const slope =
    (4.2 / 28) * 30 * u * u * (1 - u) ** 2 + ((lane - 4.2) / 54) * 30 * v * v * (1 - v) ** 2
  const curve =
    (4.2 / (28 * 28)) * 60 * u * (1 - u) * (1 - 2 * u) +
    ((lane - 4.2) / (54 * 54)) * 60 * v * (1 - v) * (1 - 2 * v)
  const cos = 1 / Math.hypot(1, slope)
  return { x, cos, sin: cos * slope, angle: Math.atan(slope), curvature: curve * cos ** 3 }
}

// Arc length lookup keeps wheel travel and speed independent of the yaw.
// Brake earlier for the bends, then roll to a stop on the straight apron.
const resolution = 64,
  samples = approach * resolution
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
const rampTime = times[samples],
  rampLength = lengths[samples]
function point(t: number) {
  if (t >= rampTime)
    return { r: approach + (t - rampTime) * cruise, d: rampLength + (t - rampTime) * cruise }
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

export function journey(start = 47) {
  let anchor: number,
    elapsed: number,
    coast: number,
    lead: number,
    time: number,
    duration: number,
    previous: number
  const road = {
    approach: 0,
    station: null as number | null,
    elapsed: 0,
    mode: 'drive' as RoadMode,
    s: start,
    x: 0,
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
      const offset = block / 2 - approach
      anchor = Math.ceil((road.s + 53 - offset) / block) * block + block / 2
    }
    coast = entering ? Math.max(0, (anchor - approach - road.s) / cruise) : 0
    lead = Math.min(coast, 1.82 + coast * 0.2)
    time = 6.9
    duration = lead + time
    road.approach = lead
    road.elapsed = 0
    elapsed = road.progress = 0
    road.remaining = duration
    previous = entering ? rampLength + coast * cruise : 0
    road.mode = entering ? 'enter' : 'leave'
    return duration
  }
  function step(dt: number, wheelbase = 3.14) {
    let distance = 0
    if (road.mode === 'drive') {
      distance = dt * cruise
      road.s += distance
    } else if (road.mode === 'enter' || road.mode === 'leave') {
      road.elapsed = elapsed = Math.min(elapsed + dt, duration)
      const entering = road.mode === 'enter'
      const t =
        elapsed < lead
          ? rampTime + coast - clock(elapsed, lead, coast)
          : clock(entering ? duration - elapsed : elapsed, time, rampTime)
      const { r, d } = point(t)
      const { x, angle, curvature } = branch(r)
      if (entering && elapsed >= 0.9) road.station = anchor
      road.s = anchor + (entering ? -r : r)
      road.x = x
      road.yaw = (entering ? -1 : 1) * angle
      road.turn = -Math.atan(wheelbase * curvature)
      road.speed = velocity(r)
      road.progress = elapsed / duration
      road.remaining = duration - elapsed
      distance = Math.abs(d - previous)
      previous = d
      if (!entering && elapsed === duration) road.station = null
      if (elapsed === duration) road.mode = entering ? 'park' : 'drive'
    }
    road.travel += distance
    return distance
  }
  return { road, begin, step }
}
