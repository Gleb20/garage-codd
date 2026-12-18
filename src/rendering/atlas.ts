import { atlasBytes } from '../world/masks.ts'
import url from '../../assets/environment/road-shadows.bin?url'

// Fetch in parallel with the truck. A procedural fallback is available offline and for editing.
export async function readAtlas(): Promise<Uint8Array | undefined> {
  if (!globalThis.DecompressionStream || new URLSearchParams(location.search).has('rebake')) return
  try {
    const response = await fetch(url)
    if (!response.ok || !response.body) throw Error('Missing road masks')
    const stream = response.body.pipeThrough(new DecompressionStream('gzip'))
    const bytes = new Uint8Array(await new Response(stream).arrayBuffer())
    if (bytes.length !== atlasBytes) throw Error('Invalid road masks')
    return bytes
  } catch (e) {
    console.warn('Generating road shadows in the browser', e)
  }
}
