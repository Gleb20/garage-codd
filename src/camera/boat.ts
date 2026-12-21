import { MathUtils, Vector3 } from 'three'
import { bridge, bankWidth } from '../world/river.ts'
import { trackingView } from './mooring.ts'
import { patrol } from '../simulation/patrol.ts'
import { frameView, type Views } from './views.ts'

const up = new Vector3(0, 1, 0)
export const inCabin = (name: string) => ['helm', 'saloon', 'seat'].includes(name)

export const narrowRiverView = (aspect: number) => 1 - MathUtils.smoothstep(aspect, 1.18, 1.52)

export function boatView(
  name: string,
  views: Views,
  size: { width: number; height: number },
  yaw: number,
  opening?: { top: number; bottom: number },
  x = 0,
) {
  if (name === 'bow' || name === 'span') return trackingView(size, name === 'bow')
  const view = frameView(name, views, size, 1, 0, opening)
  const interior = inCabin(name)
  const limit = interior ? (name === 'helm' ? 1.04 : 1.13) : name === 'drive' ? 14.8 : 15
  if (view.radius > limit) {
    const span = Math.tan((view.fov * Math.PI) / 360) * view.radius
    view.fov = Math.min(interior ? 106 : 91, (Math.atan(span / limit) * 360) / Math.PI)
    view.radius = limit
  }
  const bend = MathUtils.smoothstep(-x - 48, 0, 30)
  if (name === 'drive') {
    view.azimuth -= 0.58 * bend
    view.elevation += 0.46 * bend
  }
  // В перспективе ближняя корма занимает больше места. Поворачиваем
  // взгляд вокруг глаза, сохраняя траекторию камеры между устоями.
  const aspect = size.width / size.height
  const portrait = narrowRiverView(aspect)
  if (portrait && (name === 'drive' || name === 'home')) {
    const shift = portrait * (name === 'home' ? -0.75 : 1.28 - 0.56 * bend)
    view.radius = Math.max(view.radius, 13.5)
    const horizontal = view.radius * Math.cos(view.elevation)
    view.target.x += shift * Math.cos(view.azimuth)
    view.target.z -= shift * Math.sin(view.azimuth)
    view.azimuth -= Math.atan2(shift, horizontal)
    view.elevation = Math.atan2(
      view.radius * Math.sin(view.elevation),
      Math.hypot(horizontal, shift),
    )
    view.radius = Math.hypot(view.radius, shift)
    const width = views[name].width + (name === 'drive' ? 2.85 * bend : 0)
    view.fov = Math.max(
      view.fov,
      MathUtils.radToDeg(2 * Math.atan(width / (2 * aspect * view.radius))),
    )
  }
  view.azimuth += yaw
  view.target.applyAxisAngle(up, yaw).y += bridge.waterY - patrol.waterline
  return view
}

// Одинаковая граница для слежения, орбиты, начала и конца перелёта.
export function riverEye(eye: Vector3, x: number, z: number, orbit = false) {
  x += eye.x
  const local = z + eye.z
  // За 20 м плавно подводим исходную орбиту под балки. Последние
  // пять метров до края и весь пролёт остаются под жёстким потолком.
  if (orbit && eye.y > -2.14) {
    const clearance = Math.max(bridge.minX - x, x - bridge.maxX)
    eye.y = MathUtils.lerp(-2.14, eye.y, MathUtils.smoothstep(clearance, 5, 25))
  }
  if (local > 9.6 && x > 37 && x < 59)
    eye.y = Math.max(eye.y, -4.55 + 5 * MathUtils.smoothstep(local, 14, 22))
  // Проверяем берег на высоте этого же кадра, включая спуск под мост.
  const safe = bankWidth(x, Math.sign(local)) - 1.55
  const off = Math.max(0, Math.abs(local) - safe) * Math.sign(local)
  eye.z -= off * (1 - MathUtils.smoothstep(eye.y, orbit ? -0.25 : -1.7, orbit ? 1.75 : 0.3))
}
