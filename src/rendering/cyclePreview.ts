import type { PerspectiveCamera } from 'three'
import { cycleDuration, cycleView, rideStart } from '../camera/cycle.ts'

// Диагностический просмотр без подмены транспорта или симуляции МКАД.
export function cyclePreview(
  camera: PerspectiveCamera,
  route: { update: (s: number, x: number) => void },
  movie: boolean,
) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  let time = reduced.matches ? rideStart - 3 : 0
  function seek(seconds: number) {
    time = Math.max(0, Math.min(seconds, cycleDuration))
    const pose = cycleView(time, camera.aspect)
    route.update(pose.road.s, pose.road.x)
    camera.position.copy(pose.eye)
    camera.lookAt(pose.aim)
    camera.fov = pose.fov
    camera.clearViewOffset()
    camera.updateMatrixWorld()
    return pose
  }
  seek(time)
  return {
    duration: cycleDuration,
    seek,
    get time() {
      return time
    },
    frame(dt: number) {
      if (!movie && !reduced.matches) time = (time + dt) % cycleDuration
      seek(time)
    },
  }
}
