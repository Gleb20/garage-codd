import { BufferAttribute, Color } from 'three'
import { equipmentRig } from '../equipmentRig.js'

// PVC_SILVER общий с белой балкой и оптикой. У кузова оставляем штатные
// шероховатость 0,6 и металличность 0,5, тонируем три отдельных острова.
function satinTrim(scene) {
  const mesh = scene
    .getObjectByName('Body')
    .children.find((o) => o.material?.name === 'PVC_SILVER.001')
  if (!mesh || mesh.material.vertexColors) return
  const { position } = mesh.geometry.attributes
  const color = new BufferAttribute(new Uint8Array(position.count * 3).fill(255), 3, true)
  const silver = new Color(0x9ba3ab)
  for (let i = 0; i < position.count; i++) {
    const y = position.getY(i)
    const rail = y > 1.48
    const bumper = y < 0.5 && position.getZ(i) > 1.7
    if (rail || bumper) color.setXYZ(i, silver.r, silver.g, silver.b)
  }
  mesh.geometry.setAttribute('color', color)
  mesh.material = mesh.material.clone()
  mesh.material.vertexColors = true
}

export function moskvichRig(model, chassis) {
  satinTrim(model.scene)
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
