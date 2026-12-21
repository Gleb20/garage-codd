import { MathUtils, Vector3 } from 'three'
import { bowShot, bridgeCut, bridgeLead, closed, reveal, tracking } from '../camera/mooring.ts'
import { berth, bridge } from '../world/river.ts'
import { roadState } from './journey.ts'
import { patrol, straightPatrol } from './patrol.ts'
import type { Camera } from './traffic.ts'
import type { Vehicle } from '../vehicles/types.ts'

// Источник имеет +Z по курсу, поставка −Z. Ось качки проходит через
// ватерлинию, а локальные координаты деталей и посадки отсчитаны от киля.
export function voyage(car: Vehicle, camera: Camera, parked = false, start = 0, startX = 84) {
  const trip = straightPatrol(parked, startX)
  const road = roadState(0, parked)
  road.station = null
  const offset = new Vector3()
  const wake = car.wake
  let pose = trip.step(start)
  let shot: 'pier' | 'bridge' | undefined
  let time = 0
  let staged = false
  function startShot(kind: 'pier' | 'bridge') {
    shot = kind
    time = 0
    staged = false
    camera.focus('bow', false, tracking)
  }
  function finish() {
    camera.flyover?.()
    if (camera.reducedMotion) camera.focus('drive', true)
    else {
      // Продолжаем с реально показанного ракурса, в том числе при отмене.
      camera.focus(staged ? 'home' : 'drive', false, 2.35)
    }
    shot = undefined
  }
  function target(stop: boolean) {
    if (stop === pose.target) return
    trip.request(stop)
    pose = trip.read()
  }
  function equipment() {
    if (!car.setVoyage) return
    let stow = 1
    if (pose.phase === 'park') stow = 0
    if (pose.phase === 'approach')
      stow = 1 - MathUtils.smoothstep(pose.x, berth.from - 18, berth.from - 8)
    if (pose.phase === 'leave') stow = MathUtils.smoothstep(pose.x, berth.to + 1, berth.to + 10)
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
      if (shot) finish()
      if (pose.target && pose.phase !== 'park') {
        if (pose.phase !== 'approach') trip.stage(true)
        pose = trip.step(trip.untilDock())
      }
    } else {
      if (!shot && pose.target && pose.phase === 'channel') startShot('pier')
      if (shot && dt > 0) {
        if (shot === 'bridge') {
          time += dt
          if (!staged && time >= bridgeCut) {
            pose = trip.stage(false)
            staged = true
          }
          if (time >= bridgeLead) shot = undefined
        } else if (!pose.target && !staged) {
          time -= dt
          if (time <= tracking) finish()
        } else if (time < closed) time = Math.min(closed, time + dt)
        else if (!staged) {
          // По целому закрытому кадру до и после смены нуля.
          pose = trip.stage(true)
          staged = true
        } else {
          time += dt
          if (time >= reveal) finish()
        }
      }
    }
    const { speed, x, s, heading, y, roll, pitch, curvature, phase, distance } = pose
    equipment()
    road.yaw = -Math.PI / 2 - heading
    road.x = x
    road.s = s
    road.speed = speed
    road.travel = distance
    road.turn = -Math.atan(curvature)
    road.remaining = trip.untilDock() + (shot === 'pier' && !staged ? closed - time : 0)
    road.mode =
      phase === 'park'
        ? 'park'
        : pose.target || phase === 'approach' || shot === 'pier'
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
    const level = camera.reducedMotion ? bridge.waterY : y
    car.root.position.y += level
    wake?.underway(pose, level, car.root.rotation)
    if (shot === 'pier' && time >= tracking) camera.flyover?.((size) => bowShot(size, car, time))
    return distance - before
  }
  step(0)
  return {
    road,
    step,
    begin,
    target,
    bridgeShot() {
      startShot('bridge')
      return bridgeLead
    },
    get bridgeOffset() {
      return shot === 'bridge' ? time - bridgeCut : undefined
    },
    get pose() {
      return pose
    },
  }
}
