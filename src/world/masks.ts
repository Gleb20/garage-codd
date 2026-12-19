import { sectors, block } from './ring.ts'
import { DataTexture, RedFormat, LinearMipmapLinearFilter, LinearFilter } from 'three'

// One R8 bridge footprint, then two verge variants (through lane / exit) per section.
const sectionPixels = 1080 * 1080 + 2 * 648 * 1296
export const parkBounds = { left: 70, width: 144, scale: 8 } as const
const parkWidth = parkBounds.width * parkBounds.scale
const parkHeight = block * parkBounds.scale
export const atlasBytes = sectionPixels * sectors.length + parkWidth * parkHeight

export function mask(data: Uint8Array, width: number, height: number) {
  const texture = new DataTexture(data, width, height, RedFormat)
  texture.generateMipmaps = true
  texture.minFilter = LinearMipmapLinearFilter
  texture.magFilter = LinearFilter
  texture.needsUpdate = true
  return texture
}

export function unpack(bytes: Uint8Array) {
  if (bytes.length !== atlasBytes) throw new Error('Invalid road shadow atlas')
  let offset = 0
  function read(width: number, height: number) {
    const start = offset
    offset += width * height
    return mask(bytes.subarray(start, offset), width, height)
  }
  return sectors.map(({ station }) => ({
    bridge: read(1080, 1080),
    sides: [read(648, 1296), read(648, 1296)],
    park: station ? read(parkWidth, parkHeight) : undefined,
  }))
}
