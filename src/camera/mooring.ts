import { MathUtils, Vector3 } from 'three'
import { bridge } from '../world/river.ts'
import type { Vehicle } from '../vehicles/types.ts'

// Сопровождение с носа. Камера уже опередила судно, смотрит строго
// против хода. До и после раскрытия границы кадра совпадают с обычной орбитой.
export function trackingView({ width, height }: { width: number; height: number }) {
  const radius = 13
  const elevation = 0.11
  const target = new Vector3(0, bridge.waterY + 1.58, 0.15)
  const fov = MathUtils.radToDeg(2 * Math.atan(Math.max(0.29, (0.176 * height) / width)))
  return {
    radius,
    elevation,
    azimuth: Math.PI / 2,
    target,
    fov,
    offset: 0.045,
  }
}

export const tracking = 2.45
// При пересадке достаточно вывести мост за спину камеры и дать
// закончиться смещению фона. Наезд на палубу нужен только у пирса.
export const bridgeCut = tracking + 0.18
export const bridgeLead = bridgeCut + 0.24
export const closed = tracking + 1.35
const open = closed + 0.12
export const reveal = open + 1.25

export function bowShot(size: { width: number; height: number }, boat: Vehicle, time: number) {
  const view = trackingView(size)
  view.azimuth = boat.root.rotation.y + Math.PI
  view.target.applyAxisAngle(new Vector3(0, 1, 0), view.azimuth - Math.PI / 2)
  const eye = new Vector3()
    .setFromSphericalCoords(view.radius, Math.PI / 2 - view.elevation, view.azimuth)
    .add(view.target)
  // Во время смены привязки в кадре только носовая палуба. Следуем
  // за качкой, иначе на краях особенно широких кадров приоткрывается фон.
  const blend =
    MathUtils.smootherstep(time, tracking, closed) *
    (1 - MathUtils.smootherstep(time, open, reveal))
  const local = (y: number, z: number) =>
    new Vector3(0, y, z).applyQuaternion(boat.root.quaternion).add(boat.root.position)
  const aim = view.target.lerp(local(2.1, -3.45), blend)
  eye.lerp(local(3.35, -6.5), blend)
  const fov = MathUtils.radToDeg(2 * Math.atan(Math.min(0.245, (0.246 * size.height) / size.width)))
  return { eye, aim, fov: MathUtils.lerp(view.fov, fov, blend), shift: view.offset * (1 - blend) }
}
