import { poer } from './poer/index.ts'
import { moskvich } from './moskvich/index.ts'
import { kamaz } from './kamaz/index.ts'
import { asset } from '../shared/assets.ts'
export const primary = poer
export const fleet = [primary, moskvich, kamaz] as const
export type VehicleId = (typeof fleet)[number]['id']
export const vehicleById = Object.fromEntries(
  fleet.map((vehicle) => [vehicle.id, vehicle]),
) as Record<VehicleId, (typeof fleet)[number]>
export const modelUrl = asset(primary.model)
