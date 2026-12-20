import { twilight } from './twilight.js'
import { Vector3, RepeatWrapping, ShaderMaterial, UniformsLib, UniformsUtils } from 'three'
import { bridge, berth } from './river.ts'

const vertexShader = /* glsl */ `
  #include <fog_pars_vertex>
  varying vec2 p;
  varying vec3 eye;
  varying vec2 edges;
  void main(){
    p=position.xz;
    edges=uv;
    eye=cameraPosition-(modelMatrix*vec4(position,1.)).xyz;
    vec4 mvPosition=modelViewMatrix*vec4(position,1.);
    gl_Position=projectionMatrix*mvPosition;
    #include <fog_vertex>
  }
`

// Развёртки в метрах относительно плиты. Проекция взгляда на три плоскости,
// без чтения кадра, рельефа или проходов рендера.
const fragmentShader = /* glsl */ `
  #include <fog_pars_fragment>
  uniform sampler2D ripples, atlas;
  uniform float seconds, lampsPower, rain, gold, dusk;
  ${twilight}
  varying vec2 p, edges;
  varying vec3 eye;
  const vec2 span=vec2(${bridge.minX.toFixed(1)},${bridge.maxX.toFixed(1)});
  const float wall=${(bridge.channelWidth / 2).toFixed(1)};
  const float roof=5.62;
  float outer(float x){return max(span.x-x,x-span.y);}
  float sq(float x){return x*x;}

  vec3 surroundings(vec3 ray,float lod){
    vec2 skyUV=.5+.485*ray.xz/(1.+ray.y);
    vec3 sky=textureLod(atlas,skyUV*vec2(.5,1.),lod).rgb;
    vec3 horizon=mix(vec3(.11,.13,.21),vec3(.008,.022,.065),smoothstep(.0,.32,ray.y));
    sky=skyLight(ray,sky*sky*2.35,horizon);

    // Высота проекции на берег с учётом расширения русла и горизонта.
    float side=sign(ray.z);
    float across=max(.002,abs(ray.z));
    float edge=ray.z<0.?edges.x:edges.y;
    float shore=max(0.,edge-side*p.y);
    float toBank=(shore+4.5)/across;
    float h=toBank*ray.y;
    // Пониженный парапет Ростовской, высота фасадов остаётся прежней.
    h+=step(side,0.)*2.35*smoothstep(.3,4.,h)*(1.-smoothstep(11.,20.,h));
    float along=p.x+toBank*ray.x;
    float shimmer=clamp(.042/across,.0,.42);
    vec2 bankUV=vec2(clamp(fract((along+shimmer*toBank*(ray.y-.1))/96.),.009,.991),clamp(h/32.,.025,.975));
    vec3 bank=textureLod(atlas,vec2(.5,.75)+bankUV*vec2(.5,.25),lod-.83).rgb;
    float blocks=max(smoothstep(74.,85.,along)*(1.-smoothstep(153.,181.,along)),
                     smoothstep(-115.,-101.,along)*(1.-smoothstep(-56.,-47.,along)));
    float skyline=mix(1.,blocks,smoothstep(8.,11.,h));
    float horizonFade=1.-smoothstep(52.,157.,toBank);
    vec3 city=mix(vec3(.81,.8,.76),vec3(.036,.054,.107),dusk)*sq(bank.r);
    vec3 light=mix(sky,city,skyline*bank.g*horizonFade*(1.-smoothstep(29.,32.,h)));
    float glow=bank.b*(.57+4.8*bank.b)*mix(1.,skyline,smoothstep(12.,14.,h));
    light+=vec3(1.,.51,.18)*glow*lampsPower*horizonFade*(1.-smoothstep(29.,32.,h));

    // Общая полоса на два устоя и потолок. Непрерывная развёртка на углах.
    float toWall=max(0.,wall-side*p.y)/across;
    float toRoof=roof/ray.y;
    float reach=min(toRoof,toWall);
    float x=p.x+reach*ray.x;
    float z=p.y+reach*ray.z+side*max(0.,roof-reach*ray.y);
    vec2 under=clamp(vec2((x-span.x)/(span.y-span.x),.5+z/(2.*(roof+wall))),.015,.985);
    vec3 structure=textureLod(atlas,vec2(.5,0.)+.5*under,lod).rgb;
    vec3 stone=mix(vec3(.87,.86,.84),vec3(.16,.36,.48),structure.g);
    vec3 dark=mix(vec3(.09,.13,.25),vec3(.01,.04,.10),structure.g);
    vec3 concrete=mix(stone,dark,dusk)*sq(structure.r);
    vec3 lamp=vec3(1.,.51,.19)*mix(.7,12.,lampsPower);
    concrete+=lamp*sq(structure.b);
    float inside=1.-smoothstep(-.24,.15,outer(x));
    light=mix(light,concrete,inside*(1.-smoothstep(wall,wall+.6,abs(p.y+reach*ray.z))));

    // Для взгляда снаружи на торец — балка, перила, габаритные огни и фонарь.
    float toFace=outer(p.x)/max(.001,abs(ray.x));
    float height=toFace*ray.y;
    vec2 front=vec2(.5+(p.y+ray.z*toFace)/32.,(height-5.)/14.);
    vec3 face=textureLod(atlas,vec2(.5,.5)+clamp(front,.04,.96)*vec2(.5,.25),lod).rgb;
    float facade=step(0.,toFace)*step(0.,((span.x+span.y)*.5-p.x)*ray.x);
    facade*=smoothstep(5.45,5.75,height)*(1.-smoothstep(.29,.33,abs(front.x-.5)));
    vec3 trim=sq(face.r)*mix(vec3(.45,.79,.86),vec3(.03,.065,.13),dusk);
    return mix(light,trim+lamp*face.b,facade*face.g);
  }

  void main(){
    float distanceToEye=length(eye);
    vec3 V=eye/distanceToEye;
    float bank=min(edges.x+p.y,edges.y-p.y);
    float deep=smoothstep(.04,3.,bank);
    float open=smoothstep(-3.,3.,outer(p.x));
    float sun=smoothstep(-.65,.85,outer(p.x+5.22));
    float shade=mix(.16,1.,sun)*(.57+.43*deep);
    float coarse=1.-smoothstep(16.,62.,distanceToEye);
    vec3 a=texture2D(ripples,p/8.9-vec2(.024,.004)*seconds).rgb;
    vec3 b=texture2D(ripples,mat2(.215,-.129,.129,.215)*p-vec2(.032,-.021)*seconds).rgb;
    vec3 c=texture2D(ripples,mat2(.58,.39,-.39,.58)*p-vec2(.061,.026)*seconds).rgb;
    vec2 slope=(a.rg-.5)*.178 + mat2(.12,.072,-.072,.12)*(b.rg-.5)
                + mat2(.081,-.054,.054,.081)*(c.rg-.5)*coarse;
    slope*=mix(.48,1.,deep)*mix(.74,1.,open)*(1.+rain*.55*open);
    vec3 N=normalize(vec3(slope.x,1.,slope.y));
    vec3 ray=reflect(-V,N);
    ray.y=max(.008,abs(ray.y));
    vec3 reflected=surroundings(ray,1.05+1.25*(1.-coarse));
    // Проекция борта, свай и двух фонарей в том же отражённом луче.
    vec2 local=p-vec2(${berth.x.toFixed(1)},10.46);
    if(abs(local.x)<36. && local.y<3.) {
      float t=-local.y/max(.002,ray.z);
      float x=abs(local.x+t*ray.x);
      float h=t*ray.y;
      float face=step(0.,t)*step(.002,ray.z)*(1.-smoothstep(8.1,8.35,x));
      float piling=1.-smoothstep(.12,.22,abs(mod(x+1.95,3.9)-1.95));
      float wall=mix(piling,1.,smoothstep(.28,.4,h))*(1.-smoothstep(.76,.84,h));
      reflected=mix(reflected,mix(vec3(.089,.070,.051),vec3(.012,.017,.024),dusk),face*wall);
      float reach=(2.19-local.y)/max(.002,ray.z);
      vec2 bulb=vec2(abs(local.x+reach*ray.x)-6.65,reach*ray.y-3.96);
      reflected+=vec3(7.,3.7,1.3)*lampsPower*exp(-dot(bulb,bulb)*6.)*step(0.,reach)*step(.002,ray.z);
      float shadow=(1.-smoothstep(8.,8.55,abs(local.x+.28)))*smoothstep(-.26,.3,local.y);
      shade*=1.-.84*shadow;
      reflected*=1.-.66*shadow;
    }
    float grazing=1.-clamp(dot(N,V),0.,1.);
    float fresnel=.072+.84*sq(sq(grazing))*grazing;
    vec3 bed=mix(vec3(.061,.098,.114),vec3(.039,.098,.125),deep);
    bed*=mix(.82,1.,open)*shade*(.94+.28*(a.b-.4));
    bed=mix(bed,vec3(.003,.013,.024)*(.23+.77*open),dusk);
    vec3 color=mix(bed,reflected,fresnel);
    vec3 halfVector=normalize(V+solar);
    float spec=pow(max(0.,dot(N,halfVector)),mix(170.,1500.,coarse));
    vec3 glint=mix(vec3(3.9,3.54,2.83),vec3(5.,2.34,.57),gold);
    color*=mix(vec3(1.),vec3(.68,.77,.89),clouds*(1.-dusk));
    color+=(1.-clouds)*glint*shade*spec*smoothstep(-.015,.075,solar.y);
    color*=mix(vec3(1.),vec3(1.13,.91,.79),gold);
    float edge=1.-smoothstep(.06,.68,bank+.26*(a.r-.5));
    float foam=smoothstep(.44,.8,.44*a.b+.24*b.b+.32*c.b)*edge;
    color=mix(color,mix(vec3(.73,.84,.83)*shade,vec3(.04,.07,.11),dusk),.65*foam);
    gl_FragColor=vec4(color,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }
`

export function waterMaterial([ripples, atlas] = []) {
  if (ripples) {
    ripples.wrapS = ripples.wrapT = RepeatWrapping
    ripples.anisotropy = 4
    ripples.flipY = atlas.flipY = false
  }
  return new ShaderMaterial({
    name: 'Рябь и отражения',
    uniforms: {
      ...UniformsUtils.clone(UniformsLib.fog),
      ripples: { value: ripples },
      atlas: { value: atlas },
      seconds: { value: 0 },
      dusk: { value: 0 },
      phase: { value: 0 },
      lampsPower: { value: 0 },
      gold: { value: 0 },
      solar: { value: new Vector3(5.55, 7.44, -3.76).normalize() },
      clouds: { value: 0 },
      rain: { value: 0 },
    },
    vertexShader,
    fragmentShader,
    fog: true,
  })
}
