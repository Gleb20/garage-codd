import * as T from 'three'
import { random } from '../world/surfaces.js'
import { bridge } from '../world/river.ts'

// Только наружная плёнка и эмаль. В салоне и на оптике капель нет.
const satinPaint = 'Satin powder'
export const panels = new Set([
  'Patrol • gloss vinyl',
  'Canopy / green alloy',
  'Bumper • patrol wrap',
  'Zelenka.001',
  'Zelenka_CODD',
  'Enamel', // Крыша, торцы и створки кунга между участками плёнки.
  'MAN • #51BC33',
  'Patrol • #51BC33',
  'CFMOTO • Tank vinyl',
  satinPaint, // Рама Gelbert и корпус батареи. Печать и дисплей на другом материале.
])

// Обшивка катера не получает блики опор МКАД. Верх атласа — зелёная обшивка,
// ниже лежат тёмный борт и полосы. У потолка рубки есть и лицевые грани, направленные вниз.
export const hullPaint = 'Водный патруль'
export const hullMask =
  'gl_FrontFacing && vMapUv.y<.36 && dot(nonPerturbedNormal,viewMatrix[1].xyz)>-.42'

// В одном примитиве Poer находятся окрашенные стойки, зеркала и хром.
// Альбедо уже в линейном пространстве, до влияния неба и фонарей.
export const poerTrim = 'Trim • graphite & chrome'
export function trimMask(shader) {
  const marker = '#include <map_fragment>'
  if (!shader.fragmentShader.includes('bool coatedTrim='))
    shader.fragmentShader = shader.fragmentShader.replace(
      marker,
      marker +
        '\nbool coatedTrim=diffuseColor.g>.10 && diffuseColor.g>2.*max(diffuseColor.r,diffuseColor.b);',
    )
}

export function paintProfile(name) {
  if (name === poerTrim) return 'vinylTrim'
  if (name === hullPaint) return 'hull'
  if (name === satinPaint) return 'satin'
  return panels.has(name) ? 'rain' : ''
}

// Направление уклона капли в RG. Края тайла сшиваются по модулю размера.
export function beads() {
  const size = 256
  const pixels = new Uint8Array(size * size * 2).fill(128)
  const r = random(185)
  for (let n = 0; n < 480; n++) {
    const x = r() * size,
      y = r() * size,
      radius = 1.05 + 1.85 * r() ** 2
    for (let j = Math.floor(y - radius); j <= y + radius; j++)
      for (let i = Math.floor(x - radius); i <= x + radius; i++) {
        const u = (i - x) / radius,
          v = (j - y) / radius
        const d2 = u * u + v * v
        if (d2 >= 1) continue
        const k = 2 * (((j + size) % size) * size + ((i + size) % size))
        const strength = Math.min(1, 5 * (1 - d2)) * 127
        pixels[k] = 128 + u * strength
        pixels[k + 1] = 128 + v * strength
      }
  }
  const map = new T.DataTexture(pixels, size, size, T.RGFormat)
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.generateMipmaps = true
  map.magFilter = T.LinearFilter
  map.minFilter = T.LinearMipmapLinearFilter
  map.needsUpdate = true
  return map
}

// Координаты в метрах детали. Капли остаются на месте при поворотах
// кузова и движении дверей, независимо от раскладки графики в атласе.
export function paintRain(
  shader,
  { wet, lampsPower, nearest, shore, shoreAtlas, shoreShift },
  map,
  profile = 'rain',
) {
  const trim = profile === 'vinylTrim'
  if (trim) trimMask(shader)
  const hull = profile === 'hull'
  shader.uniforms.paintWet = wet
  if (hull) {
    shader.uniforms.shoreAtlas = shoreAtlas
    shader.uniforms.shoreShift = shoreShift
    shader.uniforms.shoreLamps = shore
    shader.uniforms.shorePower = lampsPower
    // У обшивки один ORM на UV0. Three уже прочитал его перед вычислением
    // шероховатости. Берём исходные R и B без двух повторных выборок.
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <metalnessmap_fragment>',
        'float metalnessFactor=metalness*texelRoughness.b;',
      )
      .replace(
        '#include <aomap_fragment>',
        T.ShaderChunk.aomap_fragment.replace('texture2D( aoMap, vAoMapUv )', 'texelRoughness'),
      )
  } else {
    shader.uniforms.paintPower = lampsPower
    shader.uniforms.paintLamps = nearest
  }
  shader.uniforms.paintBeads = map
  // У рамы и обшивки единичный масштаб. Обратный поворот возвращает
  // координаты детали из вида камеры только в дождь, без новых varying.
  const scaled = profile === 'rain'
  const varyings = 'varying vec3 vPanel, vPanelNormal, vPanelScale;\n'
  const local = scaled
    ? ''
    : `
        vec3 vPanel=(-vViewPosition-modelViewMatrix[3].xyz)*normalMatrix*1.9;
        vec3 vPanelNormal=nonPerturbedNormal*normalMatrix;
        const vec3 vPanelScale=vec3(1.);`
  if (scaled)
    shader.vertexShader =
      varyings +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
    #include <begin_vertex>
    vPanelScale=max(vec3(.00001),vec3(
        length(modelMatrix[0].xyz),length(modelMatrix[1].xyz),length(modelMatrix[2].xyz)));
    vPanel=position*vPanelScale*1.9;
    vPanelNormal=normal/vPanelScale;
      `,
      )
  shader.fragmentShader =
    (scaled ? varyings : 'uniform mat4 modelViewMatrix;\n') +
    `
    ${profile === 'satin' ? '#define SATIN_POWDER' : ''}
    uniform float paintWet;
    ${hull ? 'uniform float shorePower; uniform vec4 shoreLamps[6]; uniform sampler2D shoreAtlas; uniform vec3 shoreShift;' : 'uniform float paintPower; uniform vec4 paintLamps[6];'}
    uniform sampler2D paintBeads;
    #ifndef USE_NORMALMAP_OBJECTSPACE
      uniform mat3 normalMatrix;
    #endif
    ` +
    shader.fragmentShader
      // Одна проекция по ведущей оси, чтобы капли не вытягивались вдоль дверей.
      // Тонкие участки плёнки высыхают раньше выпуклых капель.
      .replace(
        '#include <normal_fragment_maps>',
        `
      #include <normal_fragment_maps>
      float film=0.;
      if(paintWet>0.${hull ? ' && ' + hullMask : trim ? ' && coatedTrim' : ''}) {
        ${local}
        float up=(vec4(nonPerturbedNormal,0.)*viewMatrix).y;
        vec3 n=abs(vPanelNormal);
        bool side=n.x>max(n.y,n.z), top=n.y>n.z;
        vec2 uv=side?vPanel.zy:(top?vPanel.xz:vPanel.xy);
        vec2 slope=texture2D(paintBeads,uv).rg*2.-vec2(256./255.);
        vec2 waves=sin(mat2(6.7,1.9,-1.3,4.2)*uv);
        float bead=smoothstep(.002,.28,dot(slope,slope));
        float thickness=.18*waves.x*waves.y+.55*bead;
        film=paintWet*smoothstep(-.42,.09,up)*(1.+(1.-paintWet)*(thickness-.18));
        slope+=.012*waves;
        vec3 bump=side?vec3(0.,slope.yx):(top?vec3(slope.x,0.,slope.y):vec3(slope,0.));
        normal=normalize(normal+film*.82*(normalMatrix*(bump*vPanelScale)));
        roughnessFactor*=1.-film*(.25+.6*thickness);
      }
      `,
      )
      // Поверх лака и локального отражения Poer, до тональной компрессии.
      // Френель по Шлику. Фаза и облачность приходят из lighting.js.
      // Ночью заметнее полоса у горизонта, в зените остаётся тёмное небо.
      .replace(
        '#include <opaque_fragment>',
        /* glsl */ `
      if(film>0.${hull ? ' || (shorePower>0. && gl_FrontFacing && dot(nonPerturbedNormal,viewMatrix[1].xyz)>-.42)' : trim ? ' || (paintPower>0. && coatedTrim)' : ' || paintPower>0.'}) {
        vec3 toEye=(vec4(vViewPosition,0.)*viewMatrix).xyz;
        vec3 eye=normalize(toEye);
        vec3 panel=inverseTransformDirection(normal,viewMatrix);
        float grazing=1.-saturate(dot(panel,eye));
        float rim=pow4(grazing)*grazing;
        if(film>0.) {
          float sky=reflect(-eye,panel).y;
          float horizon=1./(1.+95.*sky*sky);
          vec3 daylight=mix(vec3(.18,.37,.67),vec3(.36,.44,.55),overcast);
          daylight=mix(daylight,vec3(.72,.32,.14),amber);
          vec3 night=vec3(.012,.023,.048)+vec3(.044,.047,.061)*horizon;
          float edge=(.02+.36*rim)*smoothstep(-.18,.16,sky)+.044*horizon;
          outgoingLight=mix(outgoingLight,mix(daylight,night,skyMix),film*edge);
        }
        ${hull ? shoreGloss : lampGloss}
      }
      #include <opaque_fragment>
      `,
      )
}

// Лампы и фрагмент в координатах движущейся сцены. На гладкой плёнке
// сужаем и усиливаем отражение. На борту оставляем его вытянутым,
// на капоте и крыше собираем в пятно. При просыхании пик расширяется
// и теряет яркость. Мягкое ограничение пика сохраняет цвет краски.
// На круглых трубах вытянутый блик заливал всю раму. Для порошковой
// окраски оставляем узкий блик по полувектору света и взгляда.
const lampGloss = /* glsl */ `
        if(paintPower>0.) {
          vec3 point=cameraPosition-toEye;
          float gloss=0.;
          #ifndef SATIN_POWDER
          float roof=pow4(panel.y);
          float focus=5.5+54.*roof;
          float sharpness=mix(2.,.75,smoothstep(.09,.4,roughnessFactor));
          float focusWet=sharpness*(1.+4.*film*roof);
          float strength=film*(2.2+5.*rim)*focusWet;
          #endif
          for(int i=0;i<6;i++) {
            vec4 source=paintLamps[i];
            vec3 delta=source.xyz-point;
            float d2=max(dot(delta,delta),.001);
            vec3 l=delta*inversesqrt(d2);
            float face=smoothstep(-.04*(1.-film),.5,dot(panel,l));
            vec3 halfDir=l+eye;
            vec3 h=halfDir*inversesqrt(max(.0001,dot(halfDir,halfDir)));
            float falloff=source.w*87./(60.+d2);
            #ifdef SATIN_POWDER
            float spot=pow4(pow4(saturate(dot(panel,h))));
            gloss+=face*falloff*mix(.018*spot,.21*pow4(spot),film);
            #else
            float across=panel.x*h.z-panel.z*h.x;
            float radius=focus*(1.-saturate(dot(panel,h)))+64.*across*across;
            float shine=1./(1.+radius);
            float core=1./(1.+focusWet*radius+880.*sharpness*across*across);
            float lacquer=.21*shine*(.16+.86*shine);
            float reflection=film*.16*shine*shine+strength*core*core;
            gloss+=face*falloff*(lacquer+reflection);
            #endif
          }
          float warm=paintPower*gloss;
          outgoingLight+=vec3(1.,.68,.37)*(warm/(1.+mix(2.15,.46,film)*warm));
        }
`

// Тот же 96-метровый участок набережной, что и у воды. На матовой плёнке
// берём широкое пятно из mip-уровня без прорисовки отдельных окон.
// Внизу виден свет, отражённый от воды, наверху — прямой. При взгляде
// вдоль реки ограничиваем дальность, чтобы цвет не мелькал на корме.
const shoreGloss = /* glsl */ `
        if(shorePower>0.) {
          vec3 point=cameraPosition-toEye;
          float pool=0., glint=0., visible=0.;
          float moisture=max(film,.63*paintWet);
          float roof=pow4(panel.y);
          float width=mix(153.,635.,moisture);
          float focus=mix(7.,20.,roof);
          for(int i=0;i<6;i++) {
            vec4 source=shoreLamps[i];
            vec3 delta=source.xyz-point;
            float d2=max(dot(delta,delta),.01);
            vec3 l=delta*inversesqrt(d2);
            float light=source.w*max(dot(l,panel),0.)*480./(175.+d2);
            vec3 sum=l+eye;
            vec3 h=sum*inversesqrt(max(.0001,dot(sum,sum)));
            float across=panel.x*h.z-panel.z*h.x;
            float spread=1.-saturate(dot(panel,h));
            float spec=1./(1.+width*across*across+focus*spread);
            visible=max(visible,source.w);
            glint+=light*spec*spec;
            pool+=light;
          }
          float peak=glint*shorePower*(.20+moisture*(.73+1.2*rim));
          vec3 ray=reflect(-eye,panel);
          float reach=18./max(.58,abs(ray.z));
          float along=point.x-shoreShift.x+ray.x*reach;
          float height=min(29.,abs(point.y-(${bridge.waterY.toFixed(2)})+ray.y*reach));
          vec2 uv=vec2(clamp(fract(along/96.),.018,.982),max(.09,height/32.));
          vec3 city=textureLod(shoreAtlas,vec2(.5,.75)+uv*vec2(.5,.25),mix(2.4,1.65,moisture)).rgb;
          float haze=1.-smoothstep(20.,29.,height);
          float veil=visible*shorePower*(.7+1.2*rim+.45*moisture);
          float glow=city.b*city.b*haze*veil*(.74+.23*moisture);
          outgoingLight+=vec3(.007,.017,.031)*veil*mix(.5,city.r,haze);
          outgoingLight+=vec3(1.,.70,.41)*(diffuseColor.rgb*pool*shorePower*.024+peak/(1.+peak)+glow);
        }
`
