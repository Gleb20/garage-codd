import type { EquipmentState } from '../types.ts'
export const tourCues: readonly [number, string, EquipmentState][] = [
  [0, 'home', {}],
  [900, 'steer', { wheels: true, lights: true, steer: true }],
  [3600, 'beacon', { lights: true, beacon: true }],
  [5450, 'display', { lights: true, beacon: true, display: true }],
  [8700, 'all', { lights: true, beacon: true, display: true, cargo: true }],
  [12700, 'tools', { lights: true, display: true, cargo: true }],
  [15500, 'right', { display: true, cargo: true, left: true, right: true }],
  [18000, 'all', { display: true, cargo: true }],
  [19500, 'all', { display: true }],
  [23200, 'rear', {}],
  [25000, 'home', {}],
]
