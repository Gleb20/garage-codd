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
  createRig: rollingRig,
  points: {},
  seats: {},
  views: exterior,
  actions: [],
  clips: [],
} as const satisfies VehicleDefinition
