import { exterior } from '../../camera/views.ts'
import type { VehicleDefinition } from '../types.ts'
export const moskvich = {
  id: 'moskvich',
  title: 'Москвич 3е',
  shortName: 'Москвич',
  model: 'fleet/moskvich.glb',
  views: exterior,
  actions: [],
  clips: [],
} as const satisfies VehicleDefinition
