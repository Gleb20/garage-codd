// Метры. s растёт вдоль −Z, x вправо. Локальный ноль плиты — её центр.
// Обочина смещена на полплиты и занимает две соседние половины полотна.
export const block = 216
export const halfBlock = block / 2
export const lane = 46
export const approach = 96
export const laneWidth = 3.75
// На мосту правая тумба помещается на плите до x = 8.
export const portalPostX = 7.6
export const laneLead = 53
export const ground = { size: 960, y: -0.12, roadY: -0.006 } as const

const board = { offset: -8, x: 10.5, y: 9, width: 6, height: 3 }

type SectorPlan = {
  interchange?: 'stack' | 'paired' | 'arch'
  station?: { cycleX: number; flightY: number }
  bridge?: { minX: number; maxX: number; span: number; channelWidth: number; waterY: number }
  prismatron?: typeof board & { projectOffset: number }
}

// Порядок совпадает с тройками карт теней. Будущие объекты резервируют место,
// их координаты не зависят от переключения обочины на временную стоянку.
const layout: readonly SectorPlan[] = [
  { interchange: 'stack' },
  { prismatron: { ...board, projectOffset: 0 } },
  { interchange: 'paired', station: { cycleX: 76, flightY: 14 } },
  { prismatron: { ...board, projectOffset: 4 } },
  { interchange: 'arch' },
  { bridge: { minX: -40, maxX: 8, span: 20, channelWidth: 14, waterY: -7 } },
]

export const sectors = layout.map(({ interchange, station, bridge, prismatron }, index) => {
  const crossing = index * block
  const stop = crossing + halfBlock
  return {
    index,
    crossing,
    interchange,
    exit: stop - approach,
    stop,
    merge: stop + approach,
    station: station && {
      s: stop,
      x: lane,
      cycle: { s: stop, x: station.cycleX, y: 0 },
      flight: { s: stop, x: (lane + station.cycleX) / 2, y: station.flightY },
    },
    bridge: bridge && { ...bridge, s: crossing, y: ground.roadY },
    prismatron: prismatron && { ...prismatron, s: crossing + prismatron.offset },
  }
})
export const boardSites = sectors.map((v) => v.prismatron).filter((site) => site !== undefined)
export const loop = sectors.length * block

// Только позиция в сцене циклична. Путь машины и цель манёвра сохраняют номер круга.
export function relativeZ(s: number, origin: number) {
  const z = s - origin
  return z - loop * Math.floor(z / loop + 0.5)
}

// На общей границе карту тени отдаёт следующая плита, включая переход 5 → 0.
export function ownsTile(z: number) {
  return z >= -halfBlock && z < halfBlock
}

export function nextStop(s: number) {
  const earliest = s + laneLead
  const lap = Math.floor(earliest / loop) * loop
  const next = sectors.find(({ exit }) => lap + exit >= earliest)
  return next ? lap + next.stop : lap + loop + sectors[0].stop
}

// После выезда обе половины съезда остаются до ухода за предел видимости.
export function serviceActive(
  sector: (typeof sectors)[number],
  target: number | null | undefined,
  dz: number,
  enabled: boolean,
) {
  if (sector.station || (target != null && relativeZ(target, sector.stop) === 0)) return true
  return enabled && Math.abs(dz) <= 386
}
