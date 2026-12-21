import { tinsel } from './tinsel.js'
import { greeting } from './screens.js'

// Размеры сняты с развёрток в tools/bus/finish и tools/kamaz/body.
// Прорези дверей и колёс уже вырезаны из геометрии обшивки.
// На подвижных створках локальный x близок к нулю, шторы на них не заходят.
const zones = {
  bus: `
    bool side=abs(p.x)>1.273 && p.z> -5.38 && p.z<6.24 && p.y>.83 && p.y<2.192;
    bool sign=p.y>1.45 && p.z> -5.10 && p.z<2.58 && (p.z<-.38 || p.y>1.73);
    vec2 crystal=p.z<3.8 ? vec2(min(abs(p.z+1.87),abs(p.z)),p.y-1.153)/.255
                             : vec2(p.z-5.06,p.y-1.733)/.378;
    vec2 grid=vec2(p.z,2.184-p.y);
  `,
  kamaz: `
    bool side=abs(p.x+.04)>1.228 && p.y>1.18 && p.y<3.19 && p.z> -1.196 && p.z<3.5;
    bool sign=p.y>2.69 && p.y<3.01 && p.z>-.03 && p.z<1.96;
    vec2 crystal=abs(p.z-2.37)<.49 ? vec2(p.z-2.37,p.y-1.85)/.297
                                     : vec2(p.z-1.623,p.y-2.428)/.25;
    vec2 grid=vec2(p.z,3.18-p.y);
  `,
}

// В метрах от верхней кромки борта. Дальние лампы усредняются до
// мягкого свечения, а при подъезде становятся отдельными диодами.
function strand(shader, id, uniforms) {
  Object.assign(shader.uniforms, uniforms)
  const varying = 'varying vec3 curtainPosition;\n'
  shader.vertexShader =
    varying +
    shader.vertexShader.replace(
      '#include <begin_vertex>',
      `
    #include <begin_vertex>
    curtainPosition=position;
  `,
    )
  shader.fragmentShader =
    varying +
    'uniform float curtainPower, curtainTime;\n' +
    shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `
    {
      vec3 p=curtainPosition;
      ${zones[id]}
      vec2 cell=grid*vec2(9.4,11.8);
      float aa=clamp(.65*max(fwidth(cell.x),fwidth(cell.y)),.015,1.);
      if(side && !sign && gl_FrontFacing){
        vec2 d=fract(cell)-.5;
        float chord=1.-smoothstep(.012,.036+aa,abs(d.x));
        float r=length(d);
        float bulb=(1.-smoothstep(.062,.134+aa,r))*.012/(.012+aa*aa*.38);
        bulb+=.115*pow2(1.-smoothstep(.0,.54,r));
        bulb=mix(bulb,.052,smoothstep(.22,.62,aa));
        float crest=.5+.5*cos(grid.x*3.1+curtainTime*1.6);
        float strand=fract(floor(cell.x)*.382);
        float wave=.47+.61*crest+.27*strand;
        vec3 gold=vec3(3.84,1.36,.255)*wave;
        float drip=1.-smoothstep(.66+strand*.47,1.01+strand*.47,grid.y*.68);
        vec2 a=abs(crystal);
        // Лепесток поворачивается зеркально через каждые 60 градусов.
        vec2 b=vec2(dot(a,vec2(.5,.866025)),dot(a,vec2(.866025,-.5)));
        if(abs(b.y)<a.y) a=vec2(b.x,abs(b.y));
        float stem=min(a.y,abs(a.x-a.y-.5)+max(0.,a.y-.265));
        stem=min(stem,abs(a.x-a.y-.724)+max(0.,a.y-.135));
        float frost=(1.-smoothstep(.024,.068+.28*aa,stem))*(1.-smoothstep(.88,1.,length(a)));
        float falloff=smoothstep(.92,1.18,length(crystal));
        vec3 shine=vec3(.44,1.29,2.64)*(frost+.085*(1.-smoothstep(.0,.21,stem))*(1.-falloff));
        shine+=gold*(bulb+.008*chord)*drip*falloff;
        outgoingLight+=shine*curtainPower;
      }
    }
    #include <opaque_fragment>
  `,
    )
}

// Верхняя кромка демонстрационного монитора. Оставляем карту
// ситуационного центра и картинку камеры под полосой поздравления.
function monitor(bus) {
  const strip = greeting(bus ? 1.77 : 0.309)
  if (bus) strip.position.set(0, 2.984, 6.102)
  else strip.position.set(-1.016, 2.234, -0.275)
  strip.rotation.y = bus ? Math.PI : Math.PI * 0.5
  return strip
}

function mount(car, id, uniforms) {
  const bus = id === 'bus'
  const name = bus ? 'MAN • #51BC33' : 'Enamel'
  let skin
  const { group } = car
  group.getObjectByName(bus ? 'Body' : 'BoxBody')?.traverse(({ material }) => {
    if (material?.name === name) skin = material
  })
  if (!skin) return
  const strip = monitor(bus)
  const trim = tinsel(bus, uniforms)
  group.add(strip, trim)
  const { onBeforeCompile, customProgramCacheKey } = skin
  const key = skin.customProgramCacheKey()
  skin.customProgramCacheKey = () => key + '-winter-curtains-' + id
  function decorate(shader, gl) {
    onBeforeCompile.call(this, shader, gl)
    strand(shader, id, uniforms)
  }
  skin.onBeforeCompile = decorate
  skin.needsUpdate = true
  const detach = () => {
    strip.removeFromParent()
    trim.removeFromParent()
  }
  group.addEventListener('removed', detach)
  return () => {
    group.removeEventListener('removed', detach)
    detach()
    trim.geometry.dispose()
    trim.material.dispose()
    strip.material.map.dispose()
    strip.material.dispose()
    strip.geometry.dispose()
    // При выгрузке сессия уже могла восстановить исходный материал GLB.
    if (skin.onBeforeCompile !== decorate) return
    skin.onBeforeCompile = onBeforeCompile
    skin.customProgramCacheKey = customProgramCacheKey
    skin.dispose()
    skin.needsUpdate = true
  }
}

export function curtains({ vehicles, environment, ctrl }) {
  const tracks = Object.keys(zones).map((id) => ({ id }))
  const uniforms = { curtainTime: { value: 0 }, curtainPower: { value: 0 } }
  return {
    frame(dt) {
      if (!ctrl.reducedMotion) uniforms.curtainTime.value += dt
      uniforms.curtainPower.value = 0.24 + environment.sample.dusk * 0.91
      for (const binding of tracks) {
        const current = vehicles[binding.id]
        if (binding.car === current) continue
        binding.release?.()
        binding.car = current
        binding.release = current && mount(current, binding.id, uniforms)
      }
    },
    dispose() {
      for (const binding of tracks) binding.release?.()
      tracks.length = 0
    },
  }
}
