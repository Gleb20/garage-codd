import { MathUtils, Vector3 } from 'three'
import { bridge, bankWidth } from '../world/river.ts'
import { patrol } from '../simulation/patrol.ts'
import { frameView, type Views } from './views.ts'

const up = new Vector3(0, 1, 0)
export const inCabin = (name: string) => ['helm', 'saloon', 'seat'].includes(name)

export function boatView(
  name: string,
  views: Views,
  size: { width: number; height: number },
  yaw: number,
  opening?: { top: number; bottom: number },
  x = 0,
) {
  const view = frameView(name, views, size, 1, 0, opening)
  const interior = inCabin(name)
  const limit = interior ? (name === 'helm' ? 1.04 : 1.13) : name === 'drive' ? 14.8 : 15
  if (view.radius > limit) {
    const span = Math.tan((view.fov * Math.PI) / 360) * view.radius
    view.fov = Math.min(interior ? 106 : 91, (Math.atan(span / limit) * 360) / Math.PI)
    view.radius = limit
  }
  if (name === 'drive') {
    const bend = MathUtils.smoothstep(Math.max(x - 60, -x - 48), 0, 30)
    view.azimuth -= 0.58 * bend
    view.elevation += 0.46 * bend
  }
  view.azimuth += yaw
  view.target.applyAxisAngle(up, yaw).y += bridge.waterY - patrol.waterline
  return view
}

// Одинаковая граница для слежения, орбиты, начала и конца перелёта.
export function riverEye(eye: Vector3, x: number, z: number, orbit = false) {
  x += eye.x
  const local = z + eye.z
  const safe = bankWidth(x, Math.sign(local)) - 1.55
  const off = Math.max(0, Math.abs(local) - safe) * Math.sign(local)
  eye.z -= off * (1 - MathUtils.smoothstep(eye.y, -1.7, 0.3))
  if (orbit && x > bridge.minX - 5 && x < bridge.maxX + 5) eye.y = Math.min(eye.y, -2.14)
  if (local > 9.6 && x > 37 && x < 59)
    eye.y = Math.max(eye.y, -4.55 + 5 * MathUtils.smoothstep(local, 14, 22))
}
