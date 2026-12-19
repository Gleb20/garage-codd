import type { Object3D, Vector3 } from 'three'
import type { Selection, VehicleDefinition } from './types.ts'

export function selectEquipment(model: VehicleDefinition, id: string, previous: Selection) {
  const { active, name } = previous
  if (id === model.detail?.action && active[model.detail.parent])
    return model.select?.(id, previous)

  const point = model.points[id]
  if (!point) return
  if (!point.action) {
    if (name === point.view) return { name: 'home', active }
    return {
      name: point.view,
      active: point.access ? { ...active, [point.access]: true } : active,
    }
  }
  return (
    model.select?.(id, previous) ?? {
      name: point.view,
      active: { ...active, [id]: !active[id] },
    }
  )
}

// На общей сетке кузова выбираем только участок детали в системе её узла.
export function pointAtHit(model: VehicleDefinition, object: Object3D, hit: Vector3) {
  for (const [id, point] of Object.entries(model.points)) {
    if (!point.bounds) continue
    const [min, max] = point.bounds
    for (let node: Object3D | null = object; node; node = node.parent) {
      if (node.name !== point.node) continue
      const local = node.worldToLocal(hit.clone())
      if (min.every((lo, i) => lo <= local.getComponent(i) && local.getComponent(i) <= max[i]))
        return id
    }
  }
  return model.actionFor?.(object, hit)
}
