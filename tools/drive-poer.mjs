import { readFileSync } from 'node:fs'
import { details, drivePoer } from '../src/vehicles/poer/maps.ts'

// У исходного GLB один встроенный буфер. Сохраняем узлы, вложенность,
// клипы, атрибуты, материалы и сами байты всех прочих bufferView.
export async function driveFiles() {
  const { default: sharp } = await import('sharp')
  const glb = readFileSync('public/Poer.glb')
  const end = 20 + glb.readUInt32LE(12)
  const doc = JSON.parse(glb.toString('utf8', 20, end))
  const bin = glb.subarray(end + 8)
  if (doc.buffers.length !== 1 || doc.buffers[0].byteLength !== bin.length)
    throw Error('Изменилась структура буфера Poer.glb')
  const files = {}
  const small = new Map()
  for (const [name, { path, preview, size }] of Object.entries(details)) {
    const image = doc.images.find((item) => item.name === name)
    if (image?.mimeType !== 'image/png') throw Error('В Poer.glb нет карты ' + name)
    const { byteOffset, byteLength } = doc.bufferViews[image.bufferView]
    const bytes = (files[path] = bin.subarray(byteOffset, byteOffset + byteLength))
    const input = sharp(bytes)
    const { width, height } = await input.metadata()
    if (width !== size || height !== size) throw Error('Изменился размер карты ' + name)
    small.set(image.bufferView, await input.resize(preview).png().toBuffer())
  }
  const chunks = []
  let length = 0
  for (const [index, view] of doc.bufferViews.entries()) {
    const data =
      small.get(index) ?? bin.subarray(view.byteOffset, view.byteOffset + view.byteLength)
    view.byteOffset = length
    view.byteLength = data.length
    chunks.push(data)
    length += data.length
    const pad = -length & 3
    if (pad) chunks.push(Buffer.alloc(pad))
    length += pad
  }
  doc.buffers[0].byteLength = length
  const json = Buffer.from(
    JSON.stringify(doc, (_, value) => (Object.is(value, -0) ? JSON.rawJSON('-0') : value)),
  )
  const padded = (json.length + 3) & ~3
  const header = Buffer.alloc(28 + padded, 32)
  glb.copy(header, 0, 0, 20)
  header.writeUInt32LE(header.length + length, 8)
  header.writeUInt32LE(padded, 12)
  json.copy(header, 20)
  header.writeUInt32LE(length, 20 + padded)
  header.writeUInt32LE(0x004e4942, 24 + padded)
  files[drivePoer] = Buffer.concat([header, ...chunks])
  return files
}
