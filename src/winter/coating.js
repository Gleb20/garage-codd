import { Vector4 } from 'three'
import { paintProfile } from '../rendering/paintRain.js'

// Материалы, на которых дождевые капли не рисуются. Внутреннюю обивку,
// стекло, оптику и содержимое кофров оставляем чистыми.
const tray = 'Inside tray | satin black'
const surfaces = {
  poer: [tray],
  bus: ['Titanium', 'MAN • Чёрный глянец', 'MAN • Серая плёнка'],
  moto: ['Brushed aluminium', 'Graphite', 'Saddle', 'Fairing'],
  velo: ['Graphite', 'Satin powder'],
  kater: ['Водный патруль', 'Настил', 'Green'],
}

// Защищённые объёмы в координатах GLB. Оборудование кофров и седло
// делят Graphite, у катера Green есть и на крыше, и на панели в рубке.
// У крышек свой локальный ноль в шарнире, вне этих объёмов.
const covered = {
  velo: 'vSnow.z>.46 && vSnow.z<.84 && abs(vSnow.x)<.11 && vSnow.y<.94',
  moto: `(vSnow.z>.56 && vSnow.z<.98 && abs(vSnow.x)>.23 && vSnow.y<.88)
      || (vSnow.z>.91 && abs(vSnow.x)<.17 && vSnow.y<1.26)`,
  kater: 'vSnow.y<2.6 && abs(vSnow.x)<1.17 && vSnow.z>-3.05 && vSnow.z<.51',
}

// Наклон крышек меняется относительно горизонта. Двери MAN и задние
// створки кунга поворачиваются вокруг вертикали и сохраняют свой слой.
const lids = {
  poer: {
    DisplayCover: 'Display',
    HatchHinge: 'Hatch',
    SideLeftHinge: 'SideLeft',
    SideRightHinge: 'SideRight',
  },
  moskvich: { Lift: 'Liftgate' },
  kamaz: {
    Power: 'PowerDoor',
    ServiceA: 'Service',
    ServiceB: 'Service',
    Fuel: 'Service',
    LockerL: 'Lockers',
    LockerR: 'Lockers',
    Rescue: 'RescueDoor',
  },
  moto: { LeftLid: 'LeftCase', RightLid: 'RightCase', TopLid: 'TopCase' },
  velo: { CaseLid: 'OpenCase' },
}

export function receives(id, name) {
  return paintProfile(name) === 'rain' || surfaces[id]?.includes(name)
}

export function coverage(id) {
  const parts = Object.entries(lids[id] ?? {}).map(([node, clip]) => ({
    node,
    clip,
    open: false,
    value: new Vector4(0, 0, 0, 0),
  }))
  const cap = { value: 0 }
  const base = { value: 0 }
  const pan = { value: 0 }
  const locations = { value: parts.map((p) => p.value) }
  let owner
  function frame(car, add, remove) {
    if (owner !== car) {
      owner = car
      cap.value = pan.value = 0
      for (const part of parts) {
        part.hinge = car?.group.getObjectByName(part.node)
        part.value.set(0, -100, 0, 0)
        part.open = false
      }
    }
    if (!car) return
    base.value = car.root.position.y
    if (!cap.value && !add) return
    cap.value = Math.max(0, Math.min(1, cap.value + add - remove))
    pan.value = 0
    for (const part of parts) {
      const clip = car.clips?.[part.clip]
      if (!clip || !part.hinge) continue
      const t = clip.t / clip.d
      const open = t >= 0.5
      // На середине хода старый слой соскальзывает. После поворота
      // осадки начинают ложиться на новую грань с нуля.
      const v = part.value
      if (part.open !== open) v.w = 0
      part.open = open
      v.w = t > 0.34 && t < 0.66 ? 0 : Math.max(0, Math.min(cap.value, v.w + add - remove))
      part.hinge.updateWorldMatrix(true, false)
      const m = part.hinge.matrixWorld.elements
      v.set(m[12], m[13], m[14], v.w)
      if (part.node === 'DisplayCover' && open) pan.value = v.w
    }
  }
  return { cap, base, pan, locations, frame }
}

export function coating(shader, state, id, material) {
  const n = state.locations.value.length
  const bottom = id === 'bus' ? 3.32 : id === 'moto' ? 0.74 : id === 'velo' ? 0.66 : 0.7
  shader.uniforms.snowCap = material === tray ? state.pan : state.cap
  shader.uniforms.snowBase = state.base
  if (n) shader.uniforms.snowPivots = state.locations
  // Несколько створок одного кузова делят один материал. По мировой
  // позиции оси определяем слой в вершинах без копий материала и меша.
  shader.vertexShader =
    `uniform float snowCap;
    varying vec4 vSnow;
    ${n ? 'uniform vec4 snowPivots[' + n + '];' : ''}
    ` +
    shader.vertexShader.replace(
      '#include <begin_vertex>',
      `
      #include <begin_vertex>
      vSnow=vec4(position,snowCap);
      ${
        n
          ? `if(snowCap>0.) {
        for(int i=0;i<${n};i++){
          vec3 delta=modelMatrix[3].xyz-snowPivots[i].xyz;
          if(dot(delta,delta)<.000001)vSnow.w=snowPivots[i].w;
        }
      }`
          : ''
      }
      `,
    )
  shader.fragmentShader =
    /* glsl */ `
    uniform float snowBase;
    varying vec4 vSnow;
    float seedSnow(vec2 x){
      vec3 p=fract(x.xyx*vec3(.1031,.1030,.0973));
      p+=dot(p,p.yzx+33.33);
      return fract((p.x+p.y)*p.z);
    }
    float driftSnow(vec2 p){
      vec2 i=floor(p),u=fract(p);
      u=u*u*(3.-2.*u);
      return mix(mix(seedSnow(i),seedSnow(i+vec2(1.,0.)),u.x),
        mix(seedSnow(i+vec2(0.,1.)),seedSnow(i+1.),u.x),u.y);
    }
    ` +
    shader.fragmentShader.replace(
      '#include <normal_fragment_maps>',
      /* glsl */ `
      #include <normal_fragment_maps>
      if(vSnow.w>0.) {
        // Геометрическая нормаль треугольника, без сглаживания краёв и карт.
        vec3 surface=normalize(cross(dFdx(vViewPosition),dFdy(vViewPosition)));
        float incline=dot(surface,viewMatrix[1].xyz);
        float height=cameraPosition.y-dot(vViewPosition,viewMatrix[1].xyz)-snowBase;
        ${covered[id] ? 'if (' + covered[id] + ') incline=0.;' : ''}
        if(gl_FrontFacing && incline>.58 && height>${bottom}) {
          vec2 st=(vSnow.xz+vSnow.y*vec2(.43,-.33))*1.9;
          float dust=.65*driftSnow(6.*st)+.35*driftSnow(31.*st);
          float build=smoothstep(.04,.58,vSnow.w*1.14-.76*dust);
          build*=smoothstep(.59,.87,incline-.1*dust)*smoothstep(${bottom},${bottom + 0.12},height);
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.71,.78,.85)*(.72+.38*dust),build);
          roughnessFactor=mix(roughnessFactor,.88,build);
          metalnessFactor*=1.-build;
        }
      }
    `,
    )
}
