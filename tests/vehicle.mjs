import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { bindModel } from '../src/vehicles/loadFleet.ts'
import { Group } from 'three'

// Use the actual meshes, without requiring browser texture decoders.
export async function geometry(vehicle, { materials = false } = {}) {
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
  const doc = await io.read('public/' + vehicle.model)
  const root = doc.getRoot()
  if (!materials) for (const material of root.listMaterials()) material.dispose()
  for (const map of root.listTextures()) map.dispose()
  const bytes = await io.writeBinary(doc)
  const model = await new GLTFLoader().parseAsync(
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
    '',
  )
  const car = bindModel(vehicle, model)
  return [vehicle.id, { ...car, root: new Group().add(car.group) }]
}
