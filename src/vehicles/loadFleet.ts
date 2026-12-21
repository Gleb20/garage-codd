import { LoadingManager, type Mesh, type Object3D, type SkinnedMesh, type Texture } from 'three'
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

interface LoadOptions {
  bytes?: ArrayBuffer
  loadWake?: () => Promise<Texture>
  mark?: (phase: string) => void
  current?: () => boolean
}

export async function loadFleet(definition: VehicleDefinition, options: LoadOptions = {}) {
  const { loadWake, current } = options
  if (definition.route !== 'water' || !loadWake)
    return { ...(await loadModel(definition, options)), wakeMap: undefined }

  // У прямого входа свой загрузчик карт в startup. Здесь только выбор из каталога.
  let failed = false
  const glb = loadModel(definition, {
    ...options,
    current: () => !failed && (!current || current()),
  })
  const wake = Promise.resolve().then(loadWake)
  try {
    const [rig, wakeMap] = await Promise.all([glb, wake])
    return { ...rig, wakeMap }
  } catch (error) {
    // Повтор доступен сразу. Даже если сосед ещё в пути, его результат принадлежит этой попытке.
    failed = true
    void Promise.allSettled([glb, wake]).then(([model, map]) => {
      if (model.status === 'fulfilled') disposeModel(model.value.group)
      if (map.status === 'fulfilled') map.value.dispose()
    })
    throw error
  }
}

async function loadModel(definition: VehicleDefinition, { bytes, mark, current }: LoadOptions) {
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
    if (current && !current()) throw new DOMException('Выбор отменён', 'AbortError')
  }
  mark?.('parse-start')
  const model = await loader.parseAsync(bytes, '')
  mark?.('parse-end')
  try {
    if (failed) throw Error('Не удалось декодировать текстуру модели ' + definition.id)
    return bindModel(definition, model)
  } catch (error) {
    disposeModel(model.scene)
    throw error
  }
}
