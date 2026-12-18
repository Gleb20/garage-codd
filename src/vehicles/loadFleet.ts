import type { Mesh, Object3D } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { asset } from '../shared/assets.ts'
import type { Model, VehicleDefinition } from './types.ts'

export function disposeModel(group: Object3D) {
  const resources = new Set<{ dispose(): void }>()
  group.traverse((object) => {
    const mesh = object as Mesh
    if (!mesh.isMesh) return
    resources.add(mesh.geometry)
    for (const mat of [mesh.material].flat()) {
      resources.add(mat)
      for (const field of Object.values(mat)) if (field?.isTexture) resources.add(field)
    }
  })
  for (const resource of resources) resource.dispose()
}

export function bindModel(definition: VehicleDefinition, model: Model) {
  const names = model.animations.map((clip) => clip.name)
  if (
    new Set(names).size !== names.length ||
    names.length !== definition.clips.length ||
    definition.clips.some((name) => !names.includes(name))
  )
    throw Error('Unexpected clips for ' + definition.id)
  return {
    ...definition.createRig(model, definition.chassis),
    ...definition.dimensions,
    definition,
    wheelbase: definition.chassis.wheelbase,
    group: model.scene,
    animations: model.animations,
    views: definition.views,
  }
}

export async function loadFleet(definition: VehicleDefinition) {
  const model = await new GLTFLoader().loadAsync(asset(definition.model))
  try {
    return bindModel(definition, model)
  } catch (error) {
    disposeModel(model.scene)
    throw error
  }
}
