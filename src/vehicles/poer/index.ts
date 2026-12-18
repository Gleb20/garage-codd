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
  service: 'Дорожный патруль',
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
    cargo: {
      label: 'Багажник',
      icon: PackageOpen,
      view: 'cargo',
      node: 'HatchHinge',
      position: [0, -0.381, 0.163],
      description:
        'Сначала поднимается створка, затем опускается борт и выезжает платформа с инструментами.',
      action: ['Открыть', 'Закрыть'],
    },
    left: {
      label: 'Левый люк',
      icon: PanelLeftOpen,
      view: 'left',
      node: 'SideLeftHinge',
      position: [-0.105, -0.34, 0.03],
      description: 'Подъёмная створка открывает доступ к оборудованию со стороны водителя.',
      action: ['Открыть', 'Закрыть'],
    },
    right: {
      label: 'Правый люк',
      icon: PanelRightOpen,
      view: 'right',
      node: 'SideRightHinge',
      position: [0.105, -0.34, 0.03],
      description: 'Оборудование можно достать со стороны обочины, не открывая задний борт.',
      action: ['Открыть', 'Закрыть'],
    },
    display: {
      label: 'Табло',
      icon: MonitorUp,
      view: 'display',
      node: 'DisplayHinge',
      position: [-0.55, 0.06, 1.31],
      description: 'Табло поднимается над кузовом и предупреждает водителей о помехе впереди.',
      action: ['Поднять', 'Сложить'],
    },
    beacon: {
      label: 'Маячки',
      icon: Siren,
      view: 'beacon',
      node: 'BeaconLenses',
      position: [-0.38, 1.973, 0.216],
      description: 'Оранжевые вспышки помогают заметить машину патруля на дороге.',
      action: ['Включить', 'Выключить'],
    },
    winch: {
      label: 'Лебёдка',
      icon: Anchor,
      view: 'winch',
      node: 'Fairlead',
      position: [0.04, 0.57, -2.741],
      description: 'Под передним бампером видны направляющая троса лебёдки и крюк.',
    },
    cabin: {
      label: 'Салон',
      icon: Armchair,
      view: 'cabin',
      node: 'Glass',
      position: [-0.27, 1.47, -1.251],
      description: 'Вид с переднего ряда. Чтобы осмотреться, потяните мышью или пальцем.',
    },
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
