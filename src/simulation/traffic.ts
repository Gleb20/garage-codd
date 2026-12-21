import { lapCount, mechanism } from './prism.ts'
import { voyage } from './voyage.ts'
import { riverTransfer } from './riverTransfer.ts'
import { journey, revealAt, type RoadMode } from './journey.ts'
import { vehicleById, type VehicleId } from '../vehicles/registry.ts'
import { cycleJourney, standTime } from './cycle.ts'
import { transfer, type Motion } from './transfer.ts'
import type { flyover } from '../camera/transfer.ts'
import type { Vehicle, EquipmentState } from '../vehicles/types.ts'
import type { Views } from '../camera/views.ts'

export type Mode = RoadMode | 'loading' | 'closing' | 'swap'
export type Request = { id: VehicleId; park: boolean; name: string; reset?: boolean }
export interface Camera {
  readonly reducedMotion: boolean
  readonly inRoom?: boolean
  readonly azimuth?: number
  exchange(active: boolean): void
  focus(name: string, instant?: boolean, seconds?: number): void
  vehicle(
    length: number,
    height: number,
    views?: Views,
    cycle?: boolean,
    yaw?: number,
    water?: boolean,
  ): void
  cover?(opacity: number): void
  flyover?(frame?: ReturnType<typeof flyover>['frame']): void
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
  const isCycle = (id: VehicleId) => vehicleById[id]?.route === 'cycle'
  const water = (id: VehicleId) => vehicleById[id]?.route === 'water'
  const prism = mechanism()
  let motion: Motion = water(initial)
    ? voyage(cars[initial]!, camera)
    : isCycle(initial)
      ? cycleJourney()
      : journey()
  let road = motion.road
  // Сохраняем исходную отметку первого круга. Дальше только пробег МКАД,
  // без перестановки обочины и привязки нового маршрута при перелёте.
  let highwayDistance = vehicleById[initial].route === 'road' ? road.s : 0
  let crossing: ReturnType<typeof transfer> | ReturnType<typeof riverTransfer> | undefined
  let origin: { x: number; s: number } | undefined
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
    if (water(current)) return
    if (isCycle(current)) {
      const arrival = 'reframe' in road && road.reframe
      if (
        road.mode === 'enter' &&
        !chasing &&
        (arrival ? road.elapsed >= road.approach : road.remaining < 2.45)
      ) {
        camera.focus('boarding', false, arrival ? 3.2 : 1.64)
        chasing = true
      }
      return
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
      if (water(current) || water(req.id)) {
        crossing = riverTransfer(
          motion,
          car,
          next,
          water(req.id),
          isCycle(current) || isCycle(req.id),
          camera,
        )
      } else if (isCycle(current) !== isCycle(req.id)) {
        crossing = transfer(motion, car, next, isCycle(req.id), camera, current === 'bus')
      } else {
        camera.vehicle(Math.max(car.length, next.length), Math.max(car.height, next.height))
        if (!camera.reducedMotion) camera.focus(parked ? 'exchange' : 'overtake', false, 1.32)
        next.root.position.z = stagingDistance
        next.root.visible = true
      }
      focused = undefined
    }
    status('swap')
    const { next } = swap
    if (crossing) {
      const result = crossing.step(dt)
      origin = result.origin
      if (result.complete) {
        motion = crossing.destination
        crossing = undefined
        origin = undefined
        finish(req, car)
        road = motion.road
      }
      return
    }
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
    if (u === 1) finish(req, car)
  }

  function finish(req: Request, car: Vehicle) {
    car.root.visible = false
    car.root.position.set(0, 0, 0)
    camera.exchange(false)
    boarding = 0
    current = swap!.id
    swap = undefined
    focused = req
    status(motion.road.mode)
  }

  function frame(dt: number, req: Request, active: EquipmentState) {
    const car = cars[current]!
    const cycle = isCycle(current)
    if ('target' in motion && road.mode !== 'park' && !swap) motion.target(req.park)
    const delta = motion.step(dt, car.wheelbase)
    if (!cycle && !water(current) && !crossing && delta > 0) {
      const from = highwayDistance
      highwayDistance += delta
      prism.advanceLaps(lapCount(from, highwayDistance))
    }
    prism.step(dt, camera.reducedMotion)
    const parked = road.mode === 'park'
    const changing = current !== req.id || !!swap
    const enabled = parked && !changing && req.park
    const animating = car.step?.(dt, enabled ? active : folded) ?? false
    if (!parked) {
      boarding = 0
      car.showCrew?.(road.mode === 'enter' ? fade(road.remaining) : 1)
      if (cycle) car.support?.(road.mode === 'enter' ? fade(road.remaining - fadeSeconds) : 1)
    } else {
      // Время до выезда обратимо, если во время посадки снова выбрали осмотр.
      const leaving = changing
        ? !!cars[req.id] && !cycle && !isCycle(req.id) && !water(current) && !water(req.id)
        : !req.park
      const ready = leaving && car.closed?.() !== false
      boarding = Math.max(
        0,
        Math.min(fadeSeconds + (cycle ? standTime : 0), boarding + (ready ? dt : -dt)),
      )
      car.showCrew?.(fade(boarding))
      if (cycle) car.support?.(fade(boarding - fadeSeconds))
    }
    if (!water(current)) car.root.rotation.y = road.yaw
    car.steer?.(road.turn, road.speed, dt)
    // При передаче велосипедисту исходная машина идёт по настоящему съезду.
    // Её двигает тот же motion.step, а камерой до конца управляет обмен.
    // На отходе управление уже открыто, но до переноса моста корма
    // должна выйти на прямую. Иначе в ленте останется боковой излом.
    const clearingPier =
      changing && 'pose' in motion && motion.pose.phase === 'leave' && !camera.reducedMotion
    if (!swap && (road.mode === 'enter' || road.mode === 'leave' || clearingPier)) followRamp(req)
    else if (changing) exchange(dt, delta, req, car, parked)
    else if (parked !== req.park) {
      if (car.closed?.() === false) {
        status('closing')
        if (camera.inRoom) camera.focus('home', false, 0.78)
        else if (focused !== req)
          camera.focus(water(current) ? 'home' : cycle ? 'boarding' : 'rear')
        focused = req
      } else if (
        parked &&
        (car.showCrew || cycle) &&
        boarding < fadeSeconds + (cycle ? standTime : 0)
      ) {
        if (water(current) && focused !== req) {
          camera.focus('home', false, 0.48)
          focused = req
        }
        if (cycle && focused !== req) {
          camera.focus('boarding', false, 0.42)
          focused = req
        }
        status('leave')
      } else {
        motion.begin(current === 'bus')
        chasing = false
        status(road.mode)
        if (water(current)) camera.focus('drive', false, 1.14)
        else if (cycle && 'reframe' in road && road.reframe)
          camera.focus('cycleArrival', false, 1.58)
        else if (cycle) camera.focus('drive', false, 1.25)
        else if (parked) camera.focus('depart', false, 2.36)
        // Одна дуга к виду со стороны съезда из текущего ракурса проезда.
        else camera.focus('merge', false, Math.min(3.41, road.approach - 0.65))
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
    if ((!swap || crossing) && car === cars[current] && delta > 0) car.roll(delta)
    // След затухает и при сокращении движения. После него частоту
    // фоновой качки и осадков на стоянке выбирает Studio.
    return !!car.wake?.mesh.visible || animating || phase !== 'park' || boarding > 0
  }
  return {
    prism,
    // Время относительно фактического переноса окружения. Короткий
    // подъезд без перестановки и мгновенная смена обходятся без опоры.
    get cutOffset() {
      if (camera.reducedMotion) return
      if (crossing) return crossing.cutOffset
      if (road.mode === 'enter' && road.staging) return road.elapsed - revealAt
    },
    get station() {
      return crossing?.destination.road.station ?? road.station
    },
    get boat() {
      return 'pose' in motion ? motion.pose : undefined
    },
    get road() {
      return crossing?.landing ? crossing.destination.road : road
    },
    get origin() {
      return origin
    },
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
