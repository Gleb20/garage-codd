import { MathUtils, Vector3 } from 'three'
import { boatView, riverEye } from './boat.ts'
import { liftView } from './transfer.ts'
import { cruise, type roadState } from '../simulation/journey.ts'
import { patrolPaths } from '../simulation/patrol.ts'
import type { Vehicle } from '../vehicles/types.ts'
import { bridge } from '../world/river.ts'

type Road = ReturnType<typeof roadState>
type Size = { width: number; height: number }
const { lerp, smootherstep: ease } = MathUtils

// Высота и вынос носа относительно корня GLB, полуширина и полувысота
// непрозрачного участка. Мотоцикл берём по маске фары, выше колеса.
const front = {
  poer: [0.89, 2.4, 0.47, 0.22],
  moskvich: [0.71, 2.18, 0.39, 0.18],
  kamaz: [1.32, 3.67, 0.66, 0.32],
  bus: [0.92, 7.24, 0.63, 0.26],
  moto: [0.955, 0.67, 0.1, 0.068],
}

const entryS = bridge.s - bridge.span / 2
const emergence = 3.36

export function bridgeFlight(land: Vehicle & { definition?: { id: string } }, start: number) {
  // На восточном курсе после развилки судно идёт прямо до X=50.
  const { channel, bypass } = patrolPaths()
  const split = bypass.at(0)
  const exitClock = channel.duration + (bridge.maxX - split.x) / split.speed
  const cue = front[land.definition?.id as keyof typeof front] ?? front.poer
  const lead = 1.04
  // Плиту и обе обочины подаём за крупным планом целиком. Сохраняем
  // фазу дорожного пунктира. Пробег, колёса и логический s не меняются.
  const shift = Math.round((entryS - start - 4.26 * cruise) / 12) * 12
  const entry = (entryS - start - shift) / cruise
  const span = entry + 6.65 - lead
  const close = lead + 1.16
  const cut = close + 0.13
  const open = cut + 0.13

  function step(time: number, ground: Road, water: Road, boat: Vehicle) {
    const s = ground.s + (time < cut ? 0 : shift)
    const t = time < cut ? time - entry : (s - entryS) / cruise
    // Отрыв у шва настила. Интеграл спада продольной скорости даёт
    // непрерывную касательную и останавливает камеру над пролётом.
    const u = MathUtils.clamp(t / 0.96, 0, 1)
    const z = bridge.span / 2 - cruise * 0.96 * (u - u ** 3 * (1 - 0.5 * u))
    const turn = ease(t, 0.36, 2.48)
    const follow = ease(t, 2.16, emergence)
    const origin =
      t < 0
        ? { x: ground.x, s }
        : {
            x: lerp(lerp(ground.x, 4.3, turn), water.x, follow),
            s: lerp(bridge.s - z, water.s, follow),
          }

    function frame(size: Size) {
      const a = liftView(size, land.length, false)
      if (t < 0) {
        const [y, nose, width, height] = cue
        const k = ease(time, lead, close) * (1 - ease(time, open, open + 1.33))
        const aim = a.target.clone().lerp(new Vector3(0, y, -nose), k)
        const eye = new Vector3()
          .setFromSphericalCoords(a.radius, Math.PI / 2 - a.elevation, a.azimuth)
          .add(a.target)
        const gap = -eye.z - nose
        const near = 0.85
        const d = gap * (near / gap) ** k
        eye.lerp(new Vector3(0, y + 0.04, -nose - near), (gap - d) / (gap - near))
        const fov = MathUtils.radToDeg(
          2 * Math.atan(Math.min(height, (width * size.height) / size.width) / near),
        )
        return { eye, aim, fov: lerp(a.fov, fov, k), shift: a.offset * (1 - k) }
      }
      const b = boatView('drive', boat.views, size, water.yaw, undefined, water.x)
      const rise = ease(t, 0, 1.44)
      const descent = ease(t, 1.5, emergence)
      const chase = ease(t, emergence, 6.53)
      const aim = a.target
        .clone()
        .multiplyScalar(1 - rise)
        .lerp(b.target, descent)
      const azimuth = lerp(lerp(a.azimuth + 2 * Math.PI, 1.99, turn), b.azimuth, chase)
      // В профиль катер занимает всю ширину. На узком экране отходим от борта
      // и ненадолго расширяем угол обзора, сохраняя оба конечных ракурса.
      const side = Math.sin(Math.PI * chase)
      const portrait = ease(size.height / size.width, 0.55, 1.15)
      const radius =
        lerp(
          lerp(a.radius * Math.cos(a.elevation), 13, rise),
          b.radius * Math.cos(b.elevation),
          chase,
        ) -
        lerp(3.2, -1.3, portrait) * side
      const top = lerp(a.target.y + a.radius * Math.sin(a.elevation), 16.6, rise)
      const eye = new Vector3(
        aim.x + radius * Math.sin(azimuth),
        lerp(lerp(top, -3.15, descent), b.target.y + b.radius * Math.sin(b.elevation), chase) +
          side * 1.35,
        aim.z + radius * Math.cos(azimuth),
      )
      if (t > 2.4) riverEye(eye, origin.x, bridge.s - origin.s)
      const spread = MathUtils.clamp(
        MathUtils.radToDeg(2 * Math.atan((0.433 * size.height) / size.width)),
        54,
        120,
      )
      return {
        eye,
        aim,
        fov:
          lerp(lerp(a.fov, spread, rise), b.fov, chase) + (18 * side + 16 * side ** 3) * portrait,
        shift: lerp(a.offset, b.offset, chase),
      }
    }
    return { origin, s, frame }
  }
  return { lead, span, startClock: exitClock - entry - emergence, step }
}
