import { wheelNodes } from '../wheels.ts'
import { steeringWheel } from './steering.ts'
import { signals } from './signals.js'
import { pickupRig } from './rig.js'

export function createPatrol(truck, chassis) {
  const scene = truck.scene
  wheelNodes(scene, chassis)
  const turnWheel = steeringWheel(scene)
  const rig = pickupRig(truck, chassis.radius)
  function mount() {
    scene.traverse((o) => {
      if (!o.isMesh) return
      o.castShadow = !o.material.transparent && !/LED_|Flash|HeadlightsOn/.test(o.name)
      o.receiveShadow = !o.material.transparent
      for (const tex of [o.material.map, o.material.normalMap, o.material.emissiveMap])
        if (tex) tex.anisotropy = 8
    })
    return signals(scene)
  }
  const wheels = ['FL', 'FR'].map((t) => scene.getObjectByName('Steering_' + t))
  return {
    ...rig,
    mount,
    steer(angle) {
      turnWheel(angle)
      for (const wheel of wheels) wheel.rotation.y = angle
    },
  }
}
