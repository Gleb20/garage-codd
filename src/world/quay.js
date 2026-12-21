import * as T from 'three'
import { random } from './surfaces.js'

// Одна плитка на оба берега. R — зерно камня, G и B — яркость и свет
// 8 × 8 окон, A — просветы секции ограды. Каналы имеют независимые UV.
function atlas() {
  const r = random(3021),
    size = 256
  const pixels = new Uint8Array(size * size * 4)
  for (let row = 0; row < 8; row++)
    for (let col = 0; col < 8; col++) {
      const lit = r() < 0.39 ? 0.36 + 0.64 * r() : 0
      const glass = 0.14 + r() * 0.24,
        blind = r() ** 4 * 16,
        curtain = r() > 0.62
      for (let j = 0; j < 32; j++)
        for (let i = 0; i < 32; i++) {
          const x = col * 32 + i,
            y = row * 32 + j
          const index = 4 * (y * size + x)
          let tone = 0.95 + r() * 0.045,
            lamp = 0
          if (i >= 6 && i <= 25 && j >= 3 && j <= 27) tone = 0.72
          if (i >= 7 && i <= 24 && j >= 5 && j <= 26) {
            tone = i <= 8 || j >= 25 ? 0.33 : 0.92
            if (i >= 9 && i <= 23 && j >= 6 && j <= 24 && i !== 16 && j !== 19) {
              const cloth = (curtain && (i < 12 || i > 21)) || j > 24 - blind
              tone = cloth ? 0.63 : glass + 0.08 * (j / 24) + 0.05 * (i < 16)
              lamp = lit * (cloth ? 0.44 : 0.75 + (0.25 * j) / 24)
            }
          }
          if (j === 4 && i >= 5 && i <= 26) tone = 1
          pixels[index] = 255 * r()
          pixels[index + 1] = 255 * tone
          pixels[index + 2] = 255 * lamp
          // Четыре пересекающихся кольца, две тяги, фриз и стойка на стыке.
          const u = (x + 0.5) / 256,
            v = (y + 0.5) / 256
          const dx = Math.abs(((u * 4) % 1) - 0.5) * 0.62
          const ring = Math.min(
            Math.abs(Math.hypot(dx, v - 0.48) - 0.325),
            Math.abs(Math.hypot(0.62 - dx, v - 0.48) - 0.325),
          )
          const bar =
            Math.min(u, 1 - u) < 0.027 ||
            v < 0.075 ||
            v > 0.936 ||
            Math.abs(v - 0.845) < 0.021 ||
            Math.abs(v - 0.119) < 0.016
          pixels[index + 3] = bar || ring < 0.022 || (dx < 0.016 && v > 0.8) ? 255 : 0
        }
    }
  const map = new T.DataTexture(pixels, size, size)
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.generateMipmaps = true
  map.minFilter = T.LinearMipmapLinearFilter
  map.magFilter = T.LinearFilter
  map.anisotropy = 4
  map.needsUpdate = true
  return map
}

export const stone = 1,
  paving = 2,
  iron = 3,
  windows = 4,
  lawn = 5,
  trim = 6,
  gold = 7

export function quayMaterial(shade, light, water) {
  const map = atlas()
  const mat = new T.ShaderMaterial({
    name: 'Гранит, чугун и фасады',
    uniforms: {
      ...T.UniformsUtils.clone(T.UniformsLib.fog),
      tile: { value: map },
      winter: { value: false },
      shade,
      shadowFade: light.shadowFade,
      lampsPower: light.lampsPower,
      dusk: water.dusk,
      gold: water.gold,
      clouds: water.clouds,
    },
    side: T.DoubleSide,
    fog: true,
    vertexColors: true,
    vertexShader: /* glsl */ `
    #include <fog_pars_vertex>
    attribute float finish;
    varying float kind;
    varying vec2 st;
    varying vec3 pos,paint;
    void main(){
      pos=position;paint=color;st=uv;kind=finish;
      vec4 mvPosition=modelViewMatrix*vec4(position,1.);
      gl_Position=projectionMatrix*mvPosition;
      #include <fog_vertex>
      #ifdef USE_FOG
        vFogDepth*=1.-.27*smoothstep(1.,23.,position.y)*(1.-smoothstep(222.,304.,vFogDepth));
      #endif
    }`,
    fragmentShader: /* glsl */ `
    #include <fog_pars_fragment>
    uniform sampler2D tile,shade;
    uniform bool winter;
    uniform float shadowFade,lampsPower,dusk,gold,clouds;
    varying float kind;
    varying vec2 st;
    varying vec3 pos,paint;
    float sq(float x){return x*x;}
    void main(){
      vec3 n=normalize(cross(dFdx(pos),dFdy(pos)));
      float sunlight=max(dot(n,vec3(.554,.744,-.376)),0.);
      vec3 day=vec3(.59,.66,.76)+sunlight*vec3(.78,.68,.52)*(1.-.8*clouds);
      day*=1.-.2*clouds;
      day*=mix(vec3(1.),vec3(1.13,.77,.53),gold);
      vec3 albedo=paint;
      vec3 warm=vec3(1.,.51,.19);
      vec3 emission=vec3(0.);
      float x=pos.x,y=pos.y,z=abs(pos.z);
      float h=y+7.;
      float along=abs(mod(x,12.)-6.);
      float pool=exp(-.108*sq(along));
      if(kind<2.5){
        vec2 axis=vec2(abs(n.x)>.85?pos.z:x,n.y>.65?pos.z:y);
        float grit=texture2D(tile,axis*.37).r;
        float cloud=texture2D(tile,axis*.019).r;
        albedo*=.62+.37*grit+.36*cloud;
        if(kind>.5){
          vec2 uv=axis/(kind<1.5?vec2(1.44,.63):vec2(1.1,.54));
          uv.x+=.5*mod(floor(uv.y),2.);
          vec2 block=floor(uv);
          float speck=textureLod(tile,(block+.5)/256.,0.).r;
          vec2 edge=min(fract(uv),1.-fract(uv));
          float seam=min(edge.x*1.95,edge.y);
          float aa=clamp(fwidth(seam),.002,.13);
          float joint=1.-smoothstep(.004,.016+aa,seam);
          float rim=smoothstep(.94,.988,fract(uv.y));
          albedo*=vec3(.78+.36*speck,.83+.27*speck,.89+.18*speck);
          albedo*=1.-.44*joint+.43*rim;
        }
        // Тень карниза, цоколь и мокрая кромка под ступенями.
        float ao=smoothstep(.11,.81,h+.095*cloud);
        if(st.y>=2.){
          float t=st.y-2.;
          ao*=.52+.48*smoothstep(0.,.14,1.-t);
          if(n.y<.6){
            ao*=.67+.33*smoothstep(0.,.24,t);
            // Потёки под швами парапета и короткая тень от светильника.
            float runoff=texture2D(tile,vec2(.064*x,.013*y)).r;
            ao*=1.-.33*runoff*runoff*smoothstep(.29,1.,t);
            float lamp=smoothstep(.27,.57,along);
            ao*=.72+.28*max(lamp,smoothstep(.015,.083,abs(.81-t)));
          }
        }
        albedo*=.31+.69*ao;
        if(n.y>.6 && h<1.){
          albedo*=.84+.16*cloud;
        }
        if(winter && n.y>.78 && y>-.4) albedo=mix(albedo,vec3(.59,.7,.84),.45+.35*cloud);
        float arch=exp(-.129*sq(h-(pos.z>0.?4.91:3.25)));
        float low=exp(-sq(h-1.6)*.46);
        float wash=pool*(.07+.55*arch+.13*low);
        emission=warm*albedo*(.035+wash)*lampsPower;
        if(y>-.3 || (kind>1.5 && y>-2.55)){
          vec2 uv=(pos.xz+vec2(130.,108.))/216.;
          float fade=smoothstep(0.,.04,min(uv.x,1.-uv.x));
          day*=mix(1.,texture2D(shade,uv).r,fade*(1.-shadowFade));
        }
      }else if(kind<3.5){
        float coverage=texture2D(tile,st).a;
        if(coverage<.37)discard;
        albedo*=.76+.84*coverage;
        emission=warm*lampsPower*.045*pool;
        // Гирлянда закреплена на верхней тяге ограды. С расстоянием
        // точки сливаются в тонкую линию без мерцания на поворотах.
        if(winter && lampsPower>0. && y>-1.2) {
          float gap=min(.5,fwidth(st.x*7.));
          float knot=abs(fract(st.x*7.)-.5);
          float lamp=1.-smoothstep(.06,.14+gap,knot);
          float chain=1.-smoothstep(.012,.065,abs(st.y-.96));
          emission+=chain*lampsPower*vec3(3.2,1.35,.24)*mix(lamp,.23,2.*gap);
        }
      }else if(kind<4.5){
        vec2 pane=texture2D(tile,st/8.).gb;
        albedo=mix(vec3(.026,.062,.105),albedo,sq(pane.x));
        float reveal=.77+.23*smoothstep(.12,.4,fract(st.y));
        // Тень под венчающим карнизом и в углах вогнутого фасада.
        if(pos.z< -31. && x>96. && x<132.){
          reveal*=.61+.39*smoothstep(.0,3.8,18.-abs(x-114.));
          reveal*=.64+.36*smoothstep(.0,.67,abs(y-23.24));
        }
        albedo*=reveal;
        float wash=sq(.5+.5*cos(st.x*3.141593));
        float tower=step(45.,z);
        float crest=smoothstep(13.,24.,y);
        vec3 amber=mix(vec3(1.,.47,.16),vec3(1.,.78,.5),pane.y);
        float curtains=textureLod(tile,(floor(st)+.5)/256.,0.).r;
        emission=amber*2.75*sq(pane.y)*dusk*(.25+.94*curtains);
        emission+=albedo*warm*lampsPower*(.06+.19*crest+.19*wash+(.41+.35*wash)*tower);
      }else if(kind<5.5){
        float grain=texture2D(tile,st*.35).r;
        vec2 f=abs(fract(st)-.5);
        float line=min(min(f.x*2.1,f.y),abs(f.x-f.y));
        albedo*=(.63+.52*grain)*(.56+.44*smoothstep(.0,.12,min(st.y,1.-st.y)));
        float shadow=texture2D(tile,st*.052).r;
        albedo*=.81+.39*shadow;
        albedo=mix(vec3(.082,.054,.041),albedo,smoothstep(.008,.021,line));
        if(winter) albedo=vec3(.57,.67,.78)*(.76+.41*grain);
        emission=albedo*lampsPower*.17*pool;
      }else{
        emission=lampsPower*warm*(kind>6.5?vec3(1.9):albedo*(.54+.48*pool));
      }
      vec3 night=vec3(.048,.077,.148)*(.76+.51*sunlight);
      vec3 rgb=albedo*mix(day,night,dusk)+emission;
      gl_FragColor=vec4(rgb,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      #include <fog_fragment>
      #ifdef USE_FOG
        // Уходящий вдаль гранит постепенно приобретает оттенок неба над водой.
        float mist=smoothstep(156.,192.,abs(x))*smoothstep(48.,146.,vFogDepth);
        float slope=(y-cameraPosition.y)/max(vFogDepth,1.);
        vec3 blue=mix(vec3(.144,.044,.058),vec3(-.012,.052,.098),clamp(slope*25.,0.,1.));
        vec3 horizon=mix(vec3(.087,.068,.094),blue,dusk);
        gl_FragColor.rgb=mix(gl_FragColor.rgb,fogColor+horizon*smoothstep(-7.,-4.9,y)*(1.-clouds),mist);
      #endif
    }`,
  })
  mat.addEventListener('dispose', () => map.dispose())
  return mat
}

// Четыре вершины на грань. Развёртка в пролётах и этажах независима от длины ребра.
export function masonry(parent, material, name) {
  const positions = [],
    colors = [],
    coords = [],
    kinds = [],
    indices = []
  const tint = new T.Color()
  function quad(a, b, c, d, color, kind = 0, u = 0, v = 0, w = 1, h = 1) {
    const base = kinds.length
    tint.set(color)
    for (const p of [a, b, c, d]) {
      positions.push(...p)
      colors.push(tint.r, tint.g, tint.b)
      kinds.push(kind)
    }
    coords.push(u, v, u + w, v, u + w, v + h, u, v + h)
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3)
  }
  function wall(x, z, X, Z, lo, hi, ...skin) {
    quad([x, lo, z], [X, lo, Z], [X, hi, Z], [x, hi, z], ...skin)
  }
  function box(x, z, w, d, lo, hi, color, kind = 0, cols = 1, rows = 1, offset = 0) {
    const a = x - w / 2,
      b = x + w / 2,
      l = z - d / 2,
      r = z + d / 2
    for (const side of [l, r]) wall(a, side, b, side, lo, hi, color, kind, offset, 0, cols, rows)
    const bays = Math.max(1, Math.round((cols * d) / w))
    for (const side of [a, b])
      wall(side, l, side, r, lo, hi, color, kind, offset + 3, 0, bays, rows)
    for (const y of [hi, lo]) quad([a, y, l], [b, y, l], [b, y, r], [a, y, r], color)
  }
  function finish() {
    const geo = new T.BufferGeometry()
    for (const [key, data, n] of [
      ['position', positions, 3],
      ['color', colors, 3],
      ['uv', coords, 2],
      ['finish', kinds, 1],
    ])
      geo.setAttribute(key, new T.Float32BufferAttribute(data, n))
    geo.setIndex(indices)
    const mesh = new T.Mesh(geo, material)
    mesh.name = name
    parent.add(mesh)
  }
  return { quad, wall, box, finish }
}
