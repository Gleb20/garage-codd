import { atlasBytes } from '../world/masks.ts'
import url from '../../assets/environment/road-shadows.bin?url'

// Ошибка загрузки или распаковки переводит расчёт в route().
export async function readAtlas(download: (url: string) => Promise<ArrayBuffer>) {
  if (!globalThis.DecompressionStream || new URLSearchParams(location.search).has('rebake')) return
  try {
    const source = new Response(await download(url))
    const stream = source.body!.pipeThrough(new DecompressionStream('gzip'))
    const bytes = new Uint8Array(await new Response(stream).arrayBuffer())
    if (bytes.length !== atlasBytes) throw Error('Invalid road masks')
    return bytes
  } catch (e) {
    console.warn('Generating road shadows in the browser', e)
  }
}
