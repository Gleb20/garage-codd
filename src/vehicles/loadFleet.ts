import { LoadingManager, type Mesh, type Object3D, type SkinnedMesh } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { asset } from '../shared/assets.ts'
import type { Model, VehicleDefinition } from './types.ts'

export function disposeModel(group: Object3D) {
  const images = new Set<ImageBitmap>()
  const resources = new Set<{ dispose(): void }>()
  group.traverse((object) => {
    const mesh = object as Mesh
    if (!mesh.isMesh) return
    resources.add(mesh.geometry)
    if ((mesh as SkinnedMesh).isSkinnedMesh) resources.add((mesh as SkinnedMesh).skeleton)
    for (const mat of [mesh.material].flat()) {
      resources.add(mat)
      for (const field of Object.values(mat))
        if (field?.isTexture) {
          resources.add(field)
          if (typeof field.image?.close === 'function') images.add(field.image)
        }
    }
  })
  for (const resource of resources) resource.dispose()
  for (const image of images) image.close()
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

export async function loadFleet(
  definition: VehicleDefinition,
  loadWake?: () => Promise<import('three').Texture>,
  bytes?: ArrayBuffer,
  mark?: (phase: string) => void,
) {
  // GLTFLoader при отказе встроенной карты может вернуть сцену без неё.
  // Отдельный менеджер изолирует параллельные загрузки разных машин.
  const manager = new LoadingManager()
  let failed = false
  manager.onError = (url) => {
    failed = true
    // При успешном декодировании этот URL освобождает сам GLTFLoader.
    if (url.startsWith('blob:')) URL.revokeObjectURL(url)
  }
  const loader = new GLTFLoader(manager)
  if (!bytes) {
    mark?.('fetch-start')
    const result = await fetch(asset(definition.model))
    if (!result.ok) throw Error('HTTP ' + result.status)
    bytes = await result.arrayBuffer()
    mark?.('fetch-end')
  }
  mark?.('parse-start')
  const model = await loader.parseAsync(bytes, '')
  mark?.('parse-end')
  try {
    if (failed) throw Error('Не удалось декодировать текстуру модели ' + definition.id)
    const rig = bindModel(definition, model)
    const wakeMap = definition.route === 'water' && loadWake ? await loadWake() : undefined
    return { ...rig, wakeMap }
  } catch (error) {
    disposeModel(model.scene)
    throw error
  }
}
