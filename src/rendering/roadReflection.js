import * as T from 'three'
import { block, ground, halfBlock, loop, relativeZ, sectors } from '../world/ring.ts'
import { random } from '../world/surfaces.js'

// Имя материала GLB → ширина блика и доля гладкого слоя.
// У Poer свой локальный куб. Вторая копия разметки ему не нужна.
const materials = new Map([
  ['Zelenka.001', 'wrap'],
  ['Zelenka_CODD', 'wrap'],
  ['Enamel', 'enamel'],
  ['MAN • #51BC33', 'satin'],
  ['MAN • Серая плёнка', 'satin'],
  ['MAN • Чёрный глянец', 'piano'],
  ['MAN • Панорамное стекло', 'glass'],
  ['MAN • Стекло кабины', 'glass'],
  ['Privacy glass', 'glass'],
  ['CFMOTO • Tank vinyl', 'tank'],
  ['Patrol • #51BC33', 'tank'],
  ['Fairing', 'alloy'],
  ['Brushed aluminium', 'alloy'],
  ['KUNG glass', 'boxWindow'],
  ['Glass1.001', 'window'],
])
export const roadCoating = (name, id) =>
  name === 'Solar glass' && id === 'moskvich' ? 'window' : materials.get(name)

// Смена полосы, остановка, переход между двумя машинами и перенос начала
// координат сцены используют одну привязку. Бит i обозначает съезд на плите i.
export function reflectionFrame(bed, lanePaint) {
  const value = new T.Vector3()
  return {
    value,
    update(s, x, sections) {
      let exits = 0
      let nearExit = false
      for (const { enabled, sector } of sections) {
        if (!enabled) continue
        exits |= 1 << sector.index
        // Запас на вторую машину при обмене (31 м) и дальность луча (32 м).
        if (Math.abs(relativeZ(s, sector.stop)) <= halfBlock + 64) nearExit = true
      }
      if (lanePaint) lanePaint.value = nearExit ? bed.junction : bed.plain
      value.set(x, T.MathUtils.euclideanModulo(s, loop), exits)
    },
  }
}

// Четыре боковых проекции шириной в одну плиту. Небо оставляем
// существующей карте освещения. Верх каждой полосы имеет прозрачный запас.
function roadsideAtlas() {
  const canvas = document.createElement('canvas')
  canvas.width = 1024
  canvas.height = 256
  const g = canvas.getContext('2d')
  const rng = random(731)
  for (let row = 0; row < 4; row++) {
    g.setTransform(1024 / block, 0, 0, 3, 0, row * 64 + 4)
    const rect = (u, y, w, h, color) => {
      g.fillStyle = color
      g.fillRect(u, y, w, h)
    }
    const median = row === 0,
      exit = row === 2,
      station = row === 3
    rect(0, -1, block, 2, '#4a5254')
    for (let i = 0; i < 80; i++) {
      const x = rng() * block
      if (exit && Math.abs(x - halfBlock) > 56) continue
      g.fillStyle = ['#48685a', '#304a43', '#56735a'][i % 3]
      g.beginPath()
      g.ellipse(x, 2 + rng() * 3, 1.3 + rng() * 3, 2 + rng() * 5, 0, 0, Math.PI * 2)
      g.fill()
    }
    if (station) {
      for (let i = 0; i < 4; i++) {
        const u = halfBlock - 8.6 + i * 4.3
        rect(u, 0, 4.3, 6.45, '#a4b0ba')
        rect(u + 0.23, 0.08, 3.8, 5.25, '#253744')
        for (let j = 0; j < 5; j++) rect(u + 0.29 + j * 0.74, 2.4, 0.69, 0.65, '#82a2b9')
        rect(u, 5.6, 4.3, 0.52, '#83ba43')
      }
      continue
    }
    for (let u = 0; u < block; u += 4) {
      if (!median && Math.min(u, block - u) > 24) continue
      rect(u, 0.1, 4, 3.1, '#789997')
      rect(u, 3.2, 4, 1.1, '#a5c4cf')
      rect(u, 0, 0.19, 4.4, '#405456')
      rect(u, 3.1, 4, 0.13, '#c6d5dc')
    }
    for (const u of median ? [18, 54, 90, 126, 162, 198] : exit ? [] : [42, 86, 130, 174]) {
      rect(u - 0.16, 0, 0.32, 11, '#354658')
      rect(u - 0.72, 11, 1.44, 0.38, '#2d3742')
    }
    for (let u = 0; u < block; u += 3.8) {
      if (exit && Math.abs(u - halfBlock) > 62 && Math.abs(u - halfBlock) < 91) continue
      rect(u, 0, 0.21, 0.65, '#343c41')
      rect(u, 0.39, 3.8, 0.29, '#c0c9d2')
      rect(u, 0.61, 3.8, 0.09, '#f0f3f6')
    }
  }
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  map.wrapS = T.RepeatWrapping
  map.flipY = false
  return map
}

export function roadMirrors(bed, owned) {
  let atlas
  const lanePaint = { value: bed.plain }
  return {
    travelOrigin: reflectionFrame(bed, lanePaint),
    lanePaint,
    roadsideStrip: {
      get value() {
        if (!atlas) owned.push((atlas = roadsideAtlas()))
        return atlas
      },
    },
  }
}

// Вклад окружения на сухой и мокрой поверхности, прибавка на скользящем
// угле, LOD сухого и мокрого покрытия, контраст разметки. Даже в дождь
// шероховатая плёнка рассеивает свет сильнее стекла.
const finish = {
  wrap: [0.067, 0.105, 0.155, 1.85, 1.35, 0.22],
  enamel: [0.044, 0.075, 0.11, 2.25, 1.72, 0.14],
  tank: [0.075, 0.118, 0.17, 1.65, 1.25, 0.25],
  satin: [0.029, 0.05, 0.09, 2.36, 1.96, 0.12],
  piano: [0.061, 0.094, 0.16, 1.72, 1.26, 0.17],
  glass: [0.09, 0.125, 0.19, 0.84, 0.68, 0.34],
  window: [0.123, 0.167, 0.23, 0.85, 0.65, 0.35],
  boxWindow: [0.098, 0.144, 0.195, 1.12, 0.82, 0.29],
  alloy: [0.054, 0.082, 0.12, 2.25, 1.68, 0.18],
}

// Из точки на поверхности выпускаем отражённый луч к асфальту и к
// вертикальной плоскости ближайшей обочины. Чем дальше пересечение,
// тем мягче образ. Фильтруем маску до смешивания с цветом лака.
export function roadReflection(shader, uniforms, profile, side = false) {
  const [dry, wet, rim, blur, rainBlur, contrast] = finish[profile]
  // У створки Entry собственный ноль на петле. У левой стены кунга
  // координаты относительно машины. У обеих поверхностей две стороны.
  const box = profile === 'boxWindow' || profile === 'enamel'
  const exterior = box ? 'varying float vBoxOutside;\n' : ''
  if (box) {
    const mask =
      profile === 'boxWindow'
        ? 'normal.x * (position.x < -1. ? -1. : 1.) > .5'
        : 'abs(position.x)<1. || normal.x*position.x>-.5'
    shader.vertexShader =
      exterior +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
       vBoxOutside=${mask} ? 1. : 0.;`,
      )
  }
  Object.assign(shader.uniforms, uniforms)
  shader.fragmentShader =
    exterior +
    `uniform vec3 travelOrigin; uniform float roadWet;
     uniform sampler2D roadsideStrip, lanePaint;
     float hasExit(float u) {
       int tile=int(mod(floor(u/${block}.),${sectors.length}.));
       return float((int(travelOrigin.z)>>tile)&1);
     }
    ` +
    shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      /* glsl */ `
    #ifndef FLIP_SIDED
    if(gl_FrontFacing${side ? ' && vOuterPane>.5' : box ? ' && vBoxOutside>.5' : ''}) {
      vec3 viewRay=normalize(vViewPosition);
      vec3 ray=inverseTransformDirection(reflect(-viewRay,normal),viewMatrix);
      float edge=pow4(1.-saturate(dot(normal,viewRay)));
      vec3 origin=worldPos+vec3(travelOrigin.x,0.,-travelOrigin.y);
      float gloss=mix(${dry},${wet},roadWet)+${rim}*edge;
      ${profile === 'wrap' || profile === 'tank' ? 'gloss*=1.-.52*smoothstep(.18,.58,min(diffuseColor.r,diffuseColor.b));' : ''}
      float spread=mix(${blur},${rainBlur},roadWet);
      vec3 tint=mix(vec3(1.),vec3(.84,.9,1.)*.61,overcast);
      tint*=mix(vec3(1.),vec3(1.,.76,.49),amber);
      tint*=mix(1.,.08,skyMix)*(.33+.67*openSky);
      ${
        profile === 'glass' || profile === 'piano'
          ? ''
          : `
      #ifdef USE_ENVMAP
        if(ray.y>0.) {
          vec3 sky=sampleSky(ray,spread).rgb;
          float clear=smoothstep(.0,.24,ray.y)*openSky;
          outgoingLight=mix(outgoingLight,min(sky,vec3(3.5)),gloss*clear);
        }
      #endif`
      }

      float groundT=(origin.y-(${ground.roadY}))/max(.012,-ray.y);
      if(ray.y<-.01 && groundT>0. && groundT<32.) {
        vec2 hit=origin.xz+ray.xz*groundT;
        float r=abs(mod(-hit.y,${block}.)-${halfBlock}.);
        // Пунктир совпадает на прямой и у съезда. Справа без съезда
        // нужна сплошная линия, берём тот же столбец на прямом участке.
        if(hit.x>1.5 && hasExit(-hit.y)<.5) {
          hit.x=min(hit.x,3.);
          r=12.;
        }
        vec2 uv=vec2(hit.x+40.,r)/${halfBlock}.;
        bool straight=textureSize(lanePaint,0).y==256;
        if(straight) uv*=vec2(2.,9.);
        vec4 mask=textureLod(lanePaint,uv,spread+(straight?.37:.96)+.073*groundT);
        float stripe=${contrast}*mask.a*smoothstep(.61,.86,mask.r);
        float visible=1.-smoothstep(15.,32.,groundT);
        vec3 roadColor=vec3(.055,.067,.082)+stripe*vec3(1.34,1.31,1.22);
        outgoingLight=mix(outgoingLight,roadColor*tint,visible*gloss);
      }

      float lot=smoothstep(29.,41.,origin.x);
      float right=step(0.,ray.x);
      float wall=mix(mix(-16.59,4.72,right),mix(35.,60.55,right),lot);
      float t=(wall-origin.x)*sign(ray.x)/max(.02,abs(ray.x));
      vec2 hit=origin.yz+t*ray.yz;
      if(t>0. && t<55. && hit.x>0. && hit.x<15.) {
        float row=right*(1.+hasExit(-hit.y));
        if(lot>.5 && right>.5) row=3.;
        vec2 uv=vec2(-hit.y/${block}.,(row*64.+4.+3.*hit.x)/256.);
        vec4 band=textureLod(roadsideStrip,uv,min(2.4,spread+.026*t));
        float w=band.a*(1.-smoothstep(24.,55.,t))*smoothstep(.0,.32,hit.x);
        w*=1.-smoothstep(11.,15.,hit.x);
        w*=1.-4.*lot*(1.-lot);
        outgoingLight=mix(outgoingLight,band.rgb*tint*1.5,gloss*w);
      }
    }
    #endif
    #include <opaque_fragment>`,
    )
}
