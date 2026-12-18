import { fourWheels, rollingRig } from '../wheels.ts'
import { Siren, Anchor } from 'lucide-react'
import { cue, exterior } from '../../camera/views.ts'
import type { VehicleDefinition } from '../types.ts'
export const kamaz = {
  id: 'kamaz',
  title: 'КамАЗ 43502',
  service: 'Дорожный патруль',
  shortName: 'КамАЗ',
  model: 'fleet/kamaz.glb',
  download: 'kamaz.glb',
  route: 'road',
  dimensions: { length: 6.981865, width: 2.754371, height: 3.292641 },
  chassis: {
    column: {
      parent: 'Body',
      center: [-0.6234, 2.153, -2.773],
      axis: [0, 1, 0.325],
      radius: 0.261,
      depth: 0.05,
      hub: { radius: 0.143, depth: 0.111 },
    },
    wheelbase: 3.52584,
    pivots: fourWheels,
    steering: ['WheelSpin_FL', 'WheelSpin_FR'],
  },
  indicators: {
    front: {
      left: [-1.058, 1.008, -3.302],
      right: [0.978, 1.008, -3.302],
      width: 0.137,
      height: 0.081,
      outward: 0.071,
      tilt: 0,
    },
    rear: {
      left: [-1.045, 0.668, 3.499],
      right: [0.995, 0.668, 3.499],
      width: 0.138,
      height: 0.085,
      outward: 0,
      tilt: 0,
    },
  },
  runningLights: {
    front: {
      left: [-0.878, 0.972, -3.318],
      right: [0.798, 0.972, -3.318],
      width: 0.184,
      height: 0.119,
      outward: 0.08,
      tilt: 0,
    },
    rear: {
      left: [-0.874, 0.667, 3.499],
      right: [0.824, 0.667, 3.499],
      width: 0.158,
      height: 0.082,
      outward: 0,
      tilt: 0,
    },
  },
  createRig: rollingRig,
  points: {
    lightbar: {
      label: 'Сигнальная балка',
      icon: Siren,
      view: 'lightbar',
      node: 'Body',
      position: [-0.26, 3.125, -2.27],
      bounds: [
        [-0.69, 3.015, -2.34],
        [0.66, 3.14, -2.1],
      ],
      description: 'Оранжевая балка закреплена на раме над кабиной КамАЗа.',
    },
    hook: {
      label: 'Передний крюк',
      icon: Anchor,
      view: 'hook',
      node: 'Body',
      position: [-0.025, 0.75, -3.49],
      bounds: [
        [-0.09, 0.66, -3.5],
        [0.04, 0.83, -3.38],
      ],
      description: 'Буксировочный крюк расположен по центру переднего бампера, под табличкой ЦОДД.',
    },
  },
  seats: {
    driver: {
      hat: 'cap',
      hip: [-0.681, 1.842, -2.378],
      scale: 0.966,
      lean: -0.16,
      leftHand: [-0.8634, 2.153, -2.773],
      rightHand: [-0.3834, 2.153, -2.773],
      leftFoot: [-0.805, 1.358, -2.99],
      rightFoot: [-0.546, 1.358, -2.99],
    },
  },
  views: {
    ...exterior,
    lightbar: { ...cue([0, 3.07, -2.24], -2.68, 0.22, 2.3, 1.56, 0.65), local: true },
    hook: { ...cue([-0.025, 0.78, -3.46], -2.79, 0.14, 1.18, 0.95, 0.42), local: true },
  },
  clips: [],
} as const satisfies VehicleDefinition
