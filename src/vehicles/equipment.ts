import type { Selection, VehicleDefinition } from './types.ts'

export function selectEquipment(model: VehicleDefinition, id: string, previous: Selection) {
  const { active, name } = previous
  if (id === model.detail?.action && active[model.detail.parent])
    return model.select?.(id, previous)

  const point = model.points[id]
  if (!point) return
  if (!point.action) return { name: name === point.view ? 'home' : point.view, active }
  return (
    model.select?.(id, previous) ?? {
      name: point.view,
      active: { ...active, [id]: !active[id] },
    }
  )
}
