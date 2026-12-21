import { steeringWheel } from './steering.ts'
import { Group } from 'three'
import type { Mesh, MeshStandardMaterial, Object3D } from 'three'
import type { Chassis, Model } from './types.ts'

// На скользящих ракурсах тонкая печать теряет резкость раньше основы.
// Только базовый цвет ливреи. Для нормалей и ORM оставляем обычную фильтрацию.
const print = new Set([
  'Zelenka.001',
  'Zelenka.png.002',
  'Zelenka_CODD',
  'Transparent_CODD.001',
  'MAN • #51BC33',
  'Эмблемы',
  'Logos_1',
  'Logo_Glass_Front',
  'CFMOTO • Tank vinyl',
  'Gelbert',
  'Водный патруль',
])

export const fourWheels = ['WheelSpin_FL', 'WheelSpin_FR', 'WheelSpin_RL', 'WheelSpin_RR'] as const

// GLTFLoader also creates child meshes such as WheelSpin_FLParts.
export function isWheelPivot(node: Pick<Object3D, 'name'>) {
  return /^WheelSpin_[A-Z0-9]+$/.test(node.name)
}

export function wheelNodes(scene: Object3D, chassis: Chassis) {
  const wheels: Object3D[] = []
  scene.traverse((node) => {
    if (isWheelPivot(node) || chassis.pivots.includes(node.name)) wheels.push(node)
  })
  const names = new Set(wheels.map((wheel) => wheel.name))
  if (
    names.size !== wheels.length ||
    wheels.length !== chassis.pivots.length ||
    new Set(chassis.pivots).size !== names.size ||
    chassis.pivots.some((name) => !names.has(name))
  )
    throw Error('Unexpected wheel pivots')
  return wheels
}

export function rollingRig({ scene }: Model, chassis: Chassis) {
  const wheels = wheelNodes(scene, chassis).map((node) => {
    const radius = chassis.radius ?? node.userData.radius
    if (!Number.isFinite(radius) || radius <= 0) throw Error('Invalid radius for ' + node.name)
    return { node, radius }
  })
  scene.traverse((node) => {
    const mesh = node as Mesh
    if (!mesh.isMesh) return
    const materials = [mesh.material].flat() as MeshStandardMaterial[]
    mesh.castShadow = mesh.receiveShadow = materials.every((m) => !m.transparent)
    for (const m of materials) {
      if (m.transparent) m.depthWrite = false
      for (const map of [m.map, m.normalMap, m.aoMap]) if (map) map.anisotropy = 4
      if (m.map && print.has(m.name)) m.map.anisotropy = 8
    }
  })
  // У простых GLB отдельной поворотной ступицы нет. Оборачиваем только
  // управляемые оси, оставляя радиус и локальное качение вокруг X на колесе.
  const hubs = (chassis.steering ?? []).map((name) => {
    const spin = wheels.find(({ node }) => node.name === name)?.node
    if (!spin?.parent) throw Error('Missing steering pivot ' + name)
    const hub = new Group()
    hub.name = name.replace('WheelSpin_', 'Steering_')
    hub.position.copy(spin.position)
    spin.parent.add(hub)
    spin.position.set(0, 0, 0)
    hub.add(spin)
    return hub
  })
  const turn = chassis.column && steeringWheel(scene, chassis.column)
  return {
    steer(angle: number) {
      turn?.(angle)
      for (const hub of hubs) hub.rotation.y = angle
    },
    roll(distance: number) {
      for (const { node, radius } of wheels) node.rotation.x -= distance / radius
    },
  }
}
