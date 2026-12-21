import { equipmentRig } from '../equipmentRig.js'
import { fenders } from './fenders.js'
import { flag } from './flag.js'

const roles = {
  Skipper: 'seat',
  Rescue: 'rescue',
  Projector: 'search',
  Radar: 'radar',
  WiperPort: 'wipers',
  WiperStarboard: 'wipers',
  Windshield: 'wipers',
  Sidelights: 'navigation',
  Console: 'helm',
  Windows: 'helm',
  SteeringWheel: 'helm',
  Cover: 'jet',
  Jet: 'jet',
  Saloon: 'saloon',
}
export function actionFor(obj, hit) {
  for (let o = obj; o; o = o.parent)
    if (Object.hasOwn(roles, o.name)) {
      if (hit && o.name === 'Windows') {
        const { x, z } = o.worldToLocal(hit.clone())
        if (z > -0.32) return 'seat'
        if (x < 0 && z > -1.9) return 'saloon'
      }
      return roles[o.name]
    }
}
export function katerRig(model, chassis) {
  const rig = equipmentRig(model, chassis, { Sweep: 'wipers', Search: 'search' }, {})
  // Выход движителя под кормовой площадкой. Верх узла в GLB на 0,729 м,
  // ватерлиния на 0,55 м. Опускаем только блок с его опорами, низ остаётся выше киля.
  model.scene.getObjectByName('Jet').position.y = -0.19
  const moveFenders = fenders(model.scene)
  const cloth = flag(model.scene)
  const navigation = new Set(),
    screens = new Set(),
    lens = new Set()
  model.scene.traverse((o) => {
    if (!o.isMesh) return
    if (['Port', 'Starboard', 'White'].includes(o.material.name)) navigation.add(o.material)
    if (o.material.name === 'Screen') screens.add(o.material)
    if (o.material.name === 'Lens') lens.add(o.material)
  })
  let underway = false
  let power = 0.65
  function lights() {
    for (const m of navigation) m.emissive.copy(m.color).multiplyScalar(underway ? power : 0)
  }
  return {
    ...rig,
    mount: cloth.mount,
    setVoyage(pose, stow, reduced) {
      moveFenders(stow)
      cloth.update(pose, reduced)
      const running = pose.phase !== 'park'
      if (underway !== running) {
        underway = running
        lights()
      }
    },
    setNight(on, instruments = on) {
      power = 0.65 + 2.75 * on
      lights()
      for (const m of screens) m.emissive.copy(m.color).multiplyScalar(instruments)
    },
    step(dt, active) {
      const moving = rig.step(dt, active)
      const glow = Math.min(1, rig.clips.Search.t * 4)
      for (const m of lens) m.emissive.setRGB(3 * glow, 2.85 * glow, 2.35 * glow)
      return moving
    },
  }
}
