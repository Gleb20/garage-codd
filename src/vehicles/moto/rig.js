import { Vector3, Quaternion } from 'three'
import { equipmentRig } from '../equipmentRig.js'

const roles = {
  LeftBox: 'left',
  LeftLid: 'left',
  LeftGear: 'safety',
  RightBox: 'right',
  RightLid: 'right',
  RightGear: 'starter',
  TopBox: 'top',
  TopLid: 'top',
  TopGear: 'aid',
  Cockpit: 'dash',
  SteeringWheel: 'dash',
  Beam: 'lightbar',
  Recorder: 'recorder',
  Engine: 'motor',
}
export function actionFor(obj) {
  if (obj.isSprite) return
  for (let o = obj; o; o = o.parent) if (Object.hasOwn(roles, o.name)) return roles[o.name]
}
export function motoRig(model, chassis) {
  const rig = equipmentRig(
    model,
    chassis,
    { LeftCase: 'left', RightCase: 'right', TopCase: 'top', Beacons: 'lightbar' },
    { safety: 'left', starter: 'right', aid: 'top' },
    { x: [0.221], y: 0.887, z: -0.65, halfDepth: 0.01 },
  )
  const get = (name) => model.scene.getObjectByName(name)
  const frame = get('Frame'),
    steering = get('SteeringWheel'),
    stand = get('Stand'),
    arm = get('Swingarm'),
    fork = get('Fork')
  const front = get('Steering_FX'),
    back = get('Steering_RX')
  const stem = front.position.clone(),
    rear = back.position.clone().sub(arm.position)
  const travel = new Vector3(0, 1, steering.userData.axis[2])
  const q = new Quaternion(),
    axis = new Vector3(),
    p = new Vector3(),
    direction = new Vector3()
  const { radius: r, section: b } = get('WheelSpin_FX').userData
  const { radius: R, section: B } = get('WheelSpin_RX').userData
  let previous = 0,
    pitch = 0,
    roll = 0
  return {
    ...rig,
    riderFrame: frame,
    support(visibility) {
      stand.rotation.x = -1.38 * Math.min(1, visibility * 1.35)
    },
    steer(turn, speed = 0, dt = 0) {
      const acceleration = dt ? (speed - previous) / dt : 0
      previous = speed
      const blend = 1 - Math.exp(-dt * 12)
      const lean = Math.atan((speed * speed * Math.tan(turn)) / (9.81 * chassis.wheelbase))
      roll += (Math.max(-0.49, Math.min(0.49, lean)) - roll) * blend
      pitch += (Math.max(-0.023, Math.min(0.015, acceleration * 0.004)) - pitch) * blend
      if (!speed) roll = pitch = 0
      frame.rotation.set(pitch, 0, roll, 'ZXY')
      steering.quaternion.setFromAxisAngle(
        direction.fromArray(steering.userData.axis).normalize(),
        turn,
      )
      // Опорная высота круглого сечения шины. Поворот руля меняет наклон передней оси.
      q.multiplyQuaternions(frame.quaternion, steering.quaternion)
      axis.set(1, 0, 0).applyQuaternion(q)
      const h = b + (r - b) * Math.hypot(axis.x, axis.z)
      p.copy(stem)
        .applyQuaternion(steering.quaternion)
        .add(steering.position)
        .applyQuaternion(frame.quaternion)
      const stroke = (h - p.y) / direction.copy(travel).applyQuaternion(q).y
      front.position.copy(stem).addScaledVector(travel, stroke)
      fork.position.copy(front.position)
      // Маятник вращается на неподвижном пальце, задняя ось идёт по дуге.
      const y =
        (B + (R - B) * Math.cos(roll)) / Math.cos(roll) -
        p.copy(arm.position).applyAxisAngle(axis.set(1, 0, 0), pitch).y
      arm.rotation.x = Math.atan2(rear.y, rear.z) - Math.asin(y / rear.length()) - pitch
      back.position.copy(rear).applyQuaternion(arm.quaternion).add(arm.position)
    },
  }
}
