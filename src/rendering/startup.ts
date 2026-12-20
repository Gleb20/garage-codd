import { Texture } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js'
import { asset } from '../shared/assets.ts'
import { disposeModel, prepareFleet } from '../vehicles/loadFleet.ts'
import type { VehicleDefinition } from '../vehicles/types.ts'
import { readAtlas } from './atlas.ts'
import { progress, readBytes, type Report } from './progress.ts'
import ripples from '../../assets/environment/ripples.webp'
import reflection from '../../assets/environment/reflection.webp'
import wake from '../../assets/environment/wake.webp'

declare const __START_SIZES__: Record<string, number>
const sky = 'route/sky.hdr'
const asphalt = ['diff', 'nor_gl', 'arm'].map((m) => 'route/asphalt_' + m + '.jpg')

async function texture(bytes: ArrayBuffer) {
  const image = new Image()
  const url = URL.createObjectURL(new Blob([bytes]))
  try {
    image.src = url
    await image.decode()
    const map = new Texture(image)
    map.needsUpdate = true
    return map
  } finally {
    URL.revokeObjectURL(url)
  }
}

type Car = Awaited<ReturnType<typeof prepareFleet>>
type Start = (
  car: Car,
  hdr: Texture,
  maps: Texture[],
  atlas: Uint8Array | undefined,
  waterMaps: Texture[],
  stages: ReturnType<typeof progress>,
) => () => void

// Один владелец ресурсов до передачи машине и маршруту. Кеш R3F не удерживает GLB.
export function startup(
  definition: VehicleDefinition,
  withWake: boolean,
  start: Start,
  report: Report,
  fail: (error: unknown) => void,
) {
  const water = {
    'ripples.webp': ripples,
    'reflection.webp': reflection,
    ...(withWake ? { 'wake.webp': wake } : {}),
  }
  const files = [definition.model, sky, ...asphalt, ...Object.keys(water)]
  const sizes = Object.fromEntries(files.map((name) => [name, __START_SIZES__[name]]))
  sizes.shadows = __START_SIZES__['road-shadows.bin']
  const stages = progress(sizes, report)
  const controller = new AbortController()
  const { signal } = controller
  let first: Car | undefined, teardown: (() => void) | undefined
  const textures = new Set<Texture>()
  function stop() {
    controller.abort()
    teardown?.()
    teardown = undefined
    if (first) disposeModel(first.group)
    first = undefined
    for (const map of textures) map.dispose()
    textures.clear()
  }
  async function download(key: string, url = asset(key)) {
    const response = await fetch(url, { signal })
    return readBytes(response, (fraction) => {
      if (!signal.aborted) stages.transfer(key, fraction)
    })
  }
  async function map(key: string, url?: string) {
    const bytes = await download(key, url)
    const result = key === sky ? new HDRLoader().createDataTexture(bytes) : await texture(bytes)
    if (signal.aborted) result.dispose()
    else {
      textures.add(result)
      stages.decoded(key)
    }
    return result
  }
  async function model() {
    const gltf = await new GLTFLoader().parseAsync(await download(definition.model), '')
    const car = await prepareFleet(definition, gltf)
    if (signal.aborted) disposeModel(car.group)
    else {
      first = car
      stages.decoded(definition.model)
    }
  }
  async function shadows() {
    const data = await readAtlas((url) => download('shadows', url))
    if (data && !signal.aborted) stages.decoded('shadows')
    return data
  }
  Promise.all([
    model(),
    map(sky),
    Promise.all(asphalt.map((name) => map(name))),
    shadows(),
    Promise.all(Object.entries(water).map(([name, url]) => map(name, url))),
  ])
    .then(([, hdr, maps, atlas, waterMaps]) => {
      if (signal.aborted || !first) return
      if (!atlas) stages.fallback()
      const car = first
      first = undefined
      teardown = start(car, hdr, maps, atlas, waterMaps, stages)
      for (const item of waterMaps) textures.delete(item)
    })
    .catch((error) => {
      if (signal.aborted) return
      stop()
      fail(error)
    })
  return stop
}
