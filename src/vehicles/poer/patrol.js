import { Group, PointLight } from 'three'
import { wheelNodes } from '../wheels.ts'
import { steeringWheel } from './steering.ts'
import { signals } from './signals.js'
import { pickupRig } from './rig.js'

export function createPatrol(truck, chassis) {
  const scene = truck.scene
  wheelNodes(scene, chassis)
  const wheels = ['FL', 'FR'].map((t) => scene.getObjectByName('Steering_' + t))
  const turnWheel = steeringWheel(scene)
  const rig = pickupRig(truck, chassis.radius)
  const lights = new Group()
  lights.visible = false
  function mount(root) {
    scene.traverse((o) => {
      if (!o.isMesh) return
      o.castShadow = !o.material.transparent && !/LED_|Flash|HeadlightsOn/.test(o.name)
      o.receiveShadow = !o.material.transparent
      for (const tex of [o.material.map, o.material.normalMap, o.material.emissiveMap])
        if (tex) tex.anisotropy = 8
    })
    const removeSignals = signals(scene)
    for (const x of [-0.62, 0.62]) {
      const spot = new PointLight('#deeeff', 0.46, 1.24)
      spot.position.set(x, 1.02, -2.36)
      lights.add(spot)
    }
    root.add(lights)
    return () => {
      lights.removeFromParent()
      lights.clear()
      removeSignals()
    }
  }
  return {
    ...rig,
    step(dt, active) {
      lights.visible = !!active.lights
      const moving = rig.step(dt, active)
      turnWheel(wheels[0].rotation.y)
      return moving
    },
    mount,
    steer(angle) {
      turnWheel(angle)
      for (const wheel of wheels) wheel.rotation.y = angle
    },
  }
}
