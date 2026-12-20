import { MathUtils, Vector3 } from 'three'
import { boatView, riverEye } from './boat.ts'
import { bridge } from '../world/river.ts'
import type { Vehicle } from '../vehicles/types.ts'
import type { roadState } from '../simulation/journey.ts'

// Заходим по оси кормового кожуха. Фокусное расстояние ограничено
// и по ширине, и по высоте, включая поворот телефона внутри пролёта.
export function sternView(
  size: { width: number; height: number },
  boat: Vehicle,
  road: ReturnType<typeof roadState>,
  blend: number,
) {
  const view = boatView('drive', boat.views, size, road.yaw, undefined, road.x)
  const eye = new Vector3()
    .setFromSphericalCoords(view.radius, Math.PI / 2 - view.elevation, view.azimuth)
    .add(view.target)
  riverEye(eye, road.x, bridge.s - road.s, true)
  const local = (y: number, z: number) =>
    new Vector3(0, y, z).applyQuaternion(boat.root.quaternion).add(boat.root.position)
  const aim = view.target.lerp(local(1.6, 3.1), blend)
  eye.lerp(local(2.7, 3.64), blend)
  const fov = MathUtils.radToDeg(2 * Math.atan(Math.min(0.25, (0.37 * size.height) / size.width)))
  return { eye, aim, fov: MathUtils.lerp(view.fov, fov, blend), shift: view.offset * (1 - blend) }
}
