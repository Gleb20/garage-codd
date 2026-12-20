import {
  Bone,
  EqualDepth,
  Group,
  Matrix4,
  MeshBasicMaterial,
  type Object3D,
  Quaternion,
  ShaderMaterial,
  Skeleton,
  SkinnedMesh,
  Vector3,
} from 'three'
import { mannequin, type Headwear } from './form.ts'
import { bicycleContacts } from './bicycle.ts'

type Point = readonly [number, number, number]
export interface Seat {
  hip: Point
  scale: number
  lean?: number
  straddle?: { hipOffset: number; kneePole: number }
  hat: Headwear
  leftFoot: Point
  rightFoot: Point
  leftHand: Point
  rightHand: Point
}

const up = new Vector3(0, 1, 0)
const identity = new Quaternion()

// Все расчёты в локальных координатах посадки. Для двух звеньев известной
// длины положение локтя/колена задаёт пересечение сфер и плоскость сгиба.
function chain(upper: Bone, lower: Bone, end: Bone, a: number, b: number, pole: Vector3) {
  const axis = new Vector3(),
    joint = new Vector3(),
    dir = new Vector3()
  const rotation = new Quaternion(),
    inverse = new Quaternion()
  lower.position.y = a
  return (origin: Vector3, target: Vector3, angle: Quaternion, frame: Quaternion) => {
    axis.subVectors(target, origin)
    const length = axis.length()
    axis.normalize()
    const along = (length * length + a * a - b * b) / (2 * length)
    const bend = Math.sqrt(Math.max(0, a * a - along * along))
    joint
      .copy(pole)
      .addScaledVector(axis, -pole.dot(axis))
      .setLength(bend)
      .addScaledVector(axis, along)
    rotation.setFromUnitVectors(up, dir.copy(joint).normalize())
    upper.quaternion.copy(frame).invert().multiply(rotation)
    inverse.copy(rotation).invert()
    dir.subVectors(target, origin).sub(joint)
    rotation.setFromUnitVectors(up, dir.normalize())
    lower.quaternion.multiplyQuaternions(inverse, rotation)
    end.quaternion.copy(rotation).invert().multiply(angle)
  }
}

function surface() {
  return new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthFunc: EqualDepth,
    uniforms: { fade: { value: 1 }, light: { value: 1 } },
    vertexShader: `
      #include <common>
      #include <skinning_pars_vertex>
      attribute float tone;
      varying vec3 n,eye;
      varying float tint;
      void main(){
        #include <beginnormal_vertex>
        #include <skinbase_vertex>
        #include <skinnormal_vertex>
        #include <begin_vertex>
        #include <skinning_vertex>
        #include <project_vertex>
        n=normalMatrix*objectNormal;
        eye=-mvPosition.xyz;
        tint=tone;
      }`,
    fragmentShader: `
      varying vec3 n,eye;
      varying float tint;
      uniform float fade,light;
      void main(){
        vec3 N=normalize(n), V=normalize(eye);
        float edge=pow(1.-clamp(dot(N,V),0.,1.),2.6);
        float key=dot(N,normalize(vec3(-.44,.78,.45)));
        float shine=pow(max(0.,dot(N,normalize(V+vec3(-.44,.78,.45)))),22.);
        vec3 mint=mix(vec3(.014,.31,.069),vec3(.27,1.12,.34),.5+.5*key);
        vec3 rgb=mint*tint+vec3(.51,1.06,.59)*(edge*1.9+shine*.31);
        gl_FragColor=vec4(rgb*light,fade*(.69+.25*edge));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
}

export function createCrew(seat: Seat, gripTilt = 0, frame?: Object3D) {
  const contacts = seat.hat === 'bicycle' && frame ? bicycleContacts(frame) : undefined
  const gripFrame = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), gripTilt)
  const wrist = new Quaternion()
  const { bones, geometry, hips, chest, head, limbs } = mannequin(seat.hat)
  const root = new Group()
  root.name = 'Driver'
  root.position.fromArray(seat.hip)
  root.scale.setScalar(seat.scale)
  // Общая сетка и скелет. Сначала записываем глубину передней поверхности,
  // затем один полупрозрачный слой до стекла, без накопления цвета в суставах.
  const skeleton = new Skeleton(bones)
  const depth = new MeshBasicMaterial({ transparent: true, colorWrite: false })
  const color = surface()
  for (const material of [depth, color]) {
    const mesh = new SkinnedMesh(geometry, material)
    mesh.bind(skeleton, new Matrix4())
    mesh.renderOrder = material === depth ? -2 : -1
    mesh.raycast = () => {}
    mesh.frustumCulled = false
    root.add(mesh)
  }
  root.add(hips)
  chest.rotation.x = seat.lean ?? 0.14
  const motorcycle = seat.hat === 'motorcycle'
  head.position.set(0, motorcycle ? 0.642 : 0.655, motorcycle ? -0.066 : -0.053)
  head.rotation.x = -chest.rotation.x
  const toLocal = (point: Point) =>
    new Vector3(...point).sub(root.position).divideScalar(seat.scale)
  const left = toLocal(seat.leftHand),
    rightGrip = toLocal(seat.rightHand)
  const center = left.clone().lerp(rightGrip, 0.5)
  const controls = limbs.map(({ side, arm, elbow, hand, hip, knee, foot }) => {
    const grip = (side < 0 ? left : rightGrip).sub(center)
    const support = toLocal(side < 0 ? seat.leftFoot : seat.rightFoot)
    const shoulder = new Vector3(side * 0.176, 0.466, 0)
    const origin = new Vector3(),
      target = new Vector3()
    const pole = new Vector3()
    const armIK = chain(arm, elbow, hand, 0.285, 0.318, pole)
    const legIK = chain(
      hip,
      knee,
      foot,
      0.39,
      0.38,
      new Vector3(side * (seat.straddle?.kneePole ?? 0.07), 0.45, -1),
    )
    hip.position.set(side * (seat.straddle?.hipOffset ?? 0.096), 0, 0)
    hand.position.y = 0.318
    const back = new Quaternion()
    function reachGrip(point: Vector3, q: Quaternion) {
      origin.copy(shoulder).applyQuaternion(chest.quaternion)
      // Вынос плеча за дальней точкой обода без удлинения предплечья.
      const reach = point.distanceTo(origin)
      if (reach > 0.59) origin.lerp(point, 1 - 0.59 / reach)
      arm.position.copy(origin).applyQuaternion(back.copy(chest.quaternion).invert())
      armIK(origin, point, q, chest.quaternion)
    }
    const ankle = new Vector3()
    function reachPedal(point: Vector3, q: Quaternion) {
      ankle.set(0, 0.076, 0.095).applyQuaternion(q).add(point)
      legIK(hip.position, ankle, q, identity)
      foot.position.set(0, 0.38, 0)
      foot.position.add(origin.set(0, -0.076, -0.095).applyQuaternion(foot.quaternion))
    }
    return {
      turn(q: Quaternion) {
        target.copy(grip).applyQuaternion(q).add(center)
        // После четверти оборота ведём верхнюю руку над нижней.
        // Знак берём из непрерывного кватерниона колонки, включая проход через π.
        const cross = Math.max(0, 1 - 2 * q.w * q.w)
        const high = (q.y + q.z) * side > 0 ? cross : 0
        if (motorcycle) pole.set(side * 0.76, -0.55, 0.86)
        else pole.set(side * (0.56 + 0.64 * high), -1 + 1.95 * high, 0.42 - 0.35 * high)
        reachGrip(target, wrist)
      },
      pedal(angle: number, radius: number) {
        target.copy(support)
        target.y += side * radius * Math.cos(angle)
        target.z -= side * radius * Math.sin(angle)
        reachPedal(target, identity)
      },
      ride(contact: ReturnType<typeof bicycleContacts>[number]) {
        pole.set(side * 0.57, -0.32, 0.82)
        reachGrip(contact.grip.position, contact.grip.rotation)
        reachPedal(contact.pedal.position, contact.pedal.rotation)
      },
    }
  })
  const previous = new Quaternion()
  let posed = false
  function turn(q: Quaternion) {
    // Крен изменяется и при неподвижных рукоятках. Голову обновляем
    // до пропуска повторного IK, в системе наклоняющейся рамы.
    if (motorcycle && frame) {
      head.quaternion.copy(chest.quaternion).invert()
      head.rotateZ(-0.46 * frame.rotation.z)
      head.rotateX(-0.068 - 0.32 * frame.rotation.x)
    }
    if (posed && previous.equals(q)) return
    posed = true
    previous.copy(q)
    wrist.multiplyQuaternions(q, gripFrame)
    for (const limb of controls) limb.turn(q)
  }
  function pedal(angle: number, radius: number) {
    for (const limb of controls) limb.pedal(angle, radius / seat.scale)
  }
  function ride(speed: number) {
    if (!contacts) return
    for (const { grip, pedal } of contacts) {
      grip.read(root)
      pedal.read(root)
    }
    // Каждому нажиму соответствует небольшой перенос веса. Корпус следует
    // фактической фазе шатунов, а взгляд направлен вперёд.
    const l = contacts[0].pedal.position,
      r = contacts[1].pedal.position
    const phase = Math.atan2(l.z - r.z, r.y - l.y)
    const effort = Math.min(1, speed / 3)
    const sway = effort * Math.sin(phase)
    chest.rotation.set(
      (seat.lean ?? 0) + 0.009 * effort * Math.cos(2 * phase),
      0.018 * effort * Math.cos(phase),
      0.021 * sway,
      'ZXY',
    )
    head.quaternion.copy(chest.quaternion).invert()
    head.rotateX(0.06)
    for (let i = 0; i < controls.length; i++) controls[i].ride(contacts[i])
  }
  if (contacts) ride(0)
  else {
    turn(identity)
    pedal(0, 0)
  }
  return {
    root,
    turn,
    pedal,
    balance(roll: number, pitch: number) {
      if (seat.hat !== 'tricorn') return
      chest.rotation.set((seat.lean ?? 0) - pitch * 0.42, 0, -roll * 0.56, 'ZXY')
      head.quaternion.copy(chest.quaternion).invert()
      posed = false
    },
    ride: contacts ? ride : undefined,
    show(value: number) {
      root.visible = value > 0
      color.uniforms.fade.value = value
    },
    setNight(dusk: number) {
      color.uniforms.light.value = 1 - 0.43 * dusk
    },
    dispose() {
      root.removeFromParent()
      skeleton.dispose()
      geometry.dispose()
      depth.dispose()
      color.dispose()
    },
  }
}
