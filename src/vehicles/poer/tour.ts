import type { EquipmentState } from '../types.ts'
export const tourCues: readonly [number, string, EquipmentState][] = [
  [0, 'home', {}],
  [900, 'beacon', { beacon: true }],
  [2750, 'display', { beacon: true, display: true }],
  [6000, 'all', { beacon: true, display: true, cargo: true }],
  [10000, 'tools', { display: true, cargo: true }],
  [12800, 'right', { display: true, cargo: true, left: true, right: true }],
  [15300, 'all', { display: true, cargo: true }],
  [16800, 'all', { display: true }],
  [20500, 'rear', {}],
  [22300, 'home', {}],
]
