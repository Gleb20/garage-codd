import type { Seat } from '../crew/crew.ts'
import type { AnimationClip, Group, Object3D } from 'three'
import type { Views } from '../camera/views.ts'
import type { LucideIcon } from 'lucide-react'

export type EquipmentState = Readonly<Record<string, boolean>>
type Position = readonly [x: number, y: number, z: number]
export type Indicator = 'left' | 'right'
type LampPair = Record<Indicator, Position> & {
  width: number
  height: number
  outward: number
  tilt: number
}
export type LampLayout = { front: LampPair; rear: LampPair }
export type EquipmentPoint = {
  node: string
  bounds?: readonly [min: Position, max: Position]
  position: Position
  view: string
  label: string
  description: string
  icon: LucideIcon
  access?: string
  next?: string
  action?: readonly [enable: string, disable: string]
}
export type Column = {
  parent: string
  center: Position
  axis: Position
  radius: number
  depth: number
  hub?: { radius: number; depth: number }
}
export type Chassis = {
  column?: Column
  wheelbase: number
  pivots: readonly string[]
  steering?: readonly string[]
  radius?: number
}
export type Model = { scene: Group; animations: AnimationClip[] }
export type Tour = {
  cues: readonly (readonly [ms: number, view: string, state: EquipmentState])[]
  wait?: (state: EquipmentState) => number
}
export type Selection = { name: string; active: EquipmentState }

export type InspectionMaps = Record<string, { path: string; size: number; preview: number }>

export interface VehicleDefinition {
  id: string
  title: string
  service: string
  shortName: string
  model: string
  inspectionMaps?: InspectionMaps
  route: 'road' | 'cycle' | 'water'
  dimensions: { length: number; width: number; height: number }
  chassis: Chassis
  indicators?: LampLayout
  runningLights?: LampLayout
  lowBeam?: LampPair
  repeaters?: LampPair
  fog?: LampPair
  views: Views
  actionFor?: (part: Object3D, hit?: import('three').Vector3) => string | undefined
  highlight?: (part: Object3D, action: string) => boolean
  select?: (action: string, previous: Selection) => Selection | undefined
  detail?: {
    action: string
    parent: string
    views: readonly string[]
    labels: readonly [string, string]
  }
  clips: readonly string[]
  points: Readonly<Record<string, EquipmentPoint>>
  seats: Readonly<Record<string, Seat>>
  tour?: Tour
  reflections?: boolean | 'environment'
  createRig: (model: Model, chassis: Chassis) => Rig
}

export interface Rig {
  setVoyage?: (
    pose: { phase: string; clock: number; speed: number; distance: number },
    stow: number,
    reduced: boolean,
  ) => void
  setNight?: (power: boolean | number, instruments?: number) => void
  roll: (metres: number) => void
  riderFrame?: Object3D
  support?: (visibility: number) => void
  steer?: (radians: number, speed?: number, dt?: number) => void
  interimView?: (name: string) => string | undefined
  closed?: () => boolean
  resetSpin?: () => void
  step?: (dt: number, active: EquipmentState) => boolean
  mount?: (root: Group) => () => void
}

export interface Vehicle extends Rig {
  wake?: import('../world/wake.ts').Wake
  root: Group
  showCrew?: (visibility: number) => void
  indicate?: (side: Indicator | null) => void
  length: number
  height: number
  wheelbase: number
  views: Views
}
