import type { Group } from 'three'
import { steeringWheel as split } from '../steering.ts'

// В координатах Cabin из tools/poer/cabin.py. Внешний радиус вместе с обивкой.
export function steeringWheel(scene: Group) {
  return split(scene, {
    parent: 'Cabin',
    center: [-0.304, 1.218, -0.735],
    axis: [0, 0.359, 1],
    radius: 0.185,
    depth: 0.04,
  })
}
