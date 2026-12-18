import type { Material } from 'three'

// A useLoader cache entry can outlive its canvas. Remove decorators in reverse mount order.
export function materialHooks() {
  type Hooks = Pick<Material, 'onBeforeCompile' | 'customProgramCacheKey'>
  const previous = new Map<Material, Hooks>()
  return {
    capture(material: Material) {
      if (previous.has(material)) return false
      const { onBeforeCompile, customProgramCacheKey } = material
      previous.set(material, { onBeforeCompile, customProgramCacheKey })
      return true
    },
    restore() {
      for (const [material, hooks] of previous) {
        Object.assign(material, hooks)
        material.needsUpdate = true
      }
      previous.clear()
    },
  }
}
