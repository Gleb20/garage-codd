import { kater } from './kater/index.ts'
import { velo } from './velo/index.ts'
import { moto } from './moto/index.ts'
import { bus } from './bus/index.ts'
import { poer } from './poer/index.ts'
import { moskvich } from './moskvich/index.ts'
import { kamaz } from './kamaz/index.ts'
import type { VehicleDefinition } from './types.ts'
export const primary = poer
export const fleet = [primary, moskvich, kamaz, bus, moto, velo, kater] as const
export type VehicleId = (typeof fleet)[number]['id']
export const vehicleById = Object.fromEntries<VehicleDefinition>(
  fleet.map((vehicle) => [vehicle.id, vehicle]),
) as Record<VehicleId, VehicleDefinition>
