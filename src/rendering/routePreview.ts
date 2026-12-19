import type { PerspectiveCamera } from 'three'
import { cycleDuration, cycleView, rideStart } from '../camera/cycle.ts'
import { riverDuration, riverStill, riverView, riverPose } from '../camera/river.ts'

// Диагностический просмотр без подмены транспорта или симуляции МКАД.
export function routePreview(
  camera: PerspectiveCamera,
  route: {
    update: (s: number, x: number, speed: number, station: undefined, time: number) => void
  },
  movie: boolean,
  tour: 'cycle' | 'river',
) {
  const [duration, still, view] =
    tour === 'river'
      ? ([riverDuration, riverStill, riverView] as const)
      : ([cycleDuration, rideStart - 3, cycleView] as const)
  const buffer = riverPose()
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  let time = reduced.matches ? still : 0
  function seek(seconds: number) {
    time = Math.max(0, Math.min(seconds, duration))
    const pose = view(time, camera.aspect, buffer)
    route.update(pose.road.s, pose.road.x, 0, undefined, time)
    camera.position.copy(pose.eye)
    camera.lookAt(pose.aim)
    camera.fov = pose.fov
    camera.clearViewOffset()
    camera.updateMatrixWorld()
    return pose
  }
  seek(time)
  return {
    duration,
    seek,
    get time() {
      return time
    },
    frame(dt: number) {
      if (!movie && !reduced.matches) time = (time + dt) % duration
      seek(time)
    },
  }
}
