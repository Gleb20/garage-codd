import type { Group, Object3D } from 'three'
import type { Views } from '../camera/views.ts'
import type { LucideIcon } from 'lucide-react'

export type EquipmentState = Readonly<Record<string, boolean>>
export type VehicleAction = readonly [key: string, label: string, icon: LucideIcon]

export interface VehicleDefinition {
  id: string
  title: string
  shortName: string
  model: string
  views: Views
  actions: readonly VehicleAction[]
  actionFor?: (part: Object3D) => string | undefined
  clips: readonly string[]
}

// The simulation consumes distances, never unbounded wheel angles or frame counts.
export interface Vehicle {
  root: Group
  length: number
  height: number
  views: Views
  roll: (metres: number) => void
  steer?: (radians: number) => void
  closed?: () => boolean
  resetSpin?: () => void
  step?: (dt: number, active: EquipmentState) => boolean
}
