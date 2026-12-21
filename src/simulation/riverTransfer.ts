import { MathUtils, Vector3 } from 'three'
import { bridgeFlight } from '../camera/bridge.ts'
import { carEntry, deckArrival, parkFlight, parkTime, spanTime } from '../camera/waterFlight.ts'
import { liftView } from '../camera/transfer.ts'
import { boatView, riverEye } from '../camera/boat.ts'
import { bridge } from '../world/river.ts'
import { relativeZ, halfBlock } from '../world/ring.ts'
import { riverSpeed } from './patrol.ts'
import { voyage } from './voyage.ts'
import { cycleSpeed, cycleJourney } from './cycle.ts'
import { cruise, journey } from './journey.ts'
import type { Vehicle } from '../vehicles/types.ts'
import type { Camera } from './traffic.ts'
import type { Motion } from './transfer.ts'

const { lerp, smootherstep: smooth } = MathUtils
export function riverTransfer(
  motion: Motion,
  car: Vehicle,
  next: Vehicle,
  toWater: boolean,
  bike: boolean,
  camera: Camera,
) {
  const parked = motion.road.mode === 'park'
  const view = parked ? 'home' : 'drive'
  const land = toWater ? car : next,
    boat = toWater ? next : car
  const pass = toWater && !bike && !parked ? bridgeFlight(land, motion.road.s) : undefined
  const departing = !toWater && !parked && !camera.reducedMotion && 'bridgeShot' in motion
  const lead = departing ? motion.bridgeShot() : (pass?.lead ?? 1.28)
  const startAngle = bike && toWater ? (camera.azimuth ?? motion.road.yaw + Math.PI) : undefined
  const park = bike && !parked ? parkFlight(toWater, boat, land.length, startAngle) : undefined
  const distance = Math.abs(relativeZ(motion.road.s, bridge.s))
  const span =
    pass?.span ?? (park ? parkTime : departing ? spanTime : bike ? 7.55 : 5.1 + distance / 232)
  const end = lead + span + 1.08
  const duration = camera.reducedMotion ? 0 : end
  // С велодорожки встречаем судно до моста. С МКАД — у выхода из пролёта.
  const startX =
    !duration || parked ? undefined : (pass?.startX ?? bridge.minX - 22 - riverSpeed * duration)
  const roadStart = parked
    ? halfBlock
    : !duration
      ? halfBlock + 12
      : -bridge.span / 2 - cruise * (lead + carEntry)
  const destination = toWater
    ? voyage(next, camera, parked, 0, startX)
    : bike
      ? cycleJourney(parked ? 0 : -14 - cycleSpeed * duration, parked)
      : journey(bridge.s + roadStart, parked)
  const ground = toWater ? motion.road : destination.road,
    water = toWater ? destination.road : motion.road
  // Разворачиваем координату кольца один раз. Иначе при пересечении
  // противоположной плиты меняется знак кратчайшей дуги посреди полёта.
  let outlet: number | undefined
  const center = ground.s - relativeZ(ground.s, bridge.s)
  let turn = 0,
    time = 0,
    landing = false
  if (duration && !departing)
    camera.focus(toWater ? (bike ? 'riverLift' : 'lift') : view, false, lead)
  next.showCrew?.(parked ? 0 : 1)
  next.support?.(parked ? 0 : 1)
  function step(dt: number) {
    const instant = camera.reducedMotion
    time = instant ? end : Math.min(end, time + dt)
    const road = destination.road
    const delta = destination.step(instant ? 0 : dt, next.wheelbase)
    if (!toWater) next.root.rotation.y = road.yaw
    next.steer?.(road.turn, road.speed, dt)
    next.roll(delta)
    const t = MathUtils.clamp((time - lead) / span, 0, 1)
    const u = toWater ? t : 1 - t
    const across = smooth(u, 0.17, 0.57)
    const open = smooth(u, 0.46, 0.66)
    const dive = smooth(u, 0.69, 1)
    // Подъём над своей полосой, пролёт над настилом, спуск за устоем.
    // Выбор ближайшего края фиксируем при отрыве. Судно продолжает движение.
    if (time >= lead && outlet === undefined)
      outlet = water.x < (bridge.minX + bridge.maxX) / 2 ? -64 : 32

    const deck = pass?.step(time, ground, water, boat)
    const flight =
      !instant && time >= lead && time < lead + span
        ? (park?.(t, ground, water) ??
          (departing ? deckArrival(t, ground, water, land.length) : undefined))
        : undefined
    const origin =
      instant || time >= lead + span
        ? road
        : (flight?.origin ??
          deck?.origin ?? {
            x: lerp(lerp(lerp(ground.x, -6, across), outlet ?? 32, open), water.x, dive),
            s: lerp(lerp(ground.s, center, across), center + (water.s - bridge.s), dive),
          })
    for (const [vehicle, state] of [
      [boat, water],
      [land, ground],
    ] as const) {
      const z = relativeZ(origin.s, vehicle === land && deck ? deck.s : state.s)
      if (vehicle === land) vehicle.root.position.set(0, 0, 0)
      vehicle.root.position.x += state.x - origin.x
      vehicle.root.position.z += z
      vehicle.root.visible = Math.abs(z) < 355 && !(departing && vehicle === land && time < lead)
    }
    if (time >= lead + span) {
      if (!landing || instant) {
        landing = true
        camera.flyover?.()
        camera.vehicle(next.length, next.height, next.views, !toWater && bike, road.yaw, toWater)
        if (!instant && !toWater) camera.focus('lift', true)
        camera.focus(view, instant || toWater, 1.08)
      }
    } else if (flight) camera.flyover?.(flight.frame)
    else if (time >= lead && deck) camera.flyover?.(deck.frame)
    else if (time >= lead)
      camera.flyover?.((size) => {
        const a = liftView(size, land.length, bike, startAngle)
        const b = boatView(view, boat.views, size, water.yaw, undefined, water.x)
        const rise = smooth(u, 0, 0.235)
        const lower = smooth(u, 0.59, 0.79)
        const descent = toWater ? smooth(u, 0.66, 0.97) : smooth(u, 0.53, 0.74)
        const aim = a.target
          .clone()
          .lerp(new Vector3(0, 0, 0), rise)
          .lerp(b.target, lower)
        const angle = startAngle ?? a.azimuth + (bike ? ground.yaw : 0)
        const deltaYaw = b.azimuth - angle - turn
        turn += Math.atan2(Math.sin(deltaYaw), Math.cos(deltaYaw))
        const az = angle + turn * smooth(u, 0.18, 0.79)
        const radius = lerp(
          lerp(a.radius * Math.cos(a.elevation), 12, rise),
          b.radius * Math.cos(b.elevation),
          lower,
        )
        const top =
          22 + Math.min(56, Math.abs(center - ground.s) * 0.097) * Math.sin(Math.PI * across)
        const y = lerp(
          lerp(a.target.y + a.radius * Math.sin(a.elevation), top, rise),
          b.target.y + b.radius * Math.sin(b.elevation),
          descent,
        )
        const eye = new Vector3(aim.x + radius * Math.sin(az), y, aim.z + radius * Math.cos(az))
        if (u > 0.57) riverEye(eye, origin.x, center - origin.s)
        return {
          eye,
          aim,
          fov:
            bike && toWater
              ? lerp(a.fov, b.fov, descent)
              : lerp(lerp(a.fov, 54, rise), b.fov, lower),
          shift: lerp(a.offset, b.offset, lower),
        }
      })
    return { origin, complete: time === end }
  }
  return {
    destination,
    step,
    get cutOffset() {
      if (departing) return motion.bridgeOffset
      return pass?.cut === undefined ? undefined : time - pass.cut
    },
    get landing() {
      return landing
    },
  }
}
