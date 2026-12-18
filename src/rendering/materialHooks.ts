import type { Material } from 'three'

type Hooks = Pick<Material, 'onBeforeCompile' | 'customProgramCacheKey'>

// Each application owns its undo list. Releasing one car leaves its neighbour intact.
export function materialHooks() {
  const live = new Set<() => void>()
  function apply(decorate: (capture: (material: Material) => boolean) => void) {
    const previous = new Map<Material, Hooks>()
    function capture(material: Material) {
      if (previous.has(material)) return false
      const { onBeforeCompile, customProgramCacheKey } = material
      previous.set(material, { onBeforeCompile, customProgramCacheKey })
      return true
    }
    function restore() {
      live.delete(restore)
      for (const [material, hooks] of previous) {
        Object.assign(material, hooks)
        material.needsUpdate = true
      }
      previous.clear()
    }
    live.add(restore)
    try {
      decorate(capture)
      return restore
    } catch (error) {
      restore()
      throw error
    }
  }
  return {
    apply,
    restore() {
      for (const restore of [...live].reverse()) restore()
    },
    get size() {
      return live.size
    },
  }
}
