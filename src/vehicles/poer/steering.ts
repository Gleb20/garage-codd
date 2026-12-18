import { Vector3, type Group } from 'three'

// Ось обода и коэффициент поворота общие с клипом Steering в GLB.
export function steeringWheel(scene: Group) {
  const wheel = scene.getObjectByName('SteeringWheel')
  if (!wheel?.userData.axis || !wheel.userData.ratio) throw Error('Нет привода руля Poer')
  const axis = new Vector3().fromArray(wheel.userData.axis).normalize()
  wheel.userData.gripTilt = -Math.atan2(axis.y, axis.z)
  return (angle: number) => wheel.quaternion.setFromAxisAngle(axis, wheel.userData.ratio * angle)
}
