// Одинаковая полоса тёплого света в небе и на ряби. Исходная панорама
// ориентирована по её самому яркому пикселю (1218, 239 из 2048 × 1024).
export const twilight = /* glsl */ `
  uniform vec3 solar;
  uniform float phase;
  vec3 skyLight(vec3 ray,vec3 day,vec3 night) {
    if (phase<=0.) return day;
    if (phase>=1.) return night;
    float height=max(0.,ray.y);
    float toward=max(0.,dot(ray,solar));
    float low=exp(-height*5.);
    float distanceToSun=length(ray-solar);
    float travel=smoothstep(.0,.049,phase);
    float corona=exp(-distanceToSun*6.);
    // Убираем белую область исходного HDR до заметного движения диска.
    float old=length(ray-normalize(vec3(5.55,7.44,-3.76)));
    day=mix(day,min(day,vec3(.59,.82,1.12)),travel*(1.-smoothstep(.07,.46,old)));
    float cloud=smoothstep(.16,.88,day.r);
    vec3 band=mix(vec3(.81,.248,.096),vec3(1.95,.72,.166),toward*toward);
    vec3 high=mix(vec3(.067,.135,.36),vec3(.30,.21,.37),low);
    vec3 evening=mix(high,band,low);
    evening+=cloud*(vec3(.28,.136,.101)+low*vec3(.38,.17,.07))*(.58+.42*toward);
    evening+=vec3(1.7,.58,.06)*corona;
    vec3 sky=mix(day,evening,smoothstep(.06,.48,phase));
    float blue=smoothstep(.49,.81,phase);
    vec3 afterglow=vec3(.46,.081,.028)*exp(-height*10.)*(.46+.54*toward);
    sky=mix(sky,night+afterglow*(1.-smoothstep(.67,.96,phase)),blue);

    float disk=1.-smoothstep(.017,.020,distanceToSun);
    float visible=travel*smoothstep(-.02,.022,solar.y);
    return sky+visible*(disk*vec3(12.,9.2,5.6)+corona*vec3(.74,.52,.24));
  }
`
