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

const entryS = bridge.s - bridge.span / 2
const emergence = 3.36

export function bridgeFlight(land: Vehicle, start: number) {
  // На восточном курсе после развилки судно идёт прямо до X=50.
  const { channel, bypass } = patrolPaths()
  const split = bypass.at(0)
  const exitClock = channel.duration + (bridge.maxX - split.x) / split.speed
  const lead = 1.04
  // Плиту и обе обочины подаём за проходящей опорой. Сохраняем
  // фазу дорожного пунктира. Пробег, колёса и логический s не меняются.
  const shift = Math.round((entryS - start - 4.26 * cruise) / 12) * 12
  const entry = (entryS - start - shift) / cruise
  const span = entry + 6.65 - lead
  const cut = 2.33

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
      if (t <= 0) {
        const eye = new Vector3()
          .setFromSphericalCoords(a.radius, Math.PI / 2 - a.elevation, a.azimuth)
          .add(a.target)
        return { eye, aim: a.target, fov: a.fov, shift: a.offset }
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
  return {
    lead,
    span,
    cut: shift ? cut : undefined,
    startClock: exitClock - entry - emergence,
    step,
  }
}
