import { Matrix4, type Object3D, Quaternion, Vector3 } from 'three'
import type { Seat } from './crew.ts'

// Опоры в нейтральной позе. На ходу координаты берём прямо из механики GLB.
export const bicycleSeat = {
  hat: 'bicycle',
  hip: [0, 1.09, 0.224],
  scale: 1.09,
  lean: -0.44,
  straddle: { hipOffset: 0.12, kneePole: 0.18 },
  leftFoot: [-0.18, 0.345, -0.08],
  rightFoot: [0.18, 0.345, 0.26],
  leftHand: [-0.305, 1.15, -0.358],
  rightHand: [0.305, 1.15, -0.358],
} as const satisfies Seat

// Считаем только путь от опоры до рамы. Наклон велосипеда и сдвиг
// всей сцены одинаковы для скелета и велосипеда, вторично их не применяем.
function contact(frame: Object3D, name: string) {
  const part = frame.getObjectByName(name)
  if (!part) throw Error('Нет опоры велопатруля ' + name)
  const chain: Object3D[] = []
  for (let node: Object3D = part; node !== frame; node = node.parent!) chain.push(node)
  const matrix = new Matrix4(),
    scale = new Vector3()
  const position = new Vector3(),
    rotation = new Quaternion()
  return {
    position,
    rotation,
    read(root: Object3D) {
      matrix.identity()
      for (const node of chain) {
        node.updateMatrix()
        matrix.premultiply(node.matrix)
      }
      matrix.decompose(position, rotation, scale)
      position.sub(root.position).divideScalar(root.scale.x)
    },
  }
}

export function bicycleContacts(frame: Object3D) {
  return ['L', 'R'].map((side) => ({
    grip: contact(frame, 'Grip_' + side),
    pedal: contact(frame, 'Pedal_' + side),
  }))
}
