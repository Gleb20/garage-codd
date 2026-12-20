// Тот же слой асфальта и та же карта нормалей. Плёнка воды сначала
// заполняет углубления, затем сглаживает зерно. Газон остаётся матовым.
export function wetSurface(shader, lamps, mask, vehicles = false) {
  shader.uniforms.nearest = lamps
  shader.fragmentShader =
    /* glsl */ `
    uniform float wet;
    uniform vec4 nearest[6];

    // Блик от зеркального источника под дорогой. Ширина растёт
    // вдоль направления взгляда, амплитуда убывает с расстоянием.
    float highlight(vec3 eye,vec3 source,float spread) {
      vec3 l=normalize(source);
      float along=dot(l.xz,eye.xz)-eye.y*l.y+1.;
      float across=eye.x*l.z-eye.z*l.x;
      float radius=(along*3.1+across*across*63.)*spread;
      return 1./((1.+radius)*(1.+radius));
    }
    ` +
    shader.fragmentShader.replace(
      '#include <normal_fragment_maps>',
      /* glsl */ `
    #include <normal_fragment_maps>
    float film=wet*(${mask});
    if(film>0.){
      float smoothness=film*(1.-.52*smoothstep(.04,.23,grain));
      diffuseColor.rgb*=mix(vec3(1.),vec3(.32,.38,.44),film);
      roughnessFactor=mix(roughnessFactor,.115,smoothness);
      normal=normalize(mix(normal,nonPerturbedNormal,.72*smoothness));
      vec3 view=vec3(vec4(vViewPosition,0.)*viewMatrix);
      vec3 eye=normalize(view);
      vec2 at=(cameraPosition-view).xz;
      vec3 gloss=vec3(0.);
      if(lampsPower>0.){
        for(int i=0;i<6;i++){
          vec4 lamp=nearest[i];
          vec3 toLight=lamp.xyz-vec3(at.x,0.,at.y);
          gloss+=lampsPower*vec3(1.35,.86,.43)*lamp.w*highlight(eye,toLight,1.3);
        }
      }
      ${
        vehicles
          ? `
      if(headlights>0.)for(int i=0;i<2;i++){
        vec4 car=beams[i];
        if(car.w<=0.)break;
        vec2 local=mat2(car.x,car.y,-car.y,car.x)*(at-vec2(lateral[i],car.z));
        float back=sign(local.y);
        float dist=abs(local.y)-car.w;
        if(dist>0. && dist<14.){
          vec3 lamp=back>0.?vec3(1.47,.032,.006):vec3(1.66,1.9,2.45);
          for(int k=0;k<2;k++){
            vec2 diff=vec2((k==0?-1.:1.)*spread[i]-local.x,-back*dist);
            vec2 offset=mat2(car.x,-car.y,car.y,car.x)*diff;
            gloss+=headlights*lamp*highlight(eye,vec3(offset.x,.79,offset.y),.85)
              *smoothstep(0.,.26,dist)*(1.-smoothstep(2.,11.,dist));
          }
        }
      }`
          : ''
      }
      totalEmissiveRadiance+=gloss*smoothness*smoothness*clamp(grain*6.,.2,1.2);
    }`,
    )
}
