import * as T from 'three'
import { relativeZ } from '../world/ring.ts'

// Два места для обгона. Вершины не меняются, в шейдер дороги попадает
// поперечное смещение и остаток следа в 13 сечениях по текущему курсу.
const slices = 12
const lifetime = 1.5
const perWheel = 40
const array = (n, Type = T.Vector4) => Array.from({ length: n }, () => new Type())
export function tracks() {
  return {
    tyrePose: { value: array(2) },
    tyreForm: { value: array(2) },
    tyreLine: { value: array(2 * (slices + 1), T.Vector2) },
  }
}

export const trackShader = /* glsl */ `
uniform vec4 tyrePose[2],tyreForm[2];
uniform vec2 tyreLine[${2 * (slices + 1)}];
float displaced(vec2 p,int slot,float grain){
  vec4 shape=tyreForm[slot];
  if(shape.z<=0.) return 0.;
  vec4 pose=tyrePose[slot];
  vec2 local=mat2(pose.w,pose.z,-pose.z,pose.w)*(p-pose.xy);
  if(local.y < -shape.w || local.y >= shape.z) return 0.;
  float t=max(local.y,0.)*(${slices}. / shape.z);
  int k=min(int(t),${slices - 1})+slot*${slices + 1};
  vec2 path=mix(tyreLine[k],tyreLine[k+1],fract(t));
  float d=abs(abs(local.x-path.x)-shape.x)/shape.y;
  float edge=smoothstep(.31,1.32,d+clamp(grain-.12,-.1,.2));
  float fade=(1.-smoothstep(.76,1.,t/${slices}.))*smoothstep(-shape.w,.04,local.y);
  return (1.-edge)*path.y*fade*clamp(.69+.72*grain,.62,.86);
}
`

// Ширина отпечатка в метрах. Ступицы берём из текущей модели один раз,
// в её локальных координатах, без повторного обхода GLB на каждом кадре.
const width = { poer: 0.264, moskvich: 0.215, kamaz: 0.414, bus: 0.338, moto: 0.161, velo: 0.053 }
function chassis({ root, definition }) {
  const hubs = definition.chassis.pivots.map((name) => {
    const wheel = root.getObjectByName(name)
    return root.worldToLocal(wheel.getWorldPosition(new T.Vector3()))
  })
  const rear = hubs.at(-1),
    left = hubs.length === 2 ? rear : hubs.at(-2)
  return {
    hubs,
    half: width[definition.id] * 0.5,
    x: (left.x + rear.x) * 0.5,
    z: rear.z,
    span: (rear.x - left.x) * 0.5,
    base: rear.z - hubs[0].z,
    history: Array.from({ length: 20 }, () => ({ x: 0, z: 0, time: 0, along: 0, side: 0 })),
    used: 0,
  }
}

function trace(rig, field, slot, time, x, z, speed) {
  const { history: h } = rig
  const pose = field.tyrePose.value[slot],
    shape = field.tyreForm.value[slot]
  shape.z = 0
  // Память в системе дороги. При скрытой подмене сектора не соединяем
  // новый путь со старым. На остановке часы продолжают идти.
  if (rig.used && Math.hypot(x - h[0].x, relativeZ(z, h[0].z)) > 5) rig.used = 0
  while (rig.used && time - h[rig.used - 1].time > lifetime) rig.used--
  if (speed > 0.05 && (!rig.used || time - h[0].time >= 0.08)) {
    rig.used = Math.min(rig.used + 1, h.length)
    const first = h[rig.used - 1]
    for (let i = rig.used - 1; i > 0; i--) h[i] = h[i - 1]
    first.x = x
    first.z = z
    first.time = time
    h[0] = first
  }
  if (!rig.used) return
  let distance = 0,
    n = 0
  for (let i = 0; i < rig.used; i++) {
    const a = h[i],
      dx = a.x - x,
      dz = relativeZ(a.z, z)
    const along = dx * pose.z + dz * pose.w
    if (along <= distance) {
      a.along = 0
      continue
    }
    distance = along
    a.along = along
    a.side = dx * pose.w - dz * pose.z
    n = i + 1
  }
  if (distance < 0.03) return
  shape.set(rig.span, rig.half, distance, rig.base)
  let previous = 0,
    offset = 0,
    age = time - h[0].time,
    j = 0
  for (let i = 0; i < n; i++) {
    const a = h[i]
    if (!(a.along > previous)) continue
    for (; j <= slices && (distance * j) / slices <= a.along + 1e-6; j++) {
      const u = ((distance * j) / slices - previous) / (a.along - previous)
      const elapsed = age + (time - a.time - age) * u
      field.tyreLine.value[slot * (slices + 1) + j].set(
        offset + (a.side - offset) * u,
        1 - T.MathUtils.smoothstep(elapsed, 0.12, lifetime),
      )
    }
    previous = a.along
    offset = a.side
    age = time - a.time
  }
}

const sprayVertex = /* glsl */ `
  uniform vec4 hub[12],plume[12];
  uniform float clock,amount;
  varying vec2 edge;
  varying float opacity;
  void main(){
    int wheel=gl_InstanceID/${perWheel};
    vec4 pos=hub[wheel], motion=plume[wheel];
    uvec4 h=uint(gl_InstanceID+1)*uvec4(747796405u,2891336453u,277803737u,3266489917u);
    h=(h^(h>>16u))*2246822519u;
    vec4 seed=vec4(h^(h>>13u))/4294967296.;
    bool mist=gl_InstanceID%${perWheel}<16;
    float t=fract(seed.x+clock*(1.65+seed.z*.85));
    float size=pos.w, energy=motion.w;
    float along=t*motion.z*(mist?.39:.13)*(.72+.28*seed.y);
    float side=(seed.z-.50)*2.*(pos.z+.19*along);
    float lift=size*(.038+energy*(.16+.48*seed.w)*4.*t*(1.-t));
    vec2 p=pos.xy+mat2(motion.y,-motion.x,motion.x,motion.y)*vec2(side,along);
    vec4 eye=viewMatrix*vec4(p.x,lift,p.y,1.);
    vec2 extent=mist?vec2(.39+1.05*t,.19+.62*t):vec2(.01+.01*seed.w,.015+.02*seed.w);
    edge=position.xy*2.;
    eye.xy+=edge*extent*size;
    gl_Position=projectionMatrix*eye;
    opacity=amount*energy*smoothstep(.0,.09,t)*(1.-t)*(1.-t)*smoothstep(.4,1.8,-eye.z)
      *(mist?.146:.52)*min(1.,size);
  }
`
const sprayFragment = /* glsl */ `
  uniform vec3 tint;
  varying vec2 edge;
  varying float opacity;
  void main(){
    float f=max(0.,1.-dot(edge,edge));
    gl_FragColor=vec4(tint,opacity*f*f);
    #include <colorspace_fragment>
  }
`

export function tyreWater(scene, field) {
  const rigs = new WeakMap()
  const hub = array(12),
    plume = array(12)
  const uniforms = {
    hub: { value: hub },
    plume: { value: plume },
    clock: { value: 0 },
    amount: { value: 0 },
    tint: { value: new T.Color() },
  }
  const geometry = new T.InstancedBufferGeometry().copy(new T.PlaneGeometry())
  const material = new T.ShaderMaterial({
    uniforms,
    vertexShader: sprayVertex,
    fragmentShader: sprayFragment,
    transparent: true,
    depthWrite: false,
  })
  const spray = new T.Mesh(geometry, material)
  spray.name = 'Взвесь у колёс'
  spray.layers.set(1)
  spray.frustumCulled = false
  spray.renderOrder = 9
  spray.visible = false
  spray.raycast = () => {}
  scene.add(spray)
  let time = 0,
    powder = false
  function frame(dt, sim, cars, sample, reduced) {
    time += dt
    spray.visible = false
    for (const form of field.tyreForm.value) form.z = 0
    if (!powder && !sample.wet) return
    const origin = sim.origin ?? sim.road
    let index = 0,
      slot = 0
    for (const id in cars) {
      const car = cars[id],
        root = car.root
      if (!root.visible || car.definition.route === 'water') continue
      if (!rigs.has(root)) rigs.set(root, chassis(car))
      const rig = rigs.get(root)
      const sin = Math.sin(root.rotation.y),
        cos = Math.cos(root.rotation.y)
      const { x, z } = root.position
      const pose = field.tyrePose.value[slot]
      pose.set(x + rig.x * cos + rig.z * sin, z - rig.x * sin + rig.z * cos, sin, cos)
      const speed = sim.road.speed
      trace(rig, field, slot++, time, pose.x + origin.x, pose.y - origin.s, speed)
      if (reduced || speed < 0.5) continue
      const energy = T.MathUtils.smoothstep(speed, 0.45, 18)
      for (const wheel of rig.hubs) {
        hub[index].set(
          x + wheel.x * cos + wheel.z * sin,
          z - wheel.x * sin + wheel.z * cos,
          rig.half,
          Math.sqrt(rig.half / 0.132),
        )
        plume[index++].set(sin, cos, speed, energy)
      }
    }
    if (!index) return
    geometry.instanceCount = index * perWheel
    uniforms.clock.value = time % 1024
    uniforms.amount.value = powder ? 1.05 + 0.86 * sample.rain : sample.wet
    if (powder) uniforms.tint.value.setRGB(0.86, 0.95, 1).multiplyScalar(1 - 0.58 * sample.dusk)
    else uniforms.tint.value.setRGB(0.63, 0.75, 0.81).multiplyScalar(1 - 0.76 * sample.dusk)
    spray.visible = true
  }
  return {
    frame,
    powder(on) {
      powder = on
    },
    dispose() {
      spray.removeFromParent()
      geometry.dispose()
      material.dispose()
    },
  }
}
