import { BufferGeometry, Group, Mesh, Vector3 } from 'three'

// В поставке обод, кнопки и спицы объединены с салоном по материалам.
// Центр и наклон колонки в координатах Cabin из tools/poer/cabin.py.
export function steeringWheel(scene: Group) {
  const cabin = scene.getObjectByName('Cabin')!
  const wheel = new Group()
  wheel.name = 'SteeringWheel'
  wheel.position.set(-0.304, 1.218, -0.735)
  const axis = new Vector3(0, 0.359, 1).normalize()
  const p = new Vector3()
  for (const mesh of cabin.children) {
    if (!(mesh instanceof Mesh)) continue
    const geometry: BufferGeometry = mesh.geometry
    const indices = geometry.index!
    const onWheel = (i: number) => {
      p.fromBufferAttribute(geometry.attributes.position, i).sub(wheel.position)
      return Math.abs(p.dot(axis)) < 0.04 && p.lengthSq() < 0.185 ** 2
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
    piece.position.copy(wheel.position).negate()
    wheel.add(piece)
  }
  cabin.add(wheel)
  return (angle: number) => wheel.quaternion.setFromAxisAngle(axis, 15 * angle)
}
