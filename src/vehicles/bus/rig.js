import { equipmentRig } from '../equipmentRig.js'

export const drives = {
  EntryDoor: 'entry',
  MiddleDoor: 'middle',
  Beacons: 'lightbar',
  MastLift: 'mast',
}
const roles = {
  Entry: 'entry',
  EntryShaft: 'entry',
  EntryStairs: 'entry',
  Middle: 'middle',
  MiddleShaft: 'middle',
  MiddleStairs: 'middle',
  Cockpit: 'cabin',
  Windscreen: 'cabin',
  SteeringWheel: 'cabin',
  Beam: 'lightbar',
  Thermal: 'thermal',
  Survey: 'survey',
  Mast: 'mast',
  Camera: 'camera',
  Canopy: 'canopy',
  Desks: 'desks',
  Network: 'network',
  Meeting: 'meeting',
  Wall: 'wall',
  Office: 'office',
}
export function actionFor(obj) {
  if (obj.isSprite) return
  for (let o = obj; o; o = o.parent) if (Object.hasOwn(roles, o.name)) return roles[o.name]
}
export function busRig(model, chassis) {
  const rig = equipmentRig(
    model,
    chassis,
    drives,
    {
      cabin: 'entry',
      desks: 'entry',
      office: 'middle',
      network: 'middle',
      meeting: 'middle',
      wall: 'middle',
      camera: 'mast',
    },
    { x: [0.369, 0.478, 0.56], y: 3.824, z: -6.504, halfDepth: 0.224 },
  )
  const tags = ['TL', 'TR'].map((side) => model.scene.getObjectByName('Steering_' + side))
  // Окна обоих бортов собраны в один меш. Дальняя стенка не должна
  // рисоваться поверх ближней там, где за ней нет мебели.
  model.scene.traverse(({ material }) => {
    if (material?.name === 'Privacy glass') material.depthWrite = true
  })
  return {
    ...rig,
    steer(a) {
      rig.steer(a)
      for (const hub of tags) hub.rotation.y = -Math.atan((Math.tan(a) * 1.47) / chassis.wheelbase)
    },
  }
}
