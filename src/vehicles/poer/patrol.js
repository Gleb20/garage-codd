import { signals } from './signals'
import { pickupRig } from './rig'

export function createPatrol(truck) {
  const scene = truck.scene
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
    ...pickupRig(truck),
    mount,
    steer(angle) {
      for (const wheel of wheels) wheel.rotation.y = angle
    },
  }
}
