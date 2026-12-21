import { MathUtils, type Euler, type Float32BufferAttribute } from 'three'
import { bridge } from './river.ts'

// Сечения Shell_1 у ватерлинии 0,55 м. Координаты вдоль и поперёк курса,
// наружная нормаль в плане, вынос и полуширина пены, сила гребня.
// За плечом носа лента расходится в стороны и растворяется до кормы.
const profile = [
  [4.405, 0, 1, 0, 0.165, 0.35, 0.82],
  [4.379, 0.25, 0.96, 0.28, 0.18, 0.4, 1.08],
  [4.297, 0.4, 0.85, 0.53, 0.2, 0.47, 1.2],
  [4.15, 0.6, 0.76, 0.65, 0.235, 0.53, 1.28],
  [3.9, 0.8, 0.52, 0.85, 0.3, 0.56, 1.23],
  [3.42, 1, 0.24, 0.97, 0.43, 0.72, 1.1],
  [2.64, 1.1, 0.08, 1, 0.66, 0.87, 0.95],
  [1.8, 1.13, 0, 1, 0.96, 1.04, 0.8],
  [0.65, 1.14, 0, 1, 1.35, 1.23, 0.62],
  [-0.7, 1.13, 0, 1, 1.91, 1.5, 0.39],
  [-2.2, 1.1, 0, 1, 2.58, 1.75, 0.17],
  [-4.6, 1.05, 0, 1, 3.65, 1.88, 0],
]
type Course = { x: number; z: number; heading: number; speed: number }
export type WavePose = Course & { clock: number; distance: number; stern: Course; offset?: number }

const columns = 3
export const bowVertices = 2 * columns * profile.length

export function bowWave(
  first: number,
  indices: number[],
  position: Float32BufferAttribute,
  uv: Float32BufferAttribute,
  strength: Float32BufferAttribute,
) {
  // Первые индексы обоих усов ссылаются на хвост общих буферов.
  // Их можно пропустить при остановке без упаковки ленты заново.
  for (let side = 0; side < 2; side++)
    for (let row = 0; row < profile.length - 1; row++)
      for (let col = 0; col < columns - 1; col++) {
        const a = first + (side * profile.length + row) * columns + col
        const b = a + columns
        if (side) indices.push(a, a + 1, b, a + 1, b + 1, b)
        else indices.push(a, b, a + 1, a + 1, b, b + 1)
      }

  return function write(boat: WavePose, y: number, rotation: Euler) {
    const gain = MathUtils.smoothstep(boat.speed, 0.35, 5.5)
    if (!gain) return false
    const origin = boat.x + (boat.offset ?? 0)
    const c = Math.cos(boat.heading)
    const s = Math.sin(boat.heading)
    const scale = 0.43 + 0.57 * gain
    // Фаза от непрерывного пути, включая смену начала координат у причала.
    // Держим V ниже нуля, вне маски начала кильватера, на карте RepeatWrapping.
    const phase = ((boat.distance / 8) % 1) - 2
    let k = first
    for (let side = -1; side <= 1; side += 2) {
      for (let i = 0; i < profile.length; i++) {
        const [along, across, nx, nz, reach, width, amplitude] = profile[i]
        // Подъём носа отдаляет точку контакта от форштевня. У самого
        // носа сечение смещается вдоль курса, у борта уже поперёк.
        const lift = y - bridge.waterY + rotation.x * along + rotation.z * across * side
        const fore = along - 1.56 * lift * Math.min(1, nx * 2)
        const beam = across - 0.49 * lift * nz
        const path = along + 0.19 * side * across
        const surge = Math.sin(2.3 * (path + boat.distance))
        const peak = gain * amplitude * (1 + 0.14 * surge)
        for (let col = 0; col < columns; col++) {
          const offset = (reach * (1 + 0.06 * surge) + (col - 1) * width) * scale
          const a = fore + nx * offset,
            b = side * (beam + nz * offset)
          const ridge = col === 1
          const height = ridge ? 0.11 * peak : 0
          position.setXYZ(k, origin + c * a - s * b, bridge.waterY + height, boat.z + s * a + c * b)
          // R и B той же карты дают гребень с бликом в полосе u≈0,14.
          const u = ridge ? 0.159 : col === 0 ? 0.35 : 0
          uv.setXY(k, u, phase + path / 8)
          strength.setX(k++, ridge ? peak : 0)
        }
      }
    }
    return true
  }
}
