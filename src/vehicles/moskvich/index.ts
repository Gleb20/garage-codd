import { fourWheels, rollingRig } from '../wheels.ts'
import { exterior } from '../../camera/views.ts'
import type { VehicleDefinition } from '../types.ts'
export const moskvich = {
  id: 'moskvich',
  title: 'Москвич 3е',
  shortName: 'Москвич',
  model: 'fleet/moskvich.glb',
  route: 'road',
  dimensions: { length: 4.41, width: 2.02479, height: 1.781381 },
  chassis: { wheelbase: 2.62861, pivots: fourWheels, steering: ['WheelSpin_FL', 'WheelSpin_FR'] },
  createRig: rollingRig,
  points: {},
  seats: {},
  views: exterior,
  actions: [],
  clips: [],
} as const satisfies VehicleDefinition
