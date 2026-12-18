import { fourWheels, rollingRig } from '../wheels.ts'
import { Siren } from 'lucide-react'
import { cue, exterior } from '../../camera/views.ts'
import type { VehicleDefinition } from '../types.ts'
export const moskvich = {
  id: 'moskvich',
  title: 'Москвич 3е',
  service: 'Служба помощи',
  shortName: 'Москвич',
  model: 'fleet/moskvich.glb',
  download: 'moskvich.glb',
  route: 'road',
  dimensions: { length: 4.41, width: 2.02479, height: 1.781381 },
  chassis: {
    column: {
      parent: 'Body',
      center: [-0.3286, 1.0257, -0.417],
      axis: [0, 0.505, 1],
      radius: 0.19,
      depth: 0.0418,
    },
    wheelbase: 2.62861,
    pivots: fourWheels,
    steering: ['WheelSpin_FL', 'WheelSpin_FR'],
  },
  indicators: {
    front: {
      left: [-0.663, 0.84, -1.969],
      right: [0.663, 0.84, -1.969],
      width: 0.2,
      height: 0.044,
      outward: 0.84,
      tilt: 0.38,
    },
    rear: {
      left: [-0.65, 1.032, 2.012],
      right: [0.65, 1.032, 2.012],
      width: 0.178,
      height: 0.052,
      outward: 0.66,
      tilt: 0.28,
    },
  },
  runningLights: {
    front: {
      left: [-0.561, 0.615, -2.098],
      right: [0.561, 0.615, -2.098],
      width: 0.19,
      height: 0.082,
      outward: 0.52,
      tilt: 0.15,
    },
    rear: {
      left: [-0.486, 1.028, 2.096],
      right: [0.486, 1.028, 2.096],
      width: 0.17,
      height: 0.055,
      outward: 0.33,
      tilt: 0.19,
    },
  },
  createRig: rollingRig,
  points: {
    lightbar: {
      label: 'Сигнальная балка',
      icon: Siren,
      view: 'lightbar',
      node: 'Body',
      position: [-0.32, 1.775, 0.51],
      bounds: [
        [-0.55, 1.66, 0.43],
        [0.55, 1.79, 0.75],
      ],
      description: 'На крыше Москвича установлена бело-зелёная балка с двумя секциями.',
    },
  },
  seats: {
    driver: {
      hat: 'cap',
      hip: [-0.363, 0.728, 0.045],
      scale: 0.953,
      lean: 0.12,
      leftHand: [-0.4956, 1.0257, -0.417],
      rightHand: [-0.1616, 1.0257, -0.417],
      leftFoot: [-0.47, 0.42, -0.695],
      rightFoot: [-0.253, 0.42, -0.689],
    },
  },
  views: {
    ...exterior,
    lightbar: { ...cue([0, 1.7, 0.57], -2.55, 0.28, 2.45, 1.95, 0.7), local: true },
  },
  clips: [],
} as const satisfies VehicleDefinition
