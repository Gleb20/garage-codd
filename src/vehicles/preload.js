import { fleet, primary } from './registry.ts'
import { loadFleet, disposeModel } from './loadFleet.ts'

// Yield the first paint to Poer. Load one additional GLB per idle window.
export function preload({ vehicles, parent, road, prepare, shadow, loaded }) {
  let cancelled = false,
    animation,
    idle
  const queue = fleet.filter((v) => v !== primary)
  const owned = []
  const failed = new Map()
  async function next() {
    idle = undefined
    const definition = queue.shift()
    if (cancelled || !definition) return
    await load(definition)
    if (!cancelled && queue.length) schedule()
  }

  async function load(definition) {
    try {
      const car = await loadFleet(definition)
      if (cancelled) {
        disposeModel(car.group)
        return
      }
      const v = { ...car, ...prepare(car.group, car.length, car.height, car.width, shadow) }
      road.apply(car.group)
      v.root.visible = false
      parent.add(v.root)
      vehicles[definition.id] = v
      owned.push([definition.id, v])
      loaded(definition.id, true)
    } catch (error) {
      if (!cancelled) {
        failed.set(definition.id, definition)
        console.warn(error)
        loaded(definition.id, false)
      }
    }
  }
  function schedule() {
    if (window.requestIdleCallback) idle = requestIdleCallback(next, { timeout: 850 })
    else idle = setTimeout(next, 180)
  }
  animation = requestAnimationFrame(schedule)
  function retry(id) {
    if (cancelled || !failed.has(id)) return
    const definition = failed.get(id)
    failed.delete(id)
    loaded(id, undefined)
    // A slow background request must never block a manual retry.
    void load(definition)
  }
  function dispose() {
    cancelled = true
    cancelAnimationFrame(animation)
    if (window.requestIdleCallback) cancelIdleCallback(idle)
    else clearTimeout(idle)
    for (const [id, v] of owned) {
      v.root.removeFromParent()
      disposeModel(v.group)
      v.dispose()
      delete vehicles[id]
    }
  }
  return { retry, dispose }
}
