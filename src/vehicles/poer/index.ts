import {
  MonitorUp,
  Siren,
  Lightbulb,
  Disc3,
  PackageOpen,
  Rotate3d,
  PanelLeftOpen,
  PanelRightOpen,
  Armchair,
  Anchor,
} from 'lucide-react'
import { views } from './views.ts'
import { tourCues } from './tour.ts'
import { fourWheels } from '../wheels.ts'
import { createPatrol } from './patrol.js'
import { actionFor } from './rig.js'
import type { VehicleDefinition } from '../types.ts'
export const poer = {
  id: 'poer',
  title: 'Great Wall Poer',
  shortName: 'Poer',
  model: 'Poer.glb',
  route: 'road',
  dimensions: { length: 5.31, width: 2.05, height: 2.12 },
  chassis: { wheelbase: 3.14, pivots: fourWheels, radius: 0.386 },
  createRig: createPatrol,
  reflections: true,
  download: 'Great-Wall-Poer.glb',
  points: {
    winch: { position: [0, 0.543, -2.525], view: 'winch', action: 'winch' },
    cargo: { position: [0, 1.24, 2.01], view: 'cargo', action: 'cargo' },
    display: { position: [0, 2.1, 1.55], view: 'display', action: 'display' },
  },
  seats: {
    driver: {
      seat: [-0.345, 0.8, -0.286],
      leftHand: [-0.509, 1.188, -0.534],
      rightHand: [-0.179, 1.188, -0.534],
    },
  },
  tour: { cues: tourCues, wait: (active) => (active.cargo ? 3100 : active.display ? 800 : 0) },
  views,
  actions: [
    ['cargo', 'Багажник', PackageOpen],
    ['left', 'Левый люк', PanelLeftOpen],
    ['right', 'Правый люк', PanelRightOpen],
    ['display', 'Табло', MonitorUp],
    ['beacon', 'Маячки', Siren],
    ['lights', 'Фары', Lightbulb],
    ['wheels', 'Колёса', Disc3],
    ['steer', 'Поворот', Rotate3d],
    ['winch', 'Лебёдка', Anchor],
    ['cabin', 'Салон', Armchair],
  ],
  actionFor,
  clips: [
    'Headlights',
    'Wheels',
    'Steering',
    'Beacons',
    'Display',
    'Warning',
    'Hatch',
    'Tailgate',
    'Tray',
    'SideLeft',
    'SideRight',
  ],
} as const satisfies VehicleDefinition
