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
import { actionFor } from './rig.js'
import type { VehicleDefinition } from '../types.ts'
export const poer = {
  id: 'poer',
  title: 'Great Wall Poer',
  shortName: 'Poer',
  model: 'Poer.glb',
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
