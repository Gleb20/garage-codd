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
        film=paintWet*smoothstep(-.42,.09,up);
        // Одна проекция по ведущей оси, чтобы капли не вытягивались вдоль дверей.
        vec3 n=abs(vPanelNormal);
        bool side=n.x>max(n.y,n.z), top=n.y>n.z;
        vec2 uv=side?vPanel.zy:(top?vPanel.xz:vPanel.xy);
        vec2 slope=texture2D(paintBeads,uv).rg*2.-vec2(256./255.);
        // Пологие волны плёнки в координатах детали оживляют даже плоский лист.
        slope+=.014*sin(mat2(6.7,1.9,-1.3,4.2)*uv);
        vec3 bump=side?vec3(0.,slope.yx):(top?vec3(slope.x,0.,slope.y):vec3(slope,0.));
        normal=normalize(normal+film*.82*(normalMatrix*(bump*vPanelScale)));
        roughnessFactor*=1.-film*(.27+.54*dot(slope,slope));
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
        float rim=pow4(grazing);
        if(film>0.) {
          float sky=reflect(-eye,panel).y;
          float horizon=1./(1.+95.*sky*sky);
          float edge=(.014+.245*rim)*(.28+.72*smoothstep(-.4,.15,sky))+.052*horizon;
          outgoingLight=mix(outgoingLight,vec3(.18,.37,.67),film*edge);
        }
        if(paintPower>0.) {
          // Позиции ламп и фрагмента отсчитываются от одного начала движущейся сцены.
          vec3 point=cameraPosition-toEye;
          float gloss=0.;
          float focus=5.5+54.*pow4(panel.y);
          for(int i=0;i<6;i++) {
            vec4 source=paintLamps[i];
            vec3 delta=source.xyz-point;
            float d2=max(dot(delta,delta),.001);
            vec3 l=delta*inversesqrt(d2);
            float face=smoothstep(-.04,.5,dot(panel,l));
            // На вертикальном борту растягиваем блик по высоте. Поперёк
            // сохраняем узкое ядро, которое движется при повороте камеры.
            vec3 halfDir=l+eye;
            vec3 h=halfDir*inversesqrt(max(.0001,dot(halfDir,halfDir)));
            float across=panel.x*h.z-panel.z*h.x;
            float radius=focus*(1.-saturate(dot(panel,h)))+64.*across*across;
            float shine=1./(1.+radius);
            float core=1./(1.+2.45*radius+1152.*across*across);
            float falloff=source.w*87./(60.+d2);
            gloss+=face*falloff*(shine*(.16+.86*shine)+film*3.1*core*core);
          }
          float warm=paintPower*gloss*(.21+film*(.77+.5*rim));
          outgoingLight+=vec3(1.,.68,.37)*(warm/(1.+2.15*warm));
        }
      }
      #include <opaque_fragment>
      `,
      )
}
