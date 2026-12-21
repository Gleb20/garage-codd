import { MathUtils, Vector4 } from 'three'
import { bridge, promenade } from './river.ts'

// Те же центры, что у видимых огней, без дорожных опор поверх пролёта.
// Повторяем огни длинной набережной только вперёд от первого квартала.
export function shoreLights() {
  const fixed = [],
    repeat = []
  const lamps = { value: Array.from({ length: 6 }, () => new Vector4(0, 0, 0, 0)) }
  const range = new Float64Array(7)
  function collect(points, tiled, x, dz) {
    for (const p of points) {
      let dx = p.x - x
      if (tiled && dx < -promenade.length / 2)
        dx += Math.round(-dx / promenade.length) * promenade.length
      // Ранжируем по длине пути. На траверзе оставляем оба берега.
      // Два низких фонаря причала ближе высокого ряда за стенкой.
      const distance = Math.abs(dx) - (p.y < 0 ? 6 : 0)
      if (distance >= range[6]) continue
      let i = 6
      while (i > 0 && distance < range[i - 1]) {
        range[i] = range[i - 1]
        if (i < 6) lamps.value[i].copy(lamps.value[i - 1])
        i--
      }
      range[i] = distance
      if (i < 6) lamps.value[i].set(dx, p.y, p.z + dz, 0)
    }
  }
  function update(x, dz) {
    range.fill(20)
    const open = MathUtils.smoothstep(Math.max(bridge.minX - x, x - bridge.maxX), 0, 11)
    if (open) {
      collect(fixed, false, x, dz)
      collect(repeat, true, x, dz)
    }
    for (let i = 0; i < 6; i++) {
      // Гасим дальний блик до замены седьмой лампой.
      lamps.value[i].w = open * MathUtils.smoothstep(range[6] - range[i], 0, 9)
    }
  }
  return { fixed, repeat, lamps, update }
}
