import { fourWheels, rollingRig } from '../wheels.ts'
import { exterior } from '../../camera/views.ts'
import type { VehicleDefinition } from '../types.ts'
export const kamaz = {
  id: 'kamaz',
  title: 'КамАЗ 43502',
  shortName: 'КамАЗ',
  model: 'fleet/kamaz.glb',
  route: 'road',
  dimensions: { length: 6.981865, width: 2.754371, height: 3.292641 },
  chassis: { wheelbase: 3.52584, pivots: fourWheels, steering: ['WheelSpin_FL', 'WheelSpin_FR'] },
  indicators: {
    front: {
      left: [-1.058, 1.008, -3.302],
      right: [0.978, 1.008, -3.302],
      width: 0.137,
      height: 0.081,
      outward: 0.071,
      tilt: 0,
    },
    rear: {
      left: [-1.045, 0.668, 3.499],
      right: [0.995, 0.668, 3.499],
      width: 0.138,
      height: 0.085,
      outward: 0,
      tilt: 0,
    },
  },
  createRig: rollingRig,
  points: {},
  seats: {},
  views: exterior,
  actions: [],
  clips: [],
} as const satisfies VehicleDefinition
