import {
  MonitorUp,
  Siren,
  PackageOpen,
  PanelLeftOpen,
  PanelRightOpen,
  Armchair,
  Anchor,
  TrafficCone,
  Ruler,
} from 'lucide-react'
import { details, drivePoer } from './maps.ts'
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
  model: import.meta.env?.PROD ? drivePoer : 'Poer.glb',
  inspectionMaps: import.meta.env?.PROD ? details : undefined,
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
  // Узкие дневные секции на стёклах фар и задних фонарей.
  // Ночью свет даёт штатный клип Headlights.
  runningLights: {
    front: {
      left: [-0.607, 1.014, -2.29],
      right: [0.607, 1.014, -2.29],
      width: 0.145,
      height: 0.066,
      outward: 0.49,
      tilt: 0.31,
    },
    rear: {
      left: [-0.739, 1.144, 2.682],
      right: [0.739, 1.144, 2.682],
      width: 0.104,
      height: 0.134,
      outward: 0.18,
      tilt: 0.14,
    },
  },
  createRig: createPatrol,
  reflections: true,
  points: {
    cargo: {
      label: 'Багажник',
      icon: PackageOpen,
      view: 'cargo',
      node: 'HatchHinge',
      position: [0, -0.381, 0.163],
      description:
        'За верхней створкой и откидным бортом выезжает платформа с конусами и домкратом.',
      action: ['Открыть', 'Закрыть'],
    },
    left: {
      label: 'Левый люк',
      icon: PanelLeftOpen,
      view: 'left',
      node: 'SideLeftHinge',
      position: [-0.105, -0.34, 0.03],
      description: 'Со стороны водителя можно достать кейсы с полки, не выдвигая платформу.',
      action: ['Открыть', 'Закрыть'],
    },
    right: {
      label: 'Правый люк',
      icon: PanelRightOpen,
      view: 'right',
      node: 'SideRightHinge',
      position: [0.105, -0.34, 0.22],
      description: 'Со стороны обочины под рукой шланг и складное измерительное колесо.',
      action: ['Открыть', 'Закрыть'],
    },
    display: {
      label: 'Табло',
      icon: MonitorUp,
      view: 'display',
      node: 'DisplayHinge',
      position: [-0.55, 0.06, 1.31],
      description: 'Поднятое табло предупреждает тех, кто подъезжает сзади, о помехе на дороге.',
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
      description: 'Лебёдка тянет за трос и помогает вытащить застрявшую машину на дорогу.',
    },
    cones: {
      label: 'Конусы',
      icon: TrafficCone,
      node: 'TrayEquipment',
      position: [-0.167, 1.167, 2.202],
      bounds: [
        [-0.49, 0.9, 1.968],
        [0.26, 1.23, 2.29],
      ],
      view: 'cones',
      access: 'cargo',
      description: 'Конусами обозначают место ДТП и показывают водителям, где его объехать.',
    },
    meter: {
      label: 'Курвиметр',
      icon: Ruler,
      node: 'EquipmentShelves',
      position: [0.581, 1.631, 1.129],
      bounds: [
        [0.51, 1.564, 1.064],
        [0.589, 1.697, 1.195],
      ],
      view: 'meter',
      access: 'right',
      description: 'Чтобы измерить расстояние на месте ДТП, патрульный катит это колесо по дороге.',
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
  tour: {
    cues: tourCues,
    // Начало показа из осмотра с открытым оборудованием.
    wait: (active) =>
      active.cargo ? 3600 : active.display ? 1550 : active.left || active.right ? 1100 : 0,
  },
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
    labels: ['Инструменты', 'К багажнику'],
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
