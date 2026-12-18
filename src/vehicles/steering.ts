import { BufferGeometry, Group, Mesh, Vector3 } from 'three'
import type { Column } from './types.ts'

// Разделяем только индексы. У КамАЗа ступица глубже обода,
// за ней остаются неподвижная колонка и подрулевой переключатель.
export function steeringWheel(scene: Group, column: Column) {
  const cabin = scene.getObjectByName(column.parent)!
  const wheel = new Group()
  wheel.name = 'SteeringWheel'
  wheel.position.fromArray(column.center)
  const axis = new Vector3(...column.axis).normalize()
  wheel.userData.gripTilt = -Math.atan2(axis.y, axis.z)
  const p = new Vector3()
  for (const mesh of cabin.children) {
    if (!(mesh instanceof Mesh)) continue
    const geometry: BufferGeometry = mesh.geometry
    const indices = geometry.index!
    const onWheel = (i: number) => {
      p.fromBufferAttribute(geometry.attributes.position, i).sub(wheel.position)
      const r2 = p.lengthSq()
      const hub = column.hub
      const depth = hub && r2 < hub.radius ** 2 ? hub.depth : column.depth
      return Math.abs(p.dot(axis)) < depth && r2 < column.radius ** 2
    }
    const moving: number[] = [],
      fixed: number[] = []
    for (let i = 0; i < indices.count; i += 3) {
      const a = indices.getX(i),
        b = indices.getX(i + 1),
        c = indices.getX(i + 2)
      const part = onWheel(a) && onWheel(b) && onWheel(c) ? moving : fixed
      part.push(a, b, c)
    }
    if (!moving.length) continue
    // Общие атрибуты и материалы. Каждый треугольник попадает в один набор.
    const part = new BufferGeometry()
    for (const [name, attr] of Object.entries(geometry.attributes)) part.setAttribute(name, attr)
    part.setIndex(moving)
    geometry.setIndex(fixed)
    const piece = new Mesh(part, mesh.material)
    piece.castShadow = mesh.castShadow
    piece.receiveShadow = mesh.receiveShadow
    piece.position.copy(wheel.position).negate()
    wheel.add(piece)
  }
  cabin.add(wheel)
  return (angle: number) => wheel.quaternion.setFromAxisAngle(axis, 15 * angle)
}
