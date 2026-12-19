import {
  Bone,
  EqualDepth,
  Group,
  Matrix4,
  MeshBasicMaterial,
  Quaternion,
  ShaderMaterial,
  Skeleton,
  SkinnedMesh,
  Vector3,
} from 'three'
import { mannequin, type Headwear } from './form.ts'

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

export function createCrew(seat: Seat, gripTilt = 0) {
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
  head.position.set(0, 0.655, -0.053)
  head.rotation.x = -chest.rotation.x
  const toLocal = (point: Point) =>
    new Vector3(...point).sub(root.position).divideScalar(seat.scale)
  const left = toLocal(seat.leftHand),
    rightGrip = toLocal(seat.rightHand)
  const center = left.clone().lerp(rightGrip, 0.5)
  const controls = limbs.map(({ side, arm, elbow, hand, hip, knee, foot }) => {
    const grip = (side < 0 ? left : rightGrip).sub(center)
    const support = toLocal(side < 0 ? seat.leftFoot : seat.rightFoot)
    const shoulder = new Vector3(side * 0.176, 0.466, 0).applyQuaternion(chest.quaternion)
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
    const back = chest.quaternion.clone().invert()
    return {
      turn(q: Quaternion) {
        target.copy(grip).applyQuaternion(q).add(center)
        origin.copy(shoulder)
        // Вынос плеча за дальней точкой обода без удлинения предплечья.
        const reach = target.distanceTo(origin)
        if (reach > 0.59) origin.lerp(target, 1 - 0.59 / reach)
        arm.position.copy(origin).applyQuaternion(back)
        // После четверти оборота ведём верхнюю руку над нижней.
        // Знак берём из непрерывного кватерниона колонки, включая проход через π.
        const cross = Math.max(0, 1 - 2 * q.w * q.w)
        const high = (q.y + q.z) * side > 0 ? cross : 0
        pole.set(side * (0.56 + 0.64 * high), -1 + 1.95 * high, 0.42 - 0.35 * high)
        armIK(origin, target, wrist, chest.quaternion)
      },
      pedal(angle: number, radius: number) {
        target.copy(support)
        target.y += side * radius * Math.cos(angle)
        target.z -= side * radius * Math.sin(angle)
        target.y += 0.076
        target.z += 0.095
        legIK(hip.position, target, identity, identity)
        foot.position.set(0, 0.38, 0)
        foot.position.add(origin.set(0, -0.076, -0.095).applyQuaternion(foot.quaternion))
      },
    }
  })
  const previous = new Quaternion()
  let posed = false
  function turn(q: Quaternion) {
    if (posed && previous.equals(q)) return
    posed = true
    previous.copy(q)
    wrist.multiplyQuaternions(q, gripFrame)
    for (const limb of controls) limb.turn(q)
  }
  function pedal(angle: number, radius: number) {
    for (const limb of controls) limb.pedal(angle, radius / seat.scale)
  }
  turn(identity)
  pedal(0, 0)
  return {
    root,
    turn,
    pedal,
    show(value: number) {
      root.visible = value > 0
      color.uniforms.fade.value = value
    },
    setNight(on: boolean) {
      color.uniforms.light.value = on ? 0.57 : 1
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
