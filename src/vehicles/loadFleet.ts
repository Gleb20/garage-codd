import { isWheelPivot } from './wheels.ts'
import { Box3, Vector3, type Mesh, type MeshStandardMaterial, type Object3D } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { asset } from '../shared/assets.ts'
import type { VehicleDefinition } from './types.ts'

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

// Wheel pivots and radii are authored in metres by the fleet converter.
export async function loadFleet(definition: VehicleDefinition) {
  const { scene: group } = await new GLTFLoader().loadAsync(asset(definition.model))
  const wheels: Object3D[] = []
  group.traverse((node) => {
    if (isWheelPivot(node)) wheels.push(node)
    const mesh = node as Mesh
    if (!mesh.isMesh) return
    const m = mesh.material as MeshStandardMaterial
    mesh.castShadow = mesh.receiveShadow = !m.transparent
    if (m.transparent) m.depthWrite = false
    for (const map of [m.map, m.normalMap, m.aoMap]) if (map) map.anisotropy = 4
  })
  if (wheels.length !== 4 || wheels.some((w) => !(w.userData.radius > 0))) {
    disposeModel(group)
    throw Error('Missing wheel pivots in ' + definition.id)
  }
  const size = new Box3().setFromObject(group, true).getSize(new Vector3())
  return {
    group,
    length: size.z,
    width: size.x,
    height: size.y,
    views: definition.views,
    roll(distance: number) {
      for (const wheel of wheels) wheel.rotation.x -= distance / wheel.userData.radius
    },
  }
}
