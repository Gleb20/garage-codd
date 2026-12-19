import { equipmentRig } from '../equipmentRig.js'
export function moskvichRig(model, chassis) {
  return equipmentRig(
    model,
    chassis,
    { ChargeDoor: 'charge', Liftgate: 'cargo', Beacons: 'lightbar' },
    { socket: 'charge', kit: 'cargo' },
    { x: [0.18, 0.363], y: 1.77, z: 0.592, halfDepth: 0.125 },
  )
}

const roles = {
  Charge: 'charge',
  Socket: 'socket',
  Lift: 'cargo',
  RescueKit: 'kit',
  Cameras: 'cameras',
  Beam: 'lightbar',
  Windows: 'cabin',
  Cabin: 'cabin',
  Displays: 'cabin',
}
export function actionFor(obj) {
  if (obj.isSprite) return
  for (let o = obj; o; o = o.parent) if (Object.hasOwn(roles, o.name)) return roles[o.name]
}
