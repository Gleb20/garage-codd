import { ShaderChunk } from 'three'
import { trackShader } from '../rendering/tyreWater.js'

// Один отсчёт PCF для прямого света и засветки асфальта. Ночью фонари
// и мокрые блики иначе видны сквозь силуэт прямо под колёсами.
const pavementLights = ShaderChunk.lights_fragment_begin.replace(
  /directLight\.color \*= ([^\n]*getShadow\( directionalShadowMap[^\n]*);/,
  (_, sample) => `
    pavementShade = 1. - (${sample
      .replace('directionalLightShadow.shadowIntensity', '1.')
      .replace(
        'directionalLightShadow.shadowRadius',
        'directionalLightShadow.shadowRadius*(1.+2.*max(lampsPower,wet))',
      )});
    directLight.color *= 1. - pavementShade * directionalLightShadow.shadowIntensity;
  `,
)

// Карты нормалей и шероховатости асфальта задают рельеф водяной плёнки.
// Один отражённый луч на фрагмент для опор, фар и габаритов.
export function wetSurface(shader, lamps, mask, vehicles, tracks) {
  Object.assign(shader.uniforms, tracks)
  shader.uniforms.nearest = lamps
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <lights_fragment_begin>', 'float pavementShade=0.;\n' + pavementLights)
    .replace(
      '#include <aomap_fragment>',
      `
      #include <aomap_fragment>
      float occlusion=pavementShade*mix(.18,1.,max(lampsPower,wet));
      reflectedLight.indirectDiffuse*=1.-.55*occlusion;
      reflectedLight.indirectSpecular*=1.-.68*occlusion;
      totalEmissiveRadiance*=1.-.87*occlusion;
      `,
    )
  shader.fragmentShader =
    /* glsl */ `
    ${trackShader}
    uniform float wet;
    uniform vec4 nearest[6];

    float highlight(vec3 ray,vec3 source,float spread) {
      vec3 l=normalize(source);
      float along=max(0.,1.-dot(l,ray));
      float across=ray.x*l.z-ray.z*l.x;
      float radius=(along*5.2+across*across*96.)*spread;
      return 1./((1.+radius)*(1.+radius));
    }
    ` +
    shader.fragmentShader.replace(
      '#include <normal_fragment_maps>',
      /* glsl */ `
    #include <normal_fragment_maps>
    float film=wet*(${mask});
    if(film>0.){
      vec3 view=vec3(vec4(vViewPosition,0.)*viewMatrix);
      vec3 surface=cameraPosition-view;
      vec2 at=surface.xz;
      float tread=max(displaced(at,0,grain),displaced(at,1,grain));
      float smoothness=film*(1.-.86*tread)*(1.-.52*smoothstep(.04,.23,grain));
      // Опорная шероховатость асфальта из зелёного канала ARM — 198/255.
      float relief=clamp(1.+14.*(.775*roughness-roughnessFactor),.28,1.72);
      diffuseColor.rgb*=mix(vec3(1.),vec3(.32,.38,.44),film)*(1.+.23*tread*film);
      roughnessFactor=mix(roughnessFactor,.24-.08*relief,smoothness);
      normal=normalize(mix(normal,nonPerturbedNormal,.48*smoothness));
      vec3 ray=vec3(vec4(reflect(-normalize(vViewPosition),normal),0.)*viewMatrix);
      vec3 gloss=vec3(0.);
      if(lampsPower>0.){
        for(int i=0;i<6;i++){
          vec4 lamp=nearest[i];
          vec3 toLight=lamp.xyz-vec3(at.x,0.,at.y);
          float decay=lamp.w/(1.+.0018*dot(toLight.xz,toLight.xz));
          gloss+=lampsPower*vec3(1.35,.86,.43)*decay*highlight(ray,toLight,1.2);
        }
      }
      ${
        vehicles
          ? `
      if(signalAxis.z!=0.)for(int i=0;i<2;i++){
        vec3 source=signalLights[i]-surface;
        float r2=dot(source.xz,source.xz);
        if(r2<64.){
          vec2 p=signalLocal(-source.xz,i==0?-1.:1.);
          float cone=smoothstep(-.32,.62,p.y+.52*p.x)*smoothstep(-.6,.02,p.x);
          float fade=(1.-smoothstep(6.,64.,r2))/(1.+.055*r2);
          gloss+=headlights*vec3(3.2,.71,.009)*highlight(ray,source,.85)*cone*fade;
        }
      }
      if(headlights>0.)for(int i=0;i<2;i++){
        vec4 car=beams[i];
        if(car.w<=0.)break;
        vec2 local=mat2(car.x,car.y,-car.y,car.x)*(at-vec2(lateral[i],car.z));
        float dist=abs(local.y)-car.w;
        if(dist>-.25 && dist<18.){
          bool rear=local.y>0.;
          vec3 lamp=rear ? vec3(1.35,.032,.006) : vec3(1.64,1.9,2.4);
          float fade=smoothstep(-.25,rear?1.1:1.75,dist)
                    *(1.-smoothstep(2.,rear?9.:18.,dist));
          // У каждой фары свой конус. Сбоку блик гаснет до плоскости бампера.
          float width=.64+max(0.,dist)*(rear ? .38 : .44);
          for(int k=0;k<2;k++){
            vec2 diff=vec2((k==0?-1.:1.)*spread[i]-local.x,rear?-dist:dist);
            vec2 offset=mat2(car.x,-car.y,car.y,car.x)*diff;
            float slope=diff.x/width;
            float cone=1./(1.+slope*slope);
            gloss+=headlights*lamp*highlight(ray,vec3(offset.x,.79,offset.y),.95)
              *fade*cone*cone;
          }
        }
      }`
          : ''
      }
      totalEmissiveRadiance+=gloss*smoothness*smoothness*relief*clamp(grain*6.,.2,1.2);
    }`,
    )
}
