import {
  BatteryCharging,
  BriefcaseMedical,
  Gauge,
  Lightbulb,
  PackageOpen,
  Settings,
  ShoppingBag,
  Bike,
} from 'lucide-react'
import { cue, exterior } from '../../camera/views.ts'
import type { VehicleDefinition } from '../types.ts'
import { bicycleSeat } from '../../crew/bicycle.ts'
import { actionFor, veloRig } from './rig.js'

function detail(
  target: [number, number, number],
  az: number,
  el: number,
  width: number,
  height: number,
) {
  return {
    ...cue(target, az, el, Math.max(0.5, width * 1.46), width, height),
    local: true,
    metric: true,
  }
}
const ride = detail([0, 0.9, 0], 2.55, 0.14, 2.85, 2.39)
export const velo = {
  id: 'velo',
  title: 'Велосипед ЦОДД',
  shortName: 'Велосипед',
  service: 'Велопатруль',
  model: 'fleet/velo.glb',
  route: 'cycle',
  dimensions: { length: 1.996, width: 0.81, height: 1.29 },
  chassis: { wheelbase: 1.24, pivots: ['WheelSpin_FX', 'WheelSpin_RX'] },
  createRig: veloRig,
  actionFor,
  clips: ['OpenCase', 'Steering', 'Wheels', 'Pedalling', 'Stand'],
  seats: { driver: bicycleSeat },
  points: {
    controls: {
      node: 'Controls',
      view: 'controls',
      label: 'Руль и дисплей',
      icon: Gauge,
      position: [-0.166, 1.195, -0.35],
      description:
        'На дисплее видны скорость и заряд батареи. Слева от рукоятки установлено зеркало для обзора сзади.',
    },
    fork: {
      node: 'Fork',
      view: 'fork',
      label: 'Вилка и фара',
      icon: Lightbulb,
      position: [0, 0.906, -0.609],
      description:
        'Амортизационная вилка смягчает удары на неровностях. Ночью вместе с фарой включается красный фонарь под кофром.',
    },
    battery: {
      node: 'Battery',
      view: 'battery',
      label: 'Аккумулятор',
      icon: BatteryCharging,
      position: [-0.043, 0.63, -0.16],
      description:
        'Съёмная батарея на 48 В питает два мотор-колеса Gelbert Pegas 3 DUAL PRO. Их суммарная мощность — 1000 Вт.',
    },
    driveUnit: {
      node: 'Derailleur',
      view: 'driveUnit',
      label: 'Цепной привод',
      icon: Settings,
      position: [0.101, 0.309, 0.627],
      description:
        'Цепь передаёт усилие от педалей на заднее колесо. При движении накатом педали могут оставаться неподвижными.',
    },
    support: {
      node: 'Kickstand',
      view: 'support',
      label: 'Подножка',
      icon: Bike,
      position: [-0.064, -0.252, -0.047],
      description:
        'После остановки у станции подножка удерживает велосипед. Перед началом движения она складывается вдоль рамы.',
    },
    bags: {
      node: 'Bags',
      view: 'bags',
      label: 'Боковые сумки',
      icon: ShoppingBag,
      position: [-0.218, 0.653, 0.651],
      description:
        'Сумки крепятся по бокам багажника. В них можно разложить запасную камеру, воду и другие принадлежности патруля.',
    },
    case: {
      node: 'CaseLid',
      view: 'case',
      label: 'Кофр',
      icon: PackageOpen,
      position: [-0.089, 0.047, -0.176],
      description:
        'Жёсткий кофр на багажнике защищает снаряжение от дождя. Внутри показан пример укладки.',
      next: 'kit',
      action: ['Открыть', 'Закрыть'],
    },
    kit: {
      node: 'Kit',
      view: 'kit',
      label: 'Аптечка и инструменты',
      icon: BriefcaseMedical,
      position: [-0.025, 0.91, 0.564],
      description:
        'Патруль возит аптечку, насос и ремкомплект для помощи в пути. Расположение вещей в кофре условное.',
      access: 'case',
    },
  },
  views: {
    ...exterior,
    drive: ride,
    return: ride,
    boarding: detail([0, 0.9, 0], -2.15, 0.18, 2.85, 2.39),
    home: detail([0, 0.61, 0], -2.15, 0.18, 2.47, 1.56),
    rear: detail([0, 0.641, 0.218], 0.79, 0.19, 2.48, 1.65),
    profile: detail([0, 0.61, 0], -1.57, 0.06, 2.42, 1.55),
    controls: detail([-0.015, 1.148, -0.384], -0.14, 0.51, 0.995, 0.582),
    fork: detail([0, 0.74, -0.531], -2.52, 0.118, 0.697, 0.645),
    battery: detail([0, 0.647, -0.19], -1.61, 0.145, 0.842, 0.773),
    driveUnit: detail([0.063, 0.335, 0.363], 1.43, 0.101, 0.97, 0.637),
    support: detail([-0.083, 0.233, 0.397], -1.823, 0.082, 0.653, 0.615),
    bags: detail([-0.105, 0.691, 0.637], -0.89, 0.225, 0.851, 0.724),
    case: detail([0, 0.935, 0.69], -1.912, 0.752, 0.891, 0.714),
    kit: detail([0, 0.9, 0.647], -1.913, 1.32, 0.481, 0.471),
  },
  tour: {
    wait: (active) => (active.case ? 1000 : 0),
    cues: [
      [0, 'home', {}],
      [1400, 'fork', {}],
      [3650, 'controls', {}],
      [6100, 'battery', {}],
      [8390, 'support', {}],
      [10750, 'bags', {}],
      [12900, 'case', {}],
      [13900, 'case', { case: true }],
      [15000, 'kit', { case: true }],
      [17100, 'case', { case: true }],
      [17900, 'case', {}],
      [19200, 'driveUnit', {}],
      [21800, 'home', {}],
    ],
  },
} as const satisfies VehicleDefinition
