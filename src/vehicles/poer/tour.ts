import type { EquipmentState } from '../types.ts'

// Обход от переднего бампера вдоль левого борта к платформе и правой полке.
// Между общими планами оставляем время на полный ход створок и лотка.
export const tourCues: readonly [number, string, EquipmentState][] = [
  [0, 'home', {}],
  [950, 'winch', {}],
  [3350, 'beacon', { beacon: true }],
  [5450, 'left', { beacon: true, left: true }],
  [7900, 'display', { beacon: true, display: true }],
  [10800, 'all', { beacon: true, display: true, cargo: true }],
  [14600, 'tools', { display: true, cargo: true }],
  [16700, 'cones', { display: true, cargo: true }],
  [18900, 'right', { display: true, cargo: true, right: true }],
  [21100, 'meter', { display: true, cargo: true, right: true }],
  [23400, 'all', { display: true, cargo: true }],
  [24900, 'all', { display: true }],
  [28600, 'rear', {}],
  [30600, 'home', {}],
]
