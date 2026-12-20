// Одинаковая полоса тёплого света в небе и на ряби. Исходная панорама
// ориентирована по её самому яркому пикселю (1218, 239 из 2048 × 1024).
export const twilight = /* glsl */ `
  uniform vec3 solar;
  uniform float phase, clouds;
  vec3 clearLight(vec3 ray,vec3 day,vec3 night) {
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

  // Поле над горизонтом общее для камеры, локального куба и отражения на воде.
  float cloudNoise(vec2 p){
    vec2 i=floor(p),f=fract(p);
    f=f*f*(3.-2.*f);
    vec4 h=fract((i.x+vec4(0.,1.,0.,1.))*.1031+(i.y+vec4(0.,0.,1.,1.))*.11369);
    h*=h+33.33;
    h=fract(h*(h+h));
    return mix(mix(h.x,h.y,f.x),mix(h.z,h.w,f.x),f.y);
  }
  vec3 skyLight(vec3 ray,vec3 day,vec3 night){
    vec3 clear=clearLight(ray,day,night);
    if(clouds<=0.)return clear;
    float height=max(0.,ray.y);
    vec2 p=ray.xz*(2.3/(height+.19))-clouds*vec2(1.45,.42);
    mat2 shift=mat2(1.75,1.14,-1.14,1.75);
    float field=.49*cloudNoise(p);
    for(int i=1;i<5;i++){
      p=shift*p+vec2(1.1,7.3);
      field+=.49*exp2(-float(i))*cloudNoise(p);
    }
    float light=1.-smoothstep(.42,.91,phase);
    float horizon=exp(-height*4.8);
    float body=smoothstep(.15,.80,field);
    float sheet=smoothstep(.86,1.28,field+1.36*clouds+.08*ray.x);
    vec3 storm=mix(vec3(.022,.035,.065),vec3(.36,.44,.55),light);
    storm*=1.33-1.04*body;
    storm+=mix(vec3(.049,.061,.084),vec3(.30,.34,.375),light)*horizon;
    return mix(clear,storm,sheet*smoothstep(0.,.26,clouds));
  }
`
