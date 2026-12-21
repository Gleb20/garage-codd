import { disposeModel, loadFleet } from './loadFleet.ts'
import { vehicleById, type VehicleId } from './registry.ts'
import type { Texture } from 'three'
import type { Vehicle } from './types.ts'

type Loaded = Awaited<ReturnType<typeof loadFleet>>
type Mounted = Loaded & Vehicle & { dispose(): void }
interface Options {
  mount: (car: Loaded) => Mounted
  selected: (id: VehicleId, success: boolean) => void
  prepare?: (car: Mounted, current: () => boolean) => Promise<void>
  mark?: (phase: string) => void
  load?: typeof loadFleet
  loadWake?: () => Promise<Texture>
}

// Only the latest intent can stage a vehicle. An in-flight download may be reused
// if the same model is selected again before its response arrives.
export function fleetSession({
  mount,
  selected,
  prepare,
  mark,
  loadWake,
  load = loadFleet,
}: Options) {
  const vehicles: Partial<Record<VehicleId, Mounted>> = {}
  const pending = new Map<VehicleId, Promise<void>>()
  let preparing: { id: VehicleId; car: Mounted } | undefined
  let wanted: VehicleId | undefined
  let staged: VehicleId | undefined
  let disposed = false

  function release(id: VehicleId) {
    const car = vehicles[id]
    if (!car) return
    delete vehicles[id]
    destroy(car)
  }

  function destroy(car: Mounted) {
    mark?.('release-start')
    car.dispose()
    car.wakeMap?.dispose()
    disposeModel(car.group)
    mark?.('release-end')
  }

  function install(id: VehicleId, car: Loaded) {
    vehicles[id] = attach(car)
  }

  function attach(car: Loaded) {
    try {
      return mount(car)
    } catch (error) {
      car.wakeMap?.dispose()
      disposeModel(car.group)
      throw error
    }
  }

  async function fetchModel(id: VehicleId) {
    try {
      const wantedNow = () => !disposed && wanted === id
      const car = await load(vehicleById[id], { loadWake, mark, current: wantedNow })
      if (!wantedNow()) {
        car.wakeMap?.dispose()
        disposeModel(car.group)
        return
      }
      mark?.('mount-start')
      const mounted = attach(car)
      mark?.('mount-end')
      if (prepare) {
        const job = { id, car: mounted }
        preparing = job
        const current = () => preparing === job
        try {
          await prepare(mounted, current)
        } catch (error) {
          if (!current()) return
          preparing = undefined
          destroy(mounted)
          throw error
        }
        if (!current()) return
        preparing = undefined
      }
      vehicles[id] = mounted
      staged = id
    } catch (error) {
      if (!disposed && wanted === id) {
        console.warn(error)
        wanted = undefined
        selected(id, false)
      }
      return
    }
    selected(id, true)
  }

  function cancelPreparation() {
    if (!preparing) return
    const { id, car } = preparing
    preparing = undefined
    pending.delete(id)
    destroy(car)
  }

  function select(id?: VehicleId) {
    if (disposed || staged) return
    if (preparing?.id !== id) cancelPreparation()
    wanted = id
    if (!id) return
    if (pending.has(id)) return pending.get(id)
    if (vehicles[id]) return
    const job = fetchModel(id).finally(() => {
      if (pending.get(id) === job) pending.delete(id)
    })
    pending.set(id, job)
    return job
  }

  function arrived(id: VehicleId) {
    if (staged !== id) return
    staged = wanted = undefined
    for (const other of Object.keys(vehicles) as VehicleId[]) if (other !== id) release(other)
  }

  function dispose() {
    disposed = true
    cancelPreparation()
    pending.clear()
    for (const id of (Object.keys(vehicles) as VehicleId[]).reverse()) release(id)
  }

  return { vehicles, install, select, arrived, dispose }
}
