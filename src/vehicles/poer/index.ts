import {
  MonitorUp,
  Siren,
  PackageOpen,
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
  indicators: {
    front: {
      left: [-0.75, 1.02, -2.202],
      right: [0.75, 1.02, -2.202],
      width: 0.184,
      height: 0.054,
      outward: 0.678,
      tilt: 0.32,
    },
    rear: {
      left: [-0.755, 1.044, 2.685],
      right: [0.755, 1.044, 2.685],
      width: 0.102,
      height: 0.069,
      outward: 0.17,
      tilt: 0,
    },
  },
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
      hat: 'cap',
      hip: [-0.344, 0.877, -0.249],
      scale: 0.91,
      lean: 0.19,
      leftHand: [-0.5087, 1.188, -0.5344],
      rightHand: [-0.1787, 1.188, -0.5344],
      leftFoot: [-0.472, 0.576, -0.886],
      rightFoot: [-0.253, 0.576, -0.902],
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
    ['winch', 'Лебёдка', Anchor],
    ['cabin', 'Салон', Armchair],
  ],
  actionFor,
  highlight(part, id) {
    const role = actionFor(part)
    return role === id || (id === 'tools' && role === 'cargo')
  },
  detail: {
    action: 'tools',
    parent: 'cargo',
    views: ['cargo', 'tools', 'all'],
    labels: ['Инструменты крупно', 'К багажнику'],
  },
  select(id, { name, active }) {
    if (id === 'winch' || id === 'cabin') return { name: name === id ? 'home' : id, active }
    if (id === 'tools') return { name: name === id ? 'cargo' : id, active }
    const on = !active[id]
    let view = id
    if (!on && id === 'beacon') view = 'home'
    if (!on && id === 'cargo') view = active.display ? 'all' : 'rear'
    if (!on && id === 'display') view = active.cargo ? 'cargo' : 'rear'
    if (on && ((id === 'cargo' && active.display) || (id === 'display' && active.cargo)))
      view = 'all'
    return { name: view, active: { ...active, [id]: on } }
  },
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
