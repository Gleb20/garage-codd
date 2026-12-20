import { MathUtils, Vector3 } from 'three'
import { sternView } from '../camera/mooring.ts'
import { berth, bridge } from '../world/river.ts'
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
  const lead = 0.42,
    close = 1.74,
    open = close + 0.12,
    end = open + 1.38
  let shot = -1
  let joined: { roll: number; pitch: number } | undefined
  function finish() {
    if (shot > lead) {
      camera.flyover?.()
      camera.focus('drive', true)
    }
    shot = -1
    joined = undefined
  }
  let pose = trip.step(start)
  function sample({ stern, clock }: typeof pose) {
    wake?.sample(stern.x, stern.z, stern.heading, stern.speed, clock)
  }
  function target(stop: boolean) {
    if (stop === pose.target) return
    trip.request(stop)
    // Если развилка уже у носа, показываем весь заход без перебивки.
    if (stop && trip.untilDock() > 18 && shot < 0 && !camera.reducedMotion) {
      shot = 0
      camera.focus('drive', false, lead)
    }
    pose = trip.read()
  }
  function equipment() {
    if (!car.setVoyage) return
    // При коротком заходе в момент склейки нос уже может быть у пирса.
    // Отмена до склейки отматывает тот же ход вместе с камерой.
    let stow = 1
    if (pose.phase === 'park') stow = 0
    if (pose.phase === 'approach')
      stow = 1 - MathUtils.smoothstep(pose.x, berth.from - 18, berth.from - 8)
    if (pose.phase === 'leave') stow = MathUtils.smoothstep(pose.x, berth.to + 1, berth.to + 10)
    if (shot >= 0 && !joined) stow *= 1 - MathUtils.smoothstep(shot, lead, close)
    car.setVoyage(pose, camera.reducedMotion ? Number(stow >= 0.5) : stow, camera.reducedMotion)
  }
  function begin() {
    target(road.mode === 'drive')
    road.mode = pose.target ? 'enter' : 'leave'
    equipment()
  }
  function step(dt: number) {
    const before = pose.distance
    pose = trip.step(dt)
    if (camera.reducedMotion) {
      if (shot >= 0) finish()
      if (pose.target && pose.phase !== 'park') pose = trip.skipToApproach(0, wakeLifetime, sample)
    } else if (shot >= 0 && dt > 0) {
      if (!pose.target && !joined) {
        if (shot - dt <= lead) finish()
        else shot -= dt
      } else if (shot < close) {
        // Один целый кадр до смены привязки и один после неё.
        shot = Math.min(close, shot + dt)
      } else if (!joined) {
        const previous = pose
        wake?.reset()
        pose = trip.joinBerth(6, wakeLifetime, sample)
        wake?.draw()
        joined = { roll: previous.roll - pose.roll, pitch: previous.pitch - pose.pitch }
      } else if (shot + dt >= end) finish()
      else shot += dt
    }
    const { speed, x, s, heading, y, roll, pitch, curvature, phase, stern, clock, distance } = pose
    equipment()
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
    // После изменения курса не обрываем крен на дуге. На крупном
    // плане остаётся прежняя ориентация палубы относительно объектива.
    const sway = joined ? 1 - MathUtils.smootherstep(shot, close, close + 0.72) : 0
    car.root.rotation.set(
      camera.reducedMotion ? 0 : pitch + (joined?.pitch ?? 0) * sway,
      road.yaw,
      camera.reducedMotion ? 0 : -roll - (joined?.roll ?? 0) * sway,
      'YXZ',
    )
    offset.set(0, -patrol.waterline, 0).applyQuaternion(car.root.quaternion)
    car.root.position.copy(offset)
    car.root.position.y += camera.reducedMotion ? bridge.waterY : y
    if (shot > lead) {
      const blend =
        MathUtils.smootherstep(shot, lead, close) * (1 - MathUtils.smootherstep(shot, open, end))
      camera.flyover?.((size) => sternView(size, car, road, blend))
      road.mode = 'enter'
    }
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
  }
}
