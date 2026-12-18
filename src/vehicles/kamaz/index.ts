import { exterior } from '../../camera/views.ts'
import type { VehicleDefinition } from '../types.ts'
export const kamaz = {
  id: 'kamaz',
  title: 'КамАЗ 43502',
  shortName: 'КамАЗ',
  model: 'fleet/kamaz.glb',
  views: exterior,
  actions: [],
  clips: [],
} as const satisfies VehicleDefinition
