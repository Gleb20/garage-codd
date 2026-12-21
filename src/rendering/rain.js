import * as T from 'three'
import { bridge } from '../world/river.ts'

// Один прямоугольник на каплю, без динамического буфера координат.
// Объём повторяется через 24 м (целое число периодов на круг).
const limit = 32
const common = /* glsl */ `
  uniform float seconds, amount, dusk, motion;
  uniform vec2 offset, velocity;
  uniform int count;
  uniform vec4 roof[${limit}], axes[${limit}];
  varying float opacity;
  varying vec2 edge;

  bool sheltered(vec3 p){
    for(int i=0;i<count;i++){
      vec4 r=roof[i];
      if(p.y>r.y) continue;
      vec2 d=p.xz-r.xz;
      vec4 a=axes[i];
      if(abs(dot(a.xy,d))<a.z && abs(dot(vec2(-a.y,a.x),d))<a.w) return true;
    }
    return false;
  }
  vec4 precipitationSeed(){
    // Целочисленный хеш фиксирует рисунок при повторе ракурса.
    uvec4 h=uint(gl_InstanceID+1)*uvec4(747796405u,2891336453u,277803737u,3266489917u);
    h=(h^(h>>16u))*2246822519u;
    return vec4(h^(h>>13u))/4294967296.;
  }
`
const streaks = /* glsl */ `
  void main(){
    vec4 seed=precipitationSeed();
    vec3 fall=vec3(.85,-8.5-3.5*seed.w,.37);
    vec3 relative=mod(seed.xyz*24.+fall*seconds+vec3(offset.x,0.,offset.y)-cameraPosition+12.,24.)-12.;
    vec3 eye=mat3(viewMatrix)*relative;
    vec3 p=relative+cameraPosition;
    float depth=-eye.z;
    vec3 travel=fall+vec3(velocity.x,0.,velocity.y);
    float exposure=(.012+.006*seed.z)*mix(.65,1.,motion);
    vec3 tail=travel*exposure;
    gl_Position=vec4(2.,2.,2.,1.);
    float order=fract(seed.x*81.3+seed.z*24.6);
    if(depth<.42 || order>amount+.04 || p.y<${bridge.waterY.toFixed(2)} || sheltered(p) || sheltered(p-tail))return;
    vec3 delta=mat3(viewMatrix)*tail;
    // В перспективе даже продольная скорость даёт радиальный след.
    vec2 dir=delta.xy+eye.xy*(delta.z/depth);
    vec2 across=vec2(dir.y,-dir.x)/max(.001,length(dir));
    edge=position.xy*2.;
    eye-=delta*(.5-position.y);
    eye.xy+=across*edge.x*(.0018+.00052*depth);
    gl_Position=projectionMatrix*vec4(eye,1.);
    opacity=smoothstep(.55,2.4,depth)*(1.-smoothstep(8.,12.,length(relative)));
    opacity*=smoothstep(order,order+.04,amount*1.04)*(.18+.30*seed.w)*(1.-.33*dusk)*(.45+.55*motion);
  }
`
const fragmentShader = /* glsl */ `
  varying float opacity;
  varying vec2 edge;
  void main(){
    float fade=(1.-abs(edge.x))*(1.-edge.y*edge.y);
    gl_FragColor=vec4(.76,.87,.97,opacity*fade);
    #include <colorspace_fragment>
  }
`

export function precipitation(scene, camera, sections) {
  let cabinHeight = 3.45
  const array = () => Array.from({ length: limit }, () => new T.Vector4())
  const uniforms = {
    seconds: { value: 0 },
    amount: { value: 0 },
    dusk: { value: 0 },
    motion: { value: 1 },
    offset: { value: new T.Vector2() },
    velocity: { value: new T.Vector2() },
    count: { value: 0 },
    roof: { value: array() },
    axes: { value: array() },
  }
  const geo = new T.InstancedBufferGeometry().copy(new T.PlaneGeometry())
  geo.instanceCount = 9200
  const material = new T.ShaderMaterial({
    uniforms,
    vertexShader: common + streaks,
    fragmentShader,
    transparent: true,
    depthWrite: false,
  })
  const mesh = new T.Mesh(geo, material)
  mesh.visible = false
  mesh.name = 'Дождь'
  mesh.frustumCulled = false
  mesh.renderOrder = 10
  mesh.raycast = () => {}
  // У камер отражений остаётся нулевой слой. Дождь живёт всю сессию
  // отдельно от группы сменяемых моделей.
  const layer = 1
  const wasEnabled = camera.layers.isEnabled(layer)
  mesh.layers.set(layer)
  camera.layers.enable(layer)
  scene.add(mesh)

  function add(x, y, z, w, d, angle = 0) {
    const i = uniforms.count.value
    if (i === limit) return
    uniforms.roof.value[i].set(x, y, z, 1)
    uniforms.axes.value[i].set(Math.cos(angle), -Math.sin(angle), w * 0.5, d * 0.5)
    uniforms.count.value++
  }
  function frame(dt, sim, cars, sample, reduced) {
    const eye = camera.position
    mesh.visible = sample.rain > 0
    if (!mesh.visible) return
    const { x, s } = sim.origin ?? sim.road
    const { speed, yaw } = sim.road
    uniforms.amount.value = sample.rain
    uniforms.dusk.value = sample.dusk
    uniforms.motion.value = Number(!reduced)
    if (!reduced) uniforms.seconds.value += dt
    uniforms.offset.value.set(-x, s % 24)
    uniforms.velocity.value.set(Math.sin(yaw), Math.cos(yaw)).multiplyScalar(reduced ? 0 : speed)
    uniforms.count.value = 0
    for (const id in cars) {
      const { root, width, height, length, definition } = cars[id]
      if (!root.visible || definition.route === 'cycle' || id === 'moto') continue
      const { position: p, rotation: r } = root
      if (definition.route === 'water') {
        // Рубка закрыта, открытые палубы на носу и корме остаются под дождём.
        add(
          p.x - 0.65 * Math.sin(r.y),
          p.y + cabinHeight,
          p.z - 0.65 * Math.cos(r.y),
          width,
          5.9,
          r.y,
        )
      } else add(p.x, p.y + height, p.z, width, length, r.y)
    }
    for (const { part, roofs, spans } of sections) {
      for (const [a, y, b, w, d, parent] of roofs) {
        if (!parent.visible) continue
        const z = parent.position.z + b
        if (Math.abs(a - x - eye.x) < 13 + w * 0.5 && Math.abs(z - eye.z) < 13 + d * 0.5)
          add(a - x, y, z, w, d)
      }
      if (!part.visible || Math.abs(part.position.z - eye.z) > 100) continue
      for (const line of spans) {
        for (let i = 1; i < line.length; i++) {
          const [a, b, w, h] = line[i - 1],
            [c, d, , k] = line[i]
          const u = (a + c) * 0.5 - x,
            v = (b + d) * 0.5 + part.position.z
          if (Math.abs(u - eye.x) > 18 || Math.abs(v - eye.z) > 21) continue
          add(
            u,
            Math.max(h, k),
            v,
            Math.hypot(c - a, d - b) + 0.34,
            w + 0.18,
            -Math.atan2(d - b, c - a),
          )
        }
      }
    }
  }
  return {
    frame,
    // Область и укрытия общие. Сезон меняет падение и силуэт частицы.
    particles(style) {
      material.dispose()
      cabinHeight = style?.cabinHeight ?? 3.45
      geo.instanceCount = style?.count ?? 9200
      mesh.name = style?.name ?? 'Дождь'
      material.vertexShader = common + (style?.fall ?? streaks)
      material.fragmentShader = style?.fragment ?? fragmentShader
      material.needsUpdate = true
    },
    dispose() {
      if (!wasEnabled) camera.layers.disable(layer)
      mesh.removeFromParent()
      geo.dispose()
      material.dispose()
    },
  }
}
