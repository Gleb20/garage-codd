import { cyclePoint, cycleLength } from '../world/cycle.ts'

const cruise = 6,
  ramp = 4
export const tripTime = cycleLength / cruise + ramp

// Между двумя остановками, без зависимости от частоты кадров. За
// каждую рампу разгона/торможения проходим половину пути на крейсере.
export function cycleTrip(seconds: number, lap = 0) {
  const t = Math.max(0, Math.min(seconds, tripTime))
  const edge = Math.min(t, tripTime - t)
  const u = Math.min(1, edge / ramp)
  const speed = cruise * u * u * (3 - 2 * u)
  const run = cruise * ramp * u ** 3 * (1 - u * 0.5)
  const distance =
    t < ramp ? run : t > tripTime - ramp ? cycleLength - run : cruise * (t - ramp / 2)
  const mode = edge === 0 ? 'park' : edge >= ramp ? 'ride' : t < ramp ? 'leave' : 'enter'
  return { ...cyclePoint(distance), distance: distance + lap * cycleLength, speed, mode }
}
