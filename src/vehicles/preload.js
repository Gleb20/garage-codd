import { fleet, primary } from './registry.ts'
import { loadFleet, disposeModel } from './loadFleet.ts'

// Yield the first paint to Poer. Load one additional GLB per idle window.
export function preload({ vehicles, parent, road, prepare, shadow, loaded }) {
  let cancelled = false,
    animation,
    idle
  const queue = fleet.filter((v) => v !== primary)
  const owned = []
  async function next() {
    const definition = queue.shift()
    if (cancelled || !definition) return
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
        console.error(error)
        loaded(definition.id, false)
      }
    }
    if (!cancelled && queue.length) schedule()
  }
  function schedule() {
    if (window.requestIdleCallback) idle = requestIdleCallback(next, { timeout: 850 })
    else idle = setTimeout(next, 180)
  }
  animation = requestAnimationFrame(schedule)
  return () => {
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
}
