import { pierDemo } from '../camera/pier.ts'
import type { PerspectiveCamera } from 'three'
import { wakeDemo, wakeDuration, wakeStill } from '../camera/wake.ts'
import type { createWake } from '../world/wake.ts'
import { cycleDuration, cycleView, rideStart } from '../camera/cycle.ts'
import { riverDuration, riverStill, riverView, riverPose } from '../camera/river.ts'

// Диагностический просмотр без подмены транспорта или симуляции МКАД.
export function routePreview(
  camera: PerspectiveCamera,
  route: {
    wake?: ReturnType<typeof createWake>
    update: (s: number, x: number, speed: number, station: undefined, time: number) => void
  },
  movie: boolean,
  tour: 'cycle' | 'river' | 'wake' | 'pier',
) {
  const demo = tour === 'wake' && route.wake ? wakeDemo(route.wake) : undefined
  const pier = tour === 'pier' && route.wake ? pierDemo(route.wake) : undefined
  const [duration, still, view] = pier
    ? ([pier.duration, pier.still, pier.view] as const)
    : demo
      ? ([wakeDuration, wakeStill, demo.view] as const)
      : tour === 'river'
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
    stern: pier?.stern ?? demo?.stern,
    boat: pier?.boat,
    arrive: pier?.arrive,
    depart: pier?.depart,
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
