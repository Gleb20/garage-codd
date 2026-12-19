import { MathUtils, Vector3 } from 'three'
import { bridge } from '../world/river.ts'
import { roadState } from './journey.ts'
import { patrol, patrolJourney } from './patrol.ts'
import { wakeLifetime } from '../world/wake.ts'
import type { Camera } from './traffic.ts'
import type { Vehicle } from '../vehicles/types.ts'

// Источник имеет +Z по курсу, поставка −Z. Ось качки проходит через
// ватерлинию, а локальные координаты деталей и посадки отсчитаны от киля.
export function voyage(car: Vehicle, camera: Camera, parked = false, start = 0) {
  const trip = patrolJourney(parked)
  const road = roadState(0, parked)
  road.station = null
  const offset = new Vector3()
  const wake = car.wake
  let cut = -1
  let pose = trip.step(start)
  function sample({ stern, clock }: typeof pose) {
    wake?.sample(stern.x, stern.z, stern.heading, stern.speed, clock)
  }
  function target(stop: boolean) {
    if (stop === pose.target) return
    trip.request(stop)
    if (stop && trip.untilDock() > 6) cut = 0
    if (!stop && cut >= 0 && cut < 0.28) {
      camera.cover?.(0)
      cut = -1
    }
    pose = trip.read()
  }
  function begin() {
    target(road.mode === 'drive')
    road.mode = pose.target ? 'enter' : 'leave'
  }
  function step(dt: number) {
    const before = pose.distance
    pose = trip.step(dt)
    if (cut >= 0) {
      const old = cut
      cut += dt
      if (old < 0.28 && (cut >= 0.28 || camera.reducedMotion)) {
        // Полностью закрываем кадр на один отрисованный шаг, даже при длинном dt.
        cut = 0.28
        pose = trip.skipToApproach(camera.reducedMotion ? 0 : 6, wakeLifetime, sample)
      }
      if (camera.reducedMotion || cut >= 0.56) cut = -1
      camera.cover?.(cut < 0 ? 0 : MathUtils.smoothstep(Math.min(cut, 0.56 - cut), 0, 0.28))
    }
    const { speed, x, s, heading, y, roll, pitch, curvature, phase, stern, clock, distance } = pose
    wake?.update(stern.x, stern.z, stern.heading, stern.speed, clock)
    road.yaw = -Math.PI / 2 - heading
    road.x = x
    road.s = s
    road.speed = speed
    road.travel = distance
    road.turn = -Math.atan(curvature)
    road.remaining = trip.untilDock()
    road.mode =
      phase === 'park'
        ? 'park'
        : pose.target || phase === 'approach'
          ? 'enter'
          : phase === 'leave' && speed < 2
            ? 'leave'
            : 'drive'
    car.root.rotation.set(
      camera.reducedMotion ? 0 : pitch,
      road.yaw,
      camera.reducedMotion ? 0 : -roll,
      'YXZ',
    )
    offset.set(0, -patrol.waterline, 0).applyQuaternion(car.root.quaternion)
    car.root.position.copy(offset)
    car.root.position.y += camera.reducedMotion ? bridge.waterY : y
    return distance - before
  }
  step(0)
  return {
    road,
    step,
    begin,
    target,
    get pose() {
      return pose
    },
    get cutting() {
      return cut >= 0
    },
  }
}
