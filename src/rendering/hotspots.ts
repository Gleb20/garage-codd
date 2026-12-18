import { Box3, Raycaster, Vector3, type Mesh, type Object3D, type PerspectiveCamera } from 'three'
import type { EquipmentPoint } from '../vehicles/types.ts'

export const hitSize = 44

// Координаты хранятся относительно подвижного узла, не центра автомобиля.
export function bindHotspots(group: Object3D, points: Readonly<Record<string, EquipmentPoint>>) {
  const anchors = Object.entries(points).map(([id, point]) => {
    const node = group.getObjectByName(point.node)
    if (!node) throw Error('Нет узла для точки ' + id + ': ' + point.node)
    return {
      id,
      node,
      local: new Vector3(...point.position),
      world: new Vector3(),
      x: 0,
      y: 0,
      distance: 0,
    }
  })
  const ray = new Raycaster()
  const direction = new Vector3()
  const ndc = new Vector3()
  const meshes: Mesh[] = []
  const shown = new Set<Object3D>()
  const bounds = new WeakMap<Mesh, Box3>()
  const hit = new Vector3()
  const visible: typeof anchors = []

  return (camera: PerspectiveCamera, width: number, height: number) => {
    group.updateWorldMatrix(true, true)
    camera.updateMatrixWorld()
    meshes.length = 0
    shown.clear()
    group.traverseVisible((object) => {
      shown.add(object)
      const mesh = object as Mesh
      if (!mesh.isMesh || mesh.userData.trim) return
      if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox()
      if (!bounds.has(mesh)) bounds.set(mesh, new Box3())
      bounds.get(mesh)!.copy(mesh.geometry.boundingBox!).applyMatrix4(mesh.matrixWorld)
      meshes.push(mesh)
    })
    for (const point of anchors) {
      point.world.copy(point.local).applyMatrix4(point.node.matrixWorld)
      point.distance = camera.position.distanceTo(point.world)
    }
    anchors.sort((a, b) => a.distance - b.distance)
    visible.length = 0
    for (const point of anchors) {
      if (!shown.has(point.node)) continue
      ndc.copy(point.world).project(camera)
      if (ndc.z < -1 || ndc.z > 1) continue
      point.x = Math.round(((1 + ndc.x) * width) / 2)
      point.y = Math.round(((1 - ndc.y) * height) / 2)
      const { x, y } = point
      if (Math.min(x, y, width - x, height - y) < hitSize / 2) continue
      if (visible.some((p) => Math.abs(p.x - x) < hitSize && Math.abs(p.y - y) < hitSize)) continue
      // Отсекаем сетки за концом луча до проверки треугольников.
      // У самой створки учитываем толщину рамки при взгляде с обратной стороны.
      ray.set(camera.position, direction.subVectors(point.world, camera.position).normalize())
      ray.far = point.distance - 0.025
      if (
        meshes.some((mesh) => {
          const box = bounds.get(mesh)!
          if (
            !box.containsPoint(camera.position) &&
            (!ray.ray.intersectBox(box, hit) ||
              hit.distanceToSquared(camera.position) > ray.far ** 2)
          )
            return false
          const first = ray.intersectObject(mesh, false)[0]
          if (!first) return false
          if (point.distance - first.distance < 0.085)
            for (let n: Object3D | null = mesh; n; n = n.parent) if (n === point.node) return false
          return true
        })
      )
        continue
      visible.push(point)
    }
    return visible
  }
}
