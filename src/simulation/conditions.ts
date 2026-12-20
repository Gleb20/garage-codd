import { MathUtils } from 'three'

const duration = 8
type Target = { night: boolean; rain: boolean }

// Один путь туда и обратно. У порогов нет собственной памяти и таймеров.
export function daylight(phase: number) {
  const fade = (start: number, end: number) => MathUtils.smoothstep(phase, start, end)
  const descent = fade(0, 0.72)
  return {
    phase,
    sun: [5.55, 7.44 - 8.3 * descent, -3.76] as const,
    gold: fade(0.06, 0.48) * (1 - fade(0.51, 0.78)),
    dusk: fade(0.23, 0.94),
    shadowFade: fade(0.09, 0.64),
    windows: fade(0.37, 0.86),
    instruments: fade(0.44, 0.7),
    headlights: fade(0.55, 0.64),
    lamps: fade(0.58, 0.77),
    board: fade(0.63, 0.81),
  }
}

export function conditions(initial: Partial<Target> = {}) {
  const target = { night: false, rain: false, ...initial }
  let light = daylight(Number(target.night))
  return {
    get target(): Readonly<Target> {
      return target
    },
    request(change: Partial<Target>) {
      Object.assign(target, change)
    },
    get light() {
      return light
    },
    get moving() {
      return light.phase !== Number(target.night)
    },
    frame(dt: number, reduced = false) {
      const remaining = Number(target.night) - light.phase
      if (!remaining || (!reduced && dt <= 0)) return false
      const step = dt / duration
      light = daylight(
        reduced || Math.abs(remaining) <= step + 1e-12
          ? Number(target.night)
          : light.phase + Math.sign(remaining) * step,
      )
      return true
    },
  }
}
