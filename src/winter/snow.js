import * as T from 'three'
import { coating, coverage, receives } from './coating.js'
import { materialHooks } from '../rendering/materialHooks.ts'
import { laneWidth, block } from '../world/ring.ts'
import { bridge } from '../world/river.ts'

// Общие с дождём позиции укрытий и период 24 м. Хлопья планируют с разной
// скоростью, глубина резкости смягчает ближайшие к камере снежинки.
const flakes = {
  name: 'Снег',
  cabinHeight: 2.93,
  count: 6200,
  fall: /* glsl */ `
  void main(){
    vec4 seed=precipitationSeed();
    float phase=seed.x*39.+seconds*(.76+seed.y);
    vec3 fall=vec3(.44,-.92-1.6*seed.w,.2);
    vec3 wind=vec3(.23*sin(phase),.08*cos(phase*1.7),.15*cos(phase));
    vec3 relative=mod(seed.xyz*24.+fall*seconds+wind+vec3(offset.x,0.,offset.y)
                      -cameraPosition+12.,24.)-12.;
    vec3 eye=mat3(viewMatrix)*relative;
    vec3 p=relative+cameraPosition;
    float depth=-eye.z;
    float order=fract(seed.x*81.3+seed.z*24.6);
    gl_Position=vec4(2.,2.,2.,1.);
    if(depth<.4 || order>amount+.04 || p.y<${bridge.waterY.toFixed(2)} || sheltered(p))return;
    edge=position.xy*2.;
    float radius=.004+.012*seed.w+.0008*depth;
    vec3 speed=mat3(viewMatrix)*(fall+vec3(velocity.x,0.,velocity.y));
    radius*=1.+.32*(1.-smoothstep(-6.,-1.,cameraPosition.y));
    vec2 blur=.0013*motion*(speed.xy+eye.xy*(speed.z/depth));
    eye.xy+=radius*edge+blur*dot(blur,edge)/max(.001,length(blur));
    gl_Position=projectionMatrix*vec4(eye,1.);
    opacity=smoothstep(.4,2.,depth)*(1.-smoothstep(8.,12.,length(relative)));
    opacity*=smoothstep(order,order+.04,amount*1.04)*(.56+.42*seed.w)*(1.-.33*dusk);
  }
  `,
  fragment: /* glsl */ `
    varying float opacity;
    varying vec2 edge;
    void main() {
      float haze=1.-smoothstep(.06,1.,dot(edge,edge));
      gl_FragColor=vec4(.83,.93,1.,opacity*haze);
      #include <colorspace_fragment>
    }
  `,
}

// Сохраняем исходную разметку и запечённую тень. Следы текущих колёс
// проявляют тёмную полосу поверх уже укатанной колеи на основной дороге.
function pavement(shader, highway) {
  const pos = highway ? 'vRoad' : 'vPark.xy'
  const asphalt = highway ? 'mask.a' : 'step(0.,vPark.z)'
  const mark = highway ? 'ink' : 'smoothstep(.2,.8,max(ink.r,ink.b))'
  const shade = highway ? 'visibility' : 'mix(shadow,1.,.88*shadowFade)'
  const wear = highway
    ? `
      float laneX=vRoad.x<-17.?vRoad.x+19.1:vRoad.x;
      float axle=abs(mod(laneX+${laneWidth / 2},${laneWidth})-${laneWidth / 2});
      float clear=1.-smoothstep(.08,.51,abs(axle-.84)+.18*grain);
      float compaction=mix(.36,.14,clear*step(vRoad.x,2.));`
    : 'float compaction=.24;'
  shader.fragmentShader = shader.fragmentShader.replace(
    '#include <color_fragment>',
    /* glsl */ `
    #include <color_fragment>
    vec2 worldXZ=(cameraPosition-vec3(vec4(vViewPosition,0.)*viewMatrix)).xz;
    float tracks=max(displaced(worldXZ,0,grain),displaced(worldXZ,1,grain));
    float ice=texture2D(map,${pos}*vec2(.24,${8 / block})).g;
    ${wear}
    float frost=clamp(compaction+.69*(grain-.10)+.91*(ice-.13),.04,.78);
    frost*=1.-.94*${mark};
    vec3 crust=vec3(.64,.72,.81)*(.73+.15*grain+.37*ice)*${shade};
    vec3 compact=mix(diffuseColor.rgb,crust,frost)*(1.-.74*tracks);
    diffuseColor.rgb=mix(crust,compact,${asphalt});
    totalEmissiveRadiance*=1.-.53*tracks;
  `,
  )
  // На светлом покрове при пасмурной погоде окружающий свет сильно
  // высветляет днище. Приглушаем его по той же единственной тени.
  shader.fragmentShader = shader.fragmentShader.replace(
    '#include <opaque_fragment>',
    `
    outgoingLight*=1.-.46*overcast*(1.-lampsPower)*pavementShade;
    #include <opaque_fragment>
  `,
  )
}

function dislodged(scene) {
  const uniforms = {
    origin: { value: new T.Vector3() },
    shape: { value: new T.Vector4() },
    intensity: { value: 0 },
    time: { value: 0 },
  }
  const geo = new T.InstancedBufferGeometry().copy(new T.PlaneGeometry())
  geo.instanceCount = 136
  const mat = new T.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      uniform vec3 origin;
      uniform vec4 shape;
      uniform float intensity, time;
      varying vec2 edge;
      varying float opacity;
      void main(){
        float id=float(gl_InstanceID);
        vec4 seed=fract((id+1.)*vec4(.75487,.13391,.47189,.2317));
        float age=fract(seed.x+time*(1.3+.64*seed.y));
        vec2 local=vec2((seed.y-.5)*shape.x*(.72+age),shape.y*(.26+.26*seed.w)+3.3*age);
        vec2 drift=mat2(shape.w,-shape.z,shape.z,shape.w)*local;
        vec3 p=origin+vec3(drift.x,age*(.91*seed.z-1.28*age),drift.y);
        vec4 eye=viewMatrix*vec4(p,1.);
        edge=position.xy*2.;
        eye.xy+=edge*(.011+.048*seed.z*seed.z);
        gl_Position=projectionMatrix*eye;
        opacity=intensity*smoothstep(.0,.13,age)*(1.-age)*.92;
      }
    `,
    fragmentShader: flakes.fragment,
    transparent: true,
    depthWrite: false,
  })
  const mesh = new T.Mesh(geo, mat)
  mesh.name = 'Снег с крыши'
  mesh.frustumCulled = false
  mesh.visible = false
  mesh.raycast = () => {}
  mesh.layers.set(1)
  mesh.renderOrder = 10
  scene.add(mesh)
  return {
    frame(dt, car, strength) {
      mesh.visible = strength > 0.015
      if (!mesh.visible) return
      const { root, width, height, length } = car
      const yaw = root.rotation.y
      uniforms.time.value += dt
      uniforms.intensity.value = strength
      uniforms.origin.value.copy(root.position)
      const level = { kater: 2.92, moto: 1.14, velo: 0.98 }[car.definition.id]
      uniforms.origin.value.y += level ?? height * 0.9
      uniforms.shape.value.set(width, length, Math.sin(yaw), Math.cos(yaw))
    },
    dispose() {
      mesh.removeFromParent()
      geo.dispose()
      mat.dispose()
    },
  }
}

// Укрытия задаются в тех же координатах, что и у частиц. Не учитываем
// крышу собственного авто, которая нужна частицам для отсечения салона.
function outside(sections, origin, car) {
  const pos = car.root.position
  for (const section of sections) {
    for (const [x, y, z, width, length, group] of section.roofs) {
      if (!group.visible || y <= pos.y + car.height) continue
      if (
        Math.abs(x - origin.x - pos.x) < width * 0.5 &&
        Math.abs(z + group.position.z - pos.z) < length * 0.5
      )
        return false
    }
  }
  return true
}

export function snow({ scene, road, vehicles, sim, ctrl, drops, spray, environment }) {
  const hooks = materialHooks()
  const fleet = new Map()
  function layer(id) {
    if (!fleet.has(id)) fleet.set(id, coverage(id))
    return fleet.get(id)
  }
  function invalidate() {
    const affected = new Set()
    for (const id in vehicles)
      vehicles[id].group.traverse(({ material: m }) => {
        if (m?.isMeshStandardMaterial && receives(id, m.name)) affected.add(m)
      })
    for (const mat of affected) {
      // Завершаем старую привязку uniforms. Объект материала, карты
      // и их владельцы остаются у сцены.
      mat.dispose()
      mat.needsUpdate = true
    }
  }
  const drift = dislodged(scene)
  hooks.apply((capture) => {
    for (const [mat, highway] of road.pavement) {
      if (!capture(mat)) continue
      const base = mat.onBeforeCompile,
        key = mat.customProgramCacheKey()
      mat.customProgramCacheKey = () => key + (highway ? '-winter-road' : '-winter-bike')
      mat.onBeforeCompile = function (shader, gl) {
        base.call(this, shader, gl)
        pavement(shader, highway)
      }
      mat.needsUpdate = true
    }
  })
  function apply(shader, id, material) {
    coating(shader, layer(id), id, material)
  }
  apply.receives = receives
  road.setSnow(apply)
  invalidate()
  drops.particles(flakes)
  spray.powder(true)
  return {
    frame(dt) {
      let strength = 0
      const speed = sim.road.speed
      const id = sim.current
      const car = vehicles[id]
      if (car?.root.visible) {
        const state = layer(id)
        let add = 0,
          remove = 0
        if (
          speed < 0.08 &&
          sim.road.mode === 'park' &&
          sim.mode !== 'swap' &&
          environment.sample.rain > 0 &&
          outside(road.sections, sim.origin ?? sim.road, car)
        ) {
          add = ctrl.reducedMotion ? 1 : (dt * environment.sample.rain) / 9
        } else if (speed > 0.08 && state.cap.value > 0) {
          if (!ctrl.reducedMotion) strength = Math.min(1, state.cap.value * speed * 0.79)
          remove = ctrl.reducedMotion ? 1 : (speed * dt) / 6
        }
        state.frame(car, add, remove)
      }
      for (const [other, state] of fleet) if (!vehicles[other]) state.frame(null, 0, 0)
      drift.frame(dt, vehicles[sim.current], strength)
    },
    dispose() {
      drift.dispose()
      spray.powder(false)
      drops.particles()
      road.setSnow()
      hooks.restore()
      for (const [mat] of road.pavement) mat.dispose()
      invalidate()
    },
  }
}
