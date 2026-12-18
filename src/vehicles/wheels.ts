import type { Object3D } from 'three'

// GLTFLoader can name a child mesh WheelSpin_FLParts. Only the pivot is rotatable.
export function isWheelPivot(node: Pick<Object3D, 'name'>): boolean {
  return /^WheelSpin_[FR][LR]$/.test(node.name)
}
