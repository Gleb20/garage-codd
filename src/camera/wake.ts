import { MathUtils } from 'three'
import { bridge } from '../world/river.ts'
import { type createWake, wakeLifetime } from '../world/wake.ts'
import { riverPose } from './river.ts'

type Wake = ReturnType<typeof createWake>
export const wakeDuration = 16
export const wakeStill = 7

// Диагностический манёвр кормы. Линейное торможение с 7 до 10 с.
// История восстанавливается по той же сетке 10 Гц при любом порядке seek.
export function wakeDemo(wake: Wake) {
  const stern = { x: 0, z: 0, heading: 0, speed: 0 }
  function locate(t: number) {
    const braking = MathUtils.clamp(t - 7, 0, 3)
    const x = -18 + 8 * (Math.min(t, 10) - (braking * braking) / 6)
    const k = MathUtils.smoothstep(x, 7, 30)
    const curve = (x - 10) * 0.123
    const z = k * 3.4 * Math.sin(curve)
    const rate = (x - 7) / 23
    const dk = rate > 0 && rate < 1 ? (6 * rate * (1 - rate)) / 23 : 0
    const slope = 3.4 * (dk * Math.sin(curve) + k * 0.123 * Math.cos(curve))
    stern.x = x
    stern.z = z
    stern.heading = Math.atan(slope)
    stern.speed = (8 - (8 * braking) / 3) * Math.hypot(1, slope)
  }
  // Накопленная длина в начале окна нужна, чтобы при удалении старой
  // точки рисунок пены на остальных участках не прыгал назад.
  const path = Array.from({ length: wakeDuration * 10 + 1 }, (_, i) => {
    locate(i / 10)
    return { ...stern, distance: 0 }
  })
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1],
      b = path[i]
    b.distance = a.distance + Math.hypot(b.x - a.x, b.z - a.z)
  }
  let previous = -1
  function view(time: number, aspect: number, pose = riverPose()) {
    if (time !== previous) {
      wake.reset()
      for (let i = Math.max(0, Math.ceil((time - wakeLifetime) * 10)); i < time * 10; i++) {
        const p = path[i]
        wake.sample(p.x, p.z, p.heading, p.speed, i / 10, p.distance)
      }
      locate(time)
      wake.sample(stern.x, stern.z, stern.heading, stern.speed, time)
      wake.draw()
      previous = time
    }
    const portrait = MathUtils.smoothstep(1.45 - aspect, 0, 1.08)
    const x = stern.x - 17
    const raised = MathUtils.smoothstep(x, bridge.maxX + 1, bridge.maxX + 17)
    pose.road.x = x
    pose.road.s = bridge.s
    pose.eye.set(0, bridge.waterY + 4.4 + raised * 7, 0)
    pose.aim.set(10, bridge.waterY, stern.z * 0.46)
    pose.fov = 52 + portrait * 36
    return pose
  }
  return { view, stern }
}
