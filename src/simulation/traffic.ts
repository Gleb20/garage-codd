import { journey, type RoadMode } from './journey.ts'
import type { VehicleId } from '../vehicles/registry.ts'
import type { Vehicle, EquipmentState } from '../vehicles/types.ts'
import type { Views } from '../camera/views.ts'

export type Mode = RoadMode | 'loading' | 'closing' | 'swap'
export type Request = { id: VehicleId; park: boolean; name: string; reset?: boolean }
interface Camera {
  readonly reducedMotion: boolean
  readonly inRoom?: boolean
  exchange(active: boolean): void
  focus(name: string, instant?: boolean, seconds?: number): void
  vehicle(length: number, height: number, views?: Views): void
}
type Garage = Partial<Record<VehicleId, Vehicle>>
type Exchange = {
  id: VehicleId
  next: Vehicle
  time: number
  incoming: number
  outgoing: number
  focused: boolean
}
const stagingDistance = 31
// Первые 0,52 с водитель занимает место, затем машины проходят 31 м.
const leadIn = 0.52
const exchangeSeconds = 2.08
const arrival = leadIn + exchangeSeconds
const fadeSeconds = 0.48
function fade(seconds: number) {
  const x = Math.min(1, Math.max(0, seconds / fadeSeconds))
  return x * x * (3 - 2 * x)
}
const folded: EquipmentState = {}

// Requests express intent. A ramp and an exchange always finish before another begins.
export function traffic(
  cars: Garage,
  initial: VehicleId,
  camera: Camera,
  notify: (mode: Mode, id: VehicleId) => void,
) {
  const { road, step, begin } = journey()
  let current = initial
  let phase: Mode | undefined
  let focused: Request | undefined
  let waiting: Request | undefined
  let swap: Exchange | undefined
  let chasing = false
  let boarding = 0

  function status(mode: Mode) {
    if (mode === phase) return
    phase = mode
    notify(mode, current)
  }

  // Пока отсек закрыт, показываем сам механизм. Крупный план зависит
  // от положения клипа, поэтому смена запроса не оставляет таймеров.
  function inspect(car: Vehicle, req: Request, duration?: number) {
    // Между зонами одного салона идём по проходу. Открывающуюся
    // вторую дверь показываем снаружи только при новом входе.
    const within = camera.inRoom && car.views[req.name]?.door !== undefined
    const interim = within ? undefined : car.interimView?.(req.name)
    if (focused !== req || !interim) camera.focus(interim ?? req.name, false, duration)
    waiting = interim ? req : undefined
    focused = req
  }

  function followRamp(req: Request) {
    status(road.mode)
    if (!chasing && road.mode === 'enter' && road.elapsed >= 1) {
      camera.focus('merge', false, Math.min(2.15, road.approach - 0.65))
      chasing = true
    }
    if (!chasing && road.mode === 'leave' && road.remaining < 2.35) {
      camera.focus('return', false, 2.34)
      chasing = true
    }
    if (road.mode === 'enter' && road.remaining < 1.66 && focused !== req && req.park) {
      inspect(cars[current]!, req, 1.56)
    }
  }

  function exchange(dt: number, delta: number, req: Request, car: Vehicle, parked: boolean) {
    if (!swap) {
      const next = cars[req.id]
      if (!next || car.closed?.() === false) {
        // При складывании подвижная деталь уходит из крупного плана.
        // Используем тот же ракурс механизма, что и при открытии.
        const view = camera.inRoom ? 'home' : focused && car.interimView?.(focused.name)
        if (view) {
          camera.focus(view, false, 0.78)
          focused = undefined
        }
        status(next ? 'closing' : 'loading')
        return
      }
      swap = { id: req.id, next, time: 0, incoming: stagingDistance, outgoing: 0, focused: false }
      camera.exchange(true)
      camera.vehicle(Math.max(car.length, next.length), Math.max(car.height, next.height))
      if (!camera.reducedMotion) camera.focus(parked ? 'exchange' : 'overtake', false, 1.32)
      next.root.position.z = stagingDistance
      next.root.visible = true
      focused = undefined
    }
    status('swap')
    const { next } = swap
    const remaining = arrival - swap.time
    swap.time = camera.reducedMotion ? arrival : Math.min(arrival, swap.time + dt)
    const u = 1 - Math.min(1, (arrival - swap.time) / exchangeSeconds)
    next.showCrew?.(parked ? fade((1 - u) * exchangeSeconds) : 1)
    const outgoing = stagingDistance * u * u,
      incoming = stagingDistance * (1 - u) ** 2
    car.root.position.z = -outgoing
    next.root.position.z = incoming
    next.roll(delta + (camera.reducedMotion ? 0 : swap.incoming - incoming))
    car.roll(delta + (camera.reducedMotion ? 0 : outgoing - swap.outgoing))
    swap.incoming = incoming
    swap.outgoing = outgoing
    // Шаг камеры ещё впереди. Завершаем на том же кадре, что и торможение.
    if (u >= 0.55 && !swap.focused) {
      swap.focused = true
      camera.vehicle(next.length, next.height, next.views)
      camera.focus(parked ? 'home' : 'drive', camera.reducedMotion, remaining)
    }
    if (u === 1) {
      car.root.visible = false
      car.root.position.z = 0
      camera.exchange(false)
      boarding = 0
      current = swap.id
      swap = undefined
      focused = req
      status(road.mode)
    }
  }

  function frame(dt: number, req: Request, active: EquipmentState) {
    const car = cars[current]!
    const delta = step(dt, car.wheelbase)
    const parked = road.mode === 'park'
    const changing = current !== req.id || !!swap
    const enabled = parked && !changing && req.park
    const animating = car.step?.(dt, enabled ? active : folded) ?? false
    if (!parked) {
      boarding = 0
      car.showCrew?.(road.mode === 'enter' ? fade(road.remaining) : 1)
    } else {
      // Время до выезда обратимо, если во время посадки снова выбрали осмотр.
      const leaving = changing ? !!cars[req.id] : !req.park
      const ready = leaving && car.closed?.() !== false
      boarding = Math.max(0, Math.min(fadeSeconds, boarding + (ready ? dt : -dt)))
      car.showCrew?.(fade(boarding))
    }
    if (road.mode === 'enter' || road.mode === 'leave') followRamp(req)
    else if (changing) exchange(dt, delta, req, car, parked)
    else if (parked !== req.park) {
      if (car.closed?.() === false) {
        status('closing')
        if (camera.inRoom) camera.focus('home', false, 0.78)
        else if (focused !== req) camera.focus('rear')
        focused = req
      } else if (parked && car.showCrew && boarding < fadeSeconds) {
        status('leave')
      } else {
        begin(current === 'bus')
        chasing = false
        status(road.mode)
        camera.focus(parked ? 'depart' : 'approach', false, parked ? 2.36 : 0.88)
        focused = undefined
      }
    } else {
      status(road.mode)
      if (focused !== req || waiting === req) {
        if (req.reset && focused !== req) car.resetSpin?.()
        if (focused || parked) inspect(car, req)
        else focused = req
      }
    }
    // Обе лампы мигают по времени манёвра, включая прямые и контрруление.
    car.indicate?.(Math.floor(road.elapsed / 0.36) % 2 === 0 ? road.indicator : null)
    car.root.rotation.y = road.yaw
    car.steer?.(road.turn, road.speed, dt)
    if (!swap && car === cars[current] && delta > 0) car.roll(delta)
    return animating || phase !== 'park' || boarding > 0
  }
  return {
    road,
    frame,
    get current() {
      return current
    },
    get inspectable() {
      return phase === 'park' && boarding === 0
    },
    get mode() {
      return phase
    },
  }
}
