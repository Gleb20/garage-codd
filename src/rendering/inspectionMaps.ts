import type { Group, Mesh, MeshStandardMaterial, Texture, WebGLRenderer } from 'three'
import type { createPerf } from '../app/perf.ts'
import { asset } from '../shared/assets.ts'
import type { InspectionMaps } from '../vehicles/types.ts'

async function decode(blob: Blob) {
  if (typeof createImageBitmap === 'function')
    return createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' })
  const image = new Image()
  image.src = URL.createObjectURL(blob)
  try {
    await image.decode()
    return image
  } finally {
    URL.revokeObjectURL(image.src)
  }
}

type Trace = ReturnType<typeof createPerf>['inspectionMap']
type ImageData = Awaited<ReturnType<typeof decode>>
function close(image: ImageData) {
  if ('close' in image) image.close()
}

// В том числе скрытые части табло. Одна Texture на все грани, подсветку
// и клоны материала. Уменьшенные карты остаются рабочими до декодирования.
export function inspectionMaps(
  group: Group,
  details: InspectionMaps,
  gl: Pick<WebGLRenderer, 'initTexture'>,
  invalidate: () => void,
  trace?: Trace,
) {
  const pending = new Set<Texture>()
  group.traverse((node) => {
    const mesh = node as Mesh
    if (!mesh.isMesh) return
    for (const mat of [mesh.material].flat() as MeshStandardMaterial[])
      for (const map of [mat.map, mat.emissiveMap]) if (map && details[map.name]) pending.add(map)
  })
  let job: AbortController | undefined
  async function load(controller: AbortController) {
    const { signal } = controller
    const timings = trace && new Map<Texture, ReturnType<Trace>>()
    const decoded = new Map<Texture, ImageData>()
    function release() {
      for (const image of decoded.values()) close(image)
      decoded.clear()
    }
    signal.addEventListener('abort', release, { once: true })
    try {
      await Promise.all(
        [...pending].map(async (map) => {
          const { path, size } = details[map.name]
          const timing = trace?.(path, signal)
          try {
            const response = await fetch(asset(path), { signal })
            if (!response.ok) throw Error(path + ' HTTP ' + response.status)
            const blob = await response.blob()
            timing?.fetched()
            const image = await decode(blob)
            if (signal.aborted) return close(image)
            timing?.decoded()
            decoded.set(map, image)
            if (image.width !== size || image.height !== size) throw Error('Размер карты ' + path)
            if (timing) timings?.set(map, timing)
          } catch (error) {
            timing?.failed()
            throw error
          }
        }),
      )
      // По одной передаче в GPU за кадр. Порядок прихода HTTP не влияет на
      // целостность набора при сетевой ошибке и не задерживает сам съезд.
      for (const [map, image] of decoded) {
        const frame = await new Promise<number>(requestAnimationFrame)
        if (signal.aborted) return
        const preview = map.image as ImageData
        // Размер изменился. Уничтожаем прежнее хранилище WebGL перед
        // переинициализацией, сохраняя UV, фильтры, цвет и ссылки материалов.
        map.dispose()
        map.image = image
        map.needsUpdate = true
        const timing = timings?.get(map)
        timing?.uploading()
        try {
          gl.initTexture(map)
        } catch (error) {
          timing?.failed()
          map.dispose()
          map.image = preview
          map.needsUpdate = true
          throw error
        }
        timing?.uploaded(frame)
        close(preview)
        pending.delete(map)
        decoded.delete(map)
        invalidate()
      }
    } catch (error) {
      if (!signal.aborted) {
        controller.abort()
        console.warn('Оставлены дорожные карты Poer', error)
      }
    } finally {
      signal.removeEventListener('abort', release)
      release()
    }
  }

  return function request(show: boolean) {
    if (!show) {
      job?.abort()
      job = undefined
    } else if (!job && pending.size) {
      job = new AbortController()
      return load(job)
    }
  }
}
