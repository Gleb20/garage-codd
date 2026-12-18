import { wheelNodes } from '../wheels.ts'
import { signals } from './signals.js'
import { pickupRig } from './rig.js'

export function createPatrol(truck, chassis) {
  const scene = truck.scene
  wheelNodes(scene, chassis)
  const wheels = ['FL', 'FR'].map((t) => scene.getObjectByName('Steering_' + t))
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
  return {
    ...pickupRig(truck, chassis.radius),
    mount,
    steer(angle) {
      for (const wheel of wheels) wheel.rotation.y = angle
    },
  }
}
