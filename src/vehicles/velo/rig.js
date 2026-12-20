import { Vector3, Quaternion } from 'three'
import { equipmentRig } from '../equipmentRig.js'

const roles = {
  Case: 'case',
  CaseLid: 'case',
  Kit: 'kit',
  Battery: 'battery',
  Crank: 'driveUnit',
  Derailleur: 'driveUnit',
  Cassette: 'driveUnit',
  Chain: 'driveUnit',
  Controls: 'controls',
  SteeringWheel: 'controls',
  Fork: 'fork',
  FrontLamp: 'fork',
  Bags: 'bags',
  Kickstand: 'support',
}
export function actionFor(obj) {
  if (obj.isSprite) return
  for (let o = obj; o; o = o.parent) if (Object.hasOwn(roles, o.name)) return roles[o.name]
}

export function veloRig(model, chassis) {
  const base = equipmentRig(model, chassis, { OpenCase: 'case' }, { kit: 'case' })
  const get = (name) => model.scene.getObjectByName(name)
  const frame = get('Frame'),
    fork = get('SteeringWheel'),
    front = get('Steering_FX')
  const stand = get('Kickstand'),
    crank = get('Crank'),
    cassette = get('Cassette')
  const axles = ['L', 'R'].map((s) => get('PedalAxle_' + s))
  const rollers = [get('Guide'), get('Tension')]
  const lamps = [get('FrontLamp').material, get('TailLamp').material]
  const { section, radius } = get('WheelSpin_FX').userData
  const links = get('Chain').material
  const stem = front.position.clone(),
    q = new Quaternion(),
    p = new Vector3()
  const slide = new Vector3(0, 1, 0.36),
    direction = new Vector3()
  let pedalling = true,
    lean = 0,
    previous = 0
  function phase(angle) {
    crank.rotation.x = angle
    for (const a of axles) a.rotation.x = -angle
    cassette.rotation.x = angle * 2.5
    for (const r of rollers) r.rotation.x = angle * 4
    // Положительный U вдоль цепи от каретки к кассете по верхней ветви.
    const shift = ((-angle * 40) / (2 * Math.PI)) % 1
    for (const map of [links.map, links.normalMap, links.roughnessMap, links.aoMap])
      if (map) map.offset.x = shift
  }
  return {
    ...base,
    riderFrame: frame,
    mount: undefined,
    support(visibility) {
      stand.rotation.x = -1.6 * visibility
    },
    setNight(on) {
      lamps.forEach((lamp, i) =>
        lamp.emissive.setHex(i ? 0xff0501 : 0xfff6df).multiplyScalar(2.4 * on),
      )
    },
    steer(angle, speed = 6, dt = 0) {
      fork.quaternion.setFromAxisAngle(direction.copy(slide).normalize(), angle)
      // Обгонная муфта. Последние метры накатом.
      pedalling = speed > 2.6 || (speed > 0 && speed >= previous)
      previous = speed
      const target = Math.atan((speed * speed * Math.tan(angle)) / (9.81 * chassis.wheelbase))
      lean = speed
        ? lean +
          (Math.max(-0.245, Math.min(0.245, target)) - lean) * (dt ? 1 - Math.exp(-dt * 11) : 1)
        : 0
      frame.rotation.z = lean
      frame.position.y = section * (1 - Math.cos(lean))
      q.multiplyQuaternions(frame.quaternion, fork.quaternion)
      direction.set(1, 0, 0).applyQuaternion(q)
      const level = section + (radius - section) * Math.hypot(direction.x, direction.z)
      p.copy(stem)
        .applyQuaternion(fork.quaternion)
        .add(fork.position)
        .applyQuaternion(frame.quaternion)
      const stroke = (level - p.y - frame.position.y) / direction.copy(slide).applyQuaternion(q).y
      front.position.copy(stem).addScaledVector(slide, stroke)
    },
    roll(metres) {
      base.roll(metres)
      if (pedalling) phase(crank.rotation.x - metres / (radius * 2.5))
    },
    resetSpin() {
      base.resetSpin()
      phase(0)
    },
  }
}
