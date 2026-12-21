import * as T from 'three'
import { random } from '../world/surfaces.js'

// Только наружная плёнка и эмаль. В салоне и на оптике капель нет.
export const panels = new Set([
  'Patrol • gloss vinyl',
  'Canopy / green alloy',
  'Bumper • patrol wrap',
  'Zelenka.001',
  'Zelenka_CODD',
  'Enamel', // Крыша, торцы и створки кунга между участками плёнки.
  'MAN • #51BC33',
  'Patrol • #51BC33',
])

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
export function paintRain(shader, { wet, lampsPower, nearest }, map) {
  shader.uniforms.paintWet = wet
  shader.uniforms.paintPower = lampsPower
  shader.uniforms.paintLamps = nearest
  shader.uniforms.paintBeads = map
  const varyings = 'varying vec3 vPanel, vPanelNormal, vPanelScale;\n'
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
    varyings +
    `
    uniform float paintWet, paintPower;
    uniform vec4 paintLamps[6];
    uniform sampler2D paintBeads;
    #ifndef USE_NORMALMAP_OBJECTSPACE
      uniform mat3 normalMatrix;
    #endif
    ` +
    shader.fragmentShader
      .replace(
        '#include <normal_fragment_maps>',
        `
      #include <normal_fragment_maps>
      float film=0.;
      if(paintWet>0.) {
        float up=(vec4(nonPerturbedNormal,0.)*viewMatrix).y;
        // Одна проекция по ведущей оси, чтобы капли не вытягивались вдоль дверей.
        vec3 n=abs(vPanelNormal);
        bool side=n.x>max(n.y,n.z), top=n.y>n.z;
        vec2 uv=side?vPanel.zy:(top?vPanel.xz:vPanel.xy);
        vec2 slope=texture2D(paintBeads,uv).rg*2.-vec2(256./255.);
        // Тонкие участки плёнки высыхают раньше выпуклых капель.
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
      .replace(
        '#include <opaque_fragment>',
        /* glsl */ `
      // Поверх штатного лака и локального отражения Poer, до тональной компрессии.
      if(film>0. || paintPower>0.) {
        vec3 toEye=(vec4(vViewPosition,0.)*viewMatrix).xyz;
        vec3 eye=normalize(toEye);
        vec3 panel=inverseTransformDirection(normal,viewMatrix);
        float grazing=1.-saturate(dot(panel,eye));
        // Угловой множитель Френеля по Шлику.
        float rim=pow4(grazing)*grazing;
        if(film>0.) {
          float sky=reflect(-eye,panel).y;
          float horizon=1./(1.+95.*sky*sky);
          // Фаза и облачность уже приходят из lighting.js. Ночью заметнее
          // узкая полоса у горизонта, в зените остаётся тёмное небо.
          vec3 daylight=mix(vec3(.18,.37,.67),vec3(.36,.44,.55),overcast);
          daylight=mix(daylight,vec3(.72,.32,.14),amber);
          vec3 night=vec3(.012,.023,.048)+vec3(.044,.047,.061)*horizon;
          float edge=(.02+.36*rim)*smoothstep(-.18,.16,sky)+.044*horizon;
          outgoingLight=mix(outgoingLight,mix(daylight,night,skyMix),film*edge);
        }
        if(paintPower>0.) {
          // Позиции ламп и фрагмента отсчитываются от одного начала движущейся сцены.
          vec3 point=cameraPosition-toEye;
          float gloss=0.;
          float roof=pow4(panel.y);
          float focus=5.5+54.*roof;
          // На гладкой плёнке сужаем и усиливаем отражение. На борту
          // оставляем его вытянутым, на капоте и крыше собираем в пятно.
          float sharpness=mix(2.,.75,smoothstep(.09,.4,roughnessFactor));
          // При просыхании пик расширяется и постепенно теряет яркость.
          float focusWet=sharpness*(1.+4.*film*roof);
          float strength=film*(2.2+5.*rim)*focusWet;
          for(int i=0;i<6;i++) {
            vec4 source=paintLamps[i];
            vec3 delta=source.xyz-point;
            float d2=max(dot(delta,delta),.001);
            vec3 l=delta*inversesqrt(d2);
            float face=smoothstep(-.04*(1.-film),.5,dot(panel,l));
            vec3 halfDir=l+eye;
            vec3 h=halfDir*inversesqrt(max(.0001,dot(halfDir,halfDir)));
            float across=panel.x*h.z-panel.z*h.x;
            float radius=focus*(1.-saturate(dot(panel,h)))+64.*across*across;
            float shine=1./(1.+radius);
            float core=1./(1.+focusWet*radius+880.*sharpness*across*across);
            float falloff=source.w*87./(60.+d2);
            float lacquer=.21*shine*(.16+.86*shine);
            float reflection=film*.16*shine*shine+strength*core*core;
            gloss+=face*falloff*(lacquer+reflection);
          }
          // Мягко ограничиваем пик до тональной компрессии, сохраняя цвет краски.
          float warm=paintPower*gloss;
          outgoingLight+=vec3(1.,.68,.37)*(warm/(1.+mix(2.15,.46,film)*warm));
        }
      }
      #include <opaque_fragment>
      `,
      )
}
