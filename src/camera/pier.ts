import { MathUtils } from 'three'
import { patrolPaths, afloat } from '../simulation/patrol.ts'
import { bridge } from '../world/river.ts'
import { type createWake, wakeLifetime } from '../world/wake.ts'
import { riverPose } from './river.ts'

const tau = 2 * Math.PI
const approachStart = 10
// Та же петля и профиль скоростей, что у patrolJourney. Начинаем
// перед западным устоем, замыкаем кадр на прямом участке.
export function pierDemo(wake: ReturnType<typeof createWake>) {
  const { channel, approach, leave } = patrolPaths()
  const arrive = approachStart + approach.duration
  const duration = Math.ceil(channel.duration + approach.duration + leave.duration + 16)
  const depart = duration - channel.duration + approachStart - leave.duration
  const still = arrive + 1
  const start = channel.at(channel.duration - approachStart).distance
  function locate(t: number) {
    const p =
      t < approachStart
        ? channel.at(channel.duration - approachStart + t)
        : t < arrive
          ? approach.at(t - approachStart)
          : t < depart + leave.duration
            ? leave.at(t - depart)
            : channel.at(t - depart - leave.duration)
    if (t < approachStart) p.heading += tau
    else {
      p.distance += channel.length
      if (t >= arrive) p.distance += approach.length
      if (t >= depart + leave.duration) p.distance += leave.length
    }
    p.distance -= start
    return afloat(p, t, duration)
  }
  // Непрерывная фаза развёртки пены, в том числе через границу повтора.
  // Для seek достаточно пяти секунд истории, до первого кадра берём хвост круга.
  const hz = 10,
    padding = hz * wakeLifetime
  const history = Array.from({ length: duration * hz + padding + 1 }, (_, i) => {
    const t = (i - padding) / hz
    return { ...locate(t < 0 ? t + duration : t).stern, t, distance: 0 }
  })
  for (let i = 1; i < history.length; i++) {
    const a = history[i - 1],
      b = history[i]
    b.distance = a.distance + Math.hypot(a.x - b.x, a.z - b.z)
  }
  // Замкнуть текстуру за целое число периодов без подмены координат кормы.
  const length = history.at(-1)!.distance - history[padding].distance
  const correction = (8 * Math.round(length / 8) - length) / duration
  const boat = locate(0),
    stern = boat.stern
  let previous = -1
  function view(t: number, aspect: number, pose = riverPose()) {
    if (previous !== t) {
      const p = locate(t)
      Object.assign(stern, p.stern)
      Object.assign(boat, p, { stern })
      wake.reset()
      for (let i = Math.ceil(t * hz); i < t * hz + padding; i++) {
        const q = history[i]
        wake.sample(q.x, q.z, q.heading, q.speed, q.t, q.distance + correction * t)
      }
      wake.sample(stern.x, stern.z, stern.heading, stern.speed, t)
      wake.draw()
      previous = t
    }
    const { x, z, heading: h } = boat
    const smooth = MathUtils.smoothstep,
      mix = MathUtils.lerp
    const curve = smooth(Math.max(x - 59, -x - 48), 0, 29)
    const back = mix(15, 8, curve),
      side = mix(4.5, 10.6, curve)
    const height = mix(3.9, 10.4, curve)
    // Переходим от кормового вида к круговому, когда камера уже
    // миновала внешний пояс. На отходе плавно возвращаемся за корму.
    const dock = smooth(t, approachStart + 5, arrive) * (1 - smooth(t, depart, depart + 9))
    const a = Math.PI + 1.01 + tau * MathUtils.smootherstep(t, arrive, depart)
    const eyeX = x + mix(-back * Math.cos(h) + side * Math.sin(h), 15 * Math.cos(a), dock)
    const eyeZ = z + mix(-back * Math.sin(h) - side * Math.cos(h), 12.8 * Math.sin(a), dock)
    const lift = 5.1 + 4.1 * smooth(Math.sin(a), -0.2, 0.95)
    pose.road.x = eyeX
    pose.road.s = bridge.s - eyeZ
    pose.eye.set(0, bridge.waterY + mix(height, lift, dock), 0)
    const lead = -2.7 * (1 - dock)
    pose.aim.set(
      x - eyeX + lead * Math.cos(h),
      bridge.waterY + 1.05,
      z - eyeZ + lead * Math.sin(h) + dock * 1.05,
    )
    pose.fov = Math.max(52, (2 * Math.atan(0.63 / aspect) * 180) / Math.PI)
    return pose
  }
  return { duration, still, view, stern, boat, arrive, depart }
}
