import {
  ShipWheel,
  Radar,
  LifeBuoy,
  Flashlight,
  Lightbulb,
  Waves,
  Armchair,
  Droplets,
} from 'lucide-react'
import { cue } from '../../camera/views.ts'
import type { VehicleDefinition } from '../types.ts'
import { katerRig, actionFor } from './rig.js'

function shot(
  target: [number, number, number],
  az: number,
  el: number,
  width: number,
  height: number,
) {
  return { ...cue(target, az, el, width * 1.27, width, height), local: true, metric: true }
}
export const kater = {
  id: 'kater',
  title: 'Катер ЦОДД',
  shortName: 'Катер',
  service: 'Водный патруль',
  model: 'fleet/kater.glb',
  route: 'water',
  dimensions: { length: 11.344, width: 3.141, height: 4.984 },
  chassis: { wheelbase: 0, pivots: [] },
  clips: ['Steering', 'Sweep', 'Search'],
  createRig: katerRig,
  actionFor,
  seats: {
    driver: {
      hat: 'tricorn',
      scale: 0.95,
      hip: [0.54, 1.722, -1.571],
      lean: -0.13,
      leftFoot: [0.411, 1.27, -2.065],
      rightFoot: [0.669, 1.27, -2.065],
      leftHand: [0.361, 1.938, -2.067],
      rightHand: [0.719, 1.938, -2.067],
    },
  },
  points: {
    helm: {
      node: 'SteeringWheel',
      position: [0, 0, 0],
      view: 'helm',
      label: 'Пост управления',
      icon: ShipWheel,
      description:
        'Справа от штурвала находится рычаг реверса и газа. Экраны и приборы помогают следить за курсом и работой двигателя.',
      next: 'saloon',
    },
    saloon: {
      node: 'Saloon',
      position: [-0.77, 1.71, -1.408],
      view: 'saloon',
      label: 'Рубка',
      icon: Armchair,
      description:
        'По левому борту напротив судоводителя стоят стол и два дивана. За креслом находится тумба с мойкой.',
      next: 'seat',
    },
    seat: {
      node: 'Skipper',
      position: [0.54, 1.914, -1.414],
      view: 'seat',
      label: 'Кресло судоводителя',
      icon: ShipWheel,
      description: 'С кресла на стойке видны приборы и оба борта. Под консолью есть опора для ног.',
      next: 'helm',
    },
    wipers: {
      node: 'Windshield',
      position: [0.773, 2.299, -3.268],
      view: 'wipers',
      label: 'Стеклоочистители',
      icon: Droplets,
      description: 'Две щётки убирают брызги с наклонных стёкол рубки.',
      action: ['Провести щётками', 'Вернуть щётки'],
    },
    radar: {
      node: 'Radar',
      position: [-0.1, 3.535, -0.28],
      view: 'radar',
      label: 'Радар и связь',
      icon: Radar,
      description:
        'Под белым обтекателем работает радар. Он помогает заметить суда и препятствия даже в тумане. Рядом стоят антенны связи.',
    },
    search: {
      node: 'Projector',
      position: [0, 0.13, -0.11],
      view: 'search',
      label: 'Прожектор',
      icon: Flashlight,
      description: 'Поворотный прожектор позволяет осветить участок воды, не меняя курс катера.',
      action: ['Направить свет', 'Вернуть и погасить'],
    },
    navigation: {
      node: 'Sidelights',
      position: [-1.296, 1.845, -2.55],
      view: 'navigation',
      label: 'Ходовые огни',
      icon: Lightbulb,
      description:
        'На ходу слева горит красный огонь, справа зелёный, на мачте белый. Ночью они светят ярче. У пирса огни выключены.',
    },
    rescue: {
      node: 'Rescue',
      position: [-1.31, 2.09, 2.775],
      view: 'rescue',
      label: 'Спасательные круги',
      icon: LifeBuoy,
      description:
        'На кормовых поручнях с каждого борта закреплено по кругу. Круг можно быстро снять и бросить человеку в воде.',
    },
    jet: {
      node: 'Cover',
      position: [0, 1.622, 3.36],
      view: 'jet',
      label: 'Кормовая площадка',
      icon: Waves,
      description:
        'За зелёным кожухом находится кормовая площадка. Под ней у воды расположен выход движителя, который создаёт тягу.',
    },
  },
  views: {
    drive: shot([0, 2.12, 0], -0.39, 0.146, 8.5, 5.22),
    home: shot([0, 2.32, 0], -2.23, 0.26, 11.86, 5.91),
    rear: shot([0, 2.15, 0], -0.92, 0.28, 11.52, 5.8),
    profile: shot([0, 2.32, 0], -1.57, 0.14, 12.4, 5.4),
    helm: shot([0.54, 1.949, -2.33], -0.68, 0.375, 1.04, 0.805),
    seat: shot([0.604, 1.941, -1.345], -2.118, 0.225, 1.52, 1.16),
    saloon: shot([-0.7, 1.927, -1.424], 1.61, 0.272, 1.53, 0.909),
    wipers: shot([0.123, 2.23, -3.15], -2.97, 0.176, 2.67, 1.28),
    radar: shot([-0.11, 3.392, -0.214], -2.07, 0.27, 1.75, 1.29),
    search: shot([-0.086, 3.88, 0.18], -2.638, 0.153, 0.895, 0.737),
    navigation: shot([-1.26, 1.86, -2.55], -1.99, 0.23, 1.137, 0.932),
    rescue: shot([-1.202, 2.038, 2.78], -1.05, 0.159, 1.473, 1.32),
    jet: shot([0, 1.183, 3.84], -0.552, 0.47, 4.32, 2.81),
  },
  tour: {
    wait: (active) => (active.search || active.wipers ? 1350 : 0),
    cues: [
      [0, 'home', {}],
      [1700, 'wipers', {}],
      [2950, 'wipers', { wipers: true }],
      [4030, 'wipers', {}],
      [5300, 'helm', {}],
      [7500, 'seat', {}],
      [9360, 'saloon', {}],
      [10800, 'radar', {}],
      [13400, 'search', {}],
      [14400, 'search', { search: true }],
      [16500, 'search', {}],
      [18200, 'rescue', {}],
      [21000, 'jet', {}],
      [23900, 'home', {}],
    ],
  },
} as const satisfies VehicleDefinition
