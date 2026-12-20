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

function climate(rain: boolean) {
  const value = Number(rain)
  return { clouds: value, rain: value, wet: value }
}

function approach(from: number, to: number, step: number) {
  const distance = to - from
  return Math.abs(distance) <= step + 1e-12 ? to : from + Math.sign(distance) * step
}

function forecast(now: ReturnType<typeof climate>, on: boolean, dt: number) {
  // Учитываем только часть шага после появления туч. При развороте
  // остаток воды сохраняется, даже если облака уже успели уйти.
  const elapsed = (threshold: number) => Math.max(0, dt - Math.max(0, threshold - now.clouds * 6))
  return {
    clouds: approach(now.clouds, Number(on), dt / 6),
    rain: approach(now.rain, Number(on), on ? elapsed(2) / 4 : dt / 0.6),
    wet: approach(now.wet, Number(on), on ? elapsed(2.5) / 3.5 : dt / 12),
  }
}

function compose(light: ReturnType<typeof daylight>, weather: ReturnType<typeof climate>) {
  const cover = MathUtils.smoothstep(weather.clouds, 0, 1)
  return {
    ...light,
    ...weather,
    gold: light.gold * (1 - cover),
    shadowFade: light.shadowFade + (1 - light.shadowFade) * 0.85 * cover,
    cover,
  }
}

export function conditions(initial: Partial<Target> = {}) {
  const target = { night: false, rain: false, ...initial }
  let light = daylight(Number(target.night))
  let weather = climate(target.rain)
  let sample = compose(light, weather)
  function changing() {
    const goal = Number(target.rain)
    return weather.clouds !== goal || weather.rain !== goal || weather.wet !== goal
  }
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
    get weather() {
      return weather
    },
    get sample() {
      return sample
    },
    get moving() {
      return light.phase !== Number(target.night) || changing()
    },
    // Возвращаем признак изменения времени суток, как в 22D.
    // Для общей смены условий сравниваем ссылки на sample.
    frame(dt: number, reduced = false) {
      if (!reduced && dt <= 0) return false
      const sun = light.phase !== Number(target.night)
      const sky = changing()
      if (sun)
        light = daylight(approach(light.phase, Number(target.night), reduced ? 1 : dt / duration))
      if (sky) weather = reduced ? climate(target.rain) : forecast(weather, target.rain, dt)
      if (sun || sky) sample = compose(light, weather)
      return sun
    },
  }
}
