import { flightPlan, flyover } from '../camera/transfer.ts'
import { relativeZ } from '../world/ring.ts'
import { cycleSpeed, cycleJourney } from './cycle.ts'
import { cruise, journey } from './journey.ts'
import type { Vehicle } from '../vehicles/types.ts'
import type { Camera } from './traffic.ts'

import type { voyage } from './voyage.ts'
export type Motion =
  ReturnType<typeof voyage> | ReturnType<typeof journey> | ReturnType<typeof cycleJourney>

export function transfer(
  motion: Motion,
  car: Vehicle,
  next: Vehicle,
  toCycle: boolean,
  camera: Camera,
) {
  const parked = motion.road.mode === 'park'
  const plan = flightPlan(motion.road, toCycle)
  const start = plan.lead + plan.span
  const end = start + 1.08
  const instant = camera.reducedMotion
  const duration = instant ? 0 : end
  const destination = toCycle
    ? cycleJourney(parked ? 0 : -14 - cycleSpeed * duration, parked)
    : journey(plan.stop + (parked ? 0 : 28 - cruise * duration), parked)
  const highway = toCycle ? motion.road : destination.road
  const bike = toCycle ? destination.road : motion.road
  const length = toCycle ? car.length : next.length
  const view = parked ? 'home' : 'drive'
  if (!instant) camera.focus('lift', false, 1.28)
  next.showCrew?.(parked ? 0 : 1)
  next.support?.(parked ? 0 : 1)
  let heading = bike.yaw
  let time = 0,
    landing = false

  function step(dt: number) {
    const instant = camera.reducedMotion
    time = instant ? end : Math.min(end, time + dt)
    const road = destination.road
    const delta = destination.step(instant ? 0 : dt, next.wheelbase)
    next.root.rotation.y = road.yaw
    next.steer?.(road.turn, road.speed, dt)
    next.roll(delta)
    const fraction = Math.max(0, Math.min(1, (time - plan.lead) / plan.span))
    // На обратном пролёте велопатруль может пересечь направление ±π.
    // Сохраняем выбранную дугу до завершения подъёма.
    const deltaYaw = bike.yaw - heading
    heading += Math.atan2(Math.sin(deltaYaw), Math.cos(deltaYaw))
    const path = flyover(
      6 * (toCycle ? fraction : 1 - fraction),
      plan,
      highway,
      bike,
      length,
      heading,
    )
    const origin = time >= start ? road : time < plan.lead ? motion.road : path.origin
    function position(vehicle: Vehicle, state: Motion['road']) {
      const dz = relativeZ(origin.s, state.s)
      vehicle.root.position.set(state.x - origin.x, 0, dz)
      vehicle.root.visible = Math.abs(dz) < 355
    }
    position(car, motion.road)
    position(next, road)

    if (time >= start) {
      if (!landing || instant) {
        landing = true
        camera.flyover?.()
        camera.vehicle(next.length, next.height, next.views, toCycle, road.yaw)
        if (!instant) camera.focus('lift', true)
        camera.focus(view, instant, end - start)
      }
    } else if (time >= plan.lead) camera.flyover?.(path.frame)
    return { origin, complete: time === end }
  }
  return {
    destination,
    step,
    get landing() {
      return landing
    },
  }
}
