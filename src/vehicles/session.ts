import { disposeModel, loadFleet } from './loadFleet.ts'
import { vehicleById, type VehicleId } from './registry.ts'
import type { Vehicle } from './types.ts'

type Loaded = Awaited<ReturnType<typeof loadFleet>>
type Mounted = Loaded & Vehicle & { dispose(): void }
interface Options {
  mount: (car: Loaded) => Mounted
  selected: (id: VehicleId, success: boolean) => void
  load?: typeof loadFleet
}

// Only the latest intent can stage a vehicle. An in-flight download may be reused
// if the same model is selected again before its response arrives.
export function fleetSession({ mount, selected, load = loadFleet }: Options) {
  const vehicles: Partial<Record<VehicleId, Mounted>> = {}
  const pending = new Map<VehicleId, Promise<void>>()
  let wanted: VehicleId | undefined
  let staged: VehicleId | undefined
  let disposed = false

  function release(id: VehicleId) {
    const car = vehicles[id]
    if (!car) return
    delete vehicles[id]
    car.dispose()
    car.wakeMap?.dispose()
    disposeModel(car.group)
  }

  function install(id: VehicleId, car: Loaded) {
    try {
      vehicles[id] = mount(car)
    } catch (error) {
      car.wakeMap?.dispose()
      disposeModel(car.group)
      throw error
    }
  }

  async function fetchModel(id: VehicleId) {
    try {
      const car = await load(vehicleById[id])
      if (disposed || wanted !== id) {
        car.wakeMap?.dispose()
        disposeModel(car.group)
        return
      }
      install(id, car)
      staged = id
    } catch (error) {
      if (!disposed && wanted === id) {
        console.warn(error)
        wanted = undefined
        selected(id, false)
      }
      return
    } finally {
      pending.delete(id)
    }
    selected(id, true)
  }

  function select(id?: VehicleId) {
    if (disposed || staged) return
    wanted = id
    if (!id || vehicles[id]) return
    if (!pending.has(id)) pending.set(id, fetchModel(id))
    return pending.get(id)
  }

  function arrived(id: VehicleId) {
    if (staged !== id) return
    staged = wanted = undefined
    for (const other of Object.keys(vehicles) as VehicleId[]) if (other !== id) release(other)
  }

  function dispose() {
    disposed = true
    pending.clear()
    for (const id of (Object.keys(vehicles) as VehicleId[]).reverse()) release(id)
  }

  return { vehicles, install, select, arrived, dispose }
}
